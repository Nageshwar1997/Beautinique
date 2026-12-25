import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

import { describe, expect, test, vi } from 'vitest';

import { openProcessJobs } from '../src/jobs.ts';
import { integrationRuns, VALKEY_PORT, VALKEY_URL } from './utils/containers.ts';
import { memoryLogger } from './utils/http.ts';

const runs = await integrationRuns('jobs.int.test.ts', [VALKEY_PORT]);

describe.skipIf(!runs)("the process's job queues on the real Valkey", () => {
  test('on the real Valkey the workers start, stop and the connection closes', async () => {
    const logger = { ...memoryLogger(), warn: () => undefined };
    const processJobs = openProcessJobs({
      redisUrl: VALKEY_URL,
      prefix: `bq-test-gateway-${String(process.pid)}`,
      name: 'bq-test-gateway-jobs',
      logger,
    });
    processJobs.jobs.startWorkers();
    await processJobs.stopWorkers();
    await processJobs.closeConnection();
    expect(logger.errors).toEqual([]);
  });

  test('the connection of a Valkey that has gone silent closes in 2 seconds', async () => {
    let silent = false;
    const sockets: Socket[] = [];
    const proxy = createServer((client) => {
      const valkey = connect(VALKEY_PORT, '127.0.0.1');
      sockets.push(client, valkey);
      client.pipe(valkey);
      valkey.on('data', (data) => {
        if (!silent) client.write(data);
      });
    });
    await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
    const processJobs = openProcessJobs({
      redisUrl: `redis://127.0.0.1:${String((proxy.address() as AddressInfo).port)}`,
      prefix: `bq-test-gateway-silent-${String(process.pid)}`,
      name: 'bq-test-gateway-silent',
      logger: { ...memoryLogger(), warn: () => undefined },
    });
    try {
      expect(await processJobs.jobs.depths()).toEqual({ heavy: 0 });
      await processJobs.stopWorkers();
      const ended = new Promise((resolve) => sockets[0]?.once('close', resolve));
      silent = true;
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      let closed = false;
      const closing = processJobs.closeConnection().then(() => {
        closed = true;
      });
      await vi.advanceTimersByTimeAsync(1_999);
      expect(closed).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await closing;
      // Nothing of the connection stays open either.
      await ended;
    } finally {
      vi.useRealTimers();
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => proxy.close(resolve));
    }
  });
});

describe.skipIf(!runs)("the process's ops alerts (D-483)", () => {
  const opsAlert = {
    kind: 'events.jobFailed',
    severity: 2,
    service: 'notify',
    message: 'The job notify.email.send failed after 5 tries.',
    details: { job: 'notify.email.send', attempts: 5 },
  } as const;

  test('a log line before notify has started; notify once it has; a log line again when notify does not answer', async () => {
    const logger = { ...memoryLogger(), warn: () => undefined };
    const processJobs = openProcessJobs({
      redisUrl: VALKEY_URL,
      prefix: `bq-test-gateway-alerts-${String(process.pid)}`,
      name: 'bq-test-gateway-alerts',
      logger,
    });
    try {
      await processJobs.alert(opsAlert);
      expect(logger.errors.map((entry) => entry.message)).toEqual([opsAlert.message]);

      const raised: unknown[] = [];
      processJobs.raiseWith((alert) => {
        raised.push(alert);
        return Promise.resolve();
      });
      await processJobs.alert(opsAlert);
      expect(raised).toEqual([opsAlert]);
      expect(logger.errors).toHaveLength(1);

      processJobs.raiseWith(() => Promise.reject(new Error('notify is down')));
      await processJobs.alert(opsAlert);
      expect(logger.errors.map((entry) => entry.message)).toEqual([
        opsAlert.message,
        'An ops alert did not reach notify.',
        opsAlert.message,
      ]);
    } finally {
      await processJobs.stopWorkers();
      await processJobs.closeConnection();
    }
  });
});
