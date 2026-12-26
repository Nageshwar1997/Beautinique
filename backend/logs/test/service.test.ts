import type { EventEmitter } from 'node:events';
import type { AddressInfo } from 'node:net';

import { MIGRATIONS_COLLECTION } from '@beautinique/backend-mongo';
import {
  createFacadeClient,
  inProcessTransport,
  OWED_ALERTS_MAX,
} from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { CLIENT_ERROR_MAX_BYTES } from '@beautinique/shared-contracts';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';

import { ERRORS, logsCollections, OPS_HOURS } from '../src/collections.ts';
import { logsFacade } from '../src/facade.ts';
import type { Measures } from '../src/ops.ts';
import { createLogsService, type LogsService } from '../src/service.ts';
import { fakeDb } from './utils/fake-db.ts';
import { fakeFacades, lineOf, memoryLogger } from './utils/lines.ts';

const report = {
  kind: 'error',
  pageLoadId: 'page-load-1',
  route: '/cart',
  type: 'TypeError',
  message: 'x is undefined for a@b.test',
  appVersion: '1.0.0',
  deviceAt: '2026-12-10T01:00:00.000Z',
};

const opened: { service: LogsService; close: () => void }[] = [];

afterEach(async () => {
  for (const { service, close } of opened.splice(0)) {
    close();
    await service.stop();
  }
});

// What the laptop's release step leaves: the fingerprint of this release's schema (D-400).
const release = (collection: ReturnType<typeof fakeDb>['collection']) => {
  collection(MIGRATIONS_COLLECTION).docs.push({
    _id: 'schema',
    fingerprint: logsCollections.fingerprint,
  });
};

async function open(
  options: { failingNotify?: boolean; released?: boolean; measures?: () => Measures } = {},
) {
  const clock = createFakeClock(new Date('2026-12-10T01:00:00.000Z'));
  const { client, collection } = fakeDb();
  if (options.released === true) release(collection);
  const notify: Parameters<typeof fakeFacades>[0] = { failing: options.failingNotify === true };
  const { facades, calls } = fakeFacades(notify);
  const logger = memoryLogger();
  let tick: (() => Promise<void>) | undefined;
  const service = createLogsService({
    client,
    dbName: 'logs',
    clock,
    logger,
    facades,
    actorOf: () => undefined,
    every: (_ms, work) => {
      tick = work;
      return () => undefined;
    },
    probes: [options.measures ?? (() => ({ inFlight: 3 }))],
    instance: 'p1',
  });
  await service.start();
  const app = express();
  if (service.router !== undefined) app.use(service.router);
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  opened.push({ service, close: () => server.close() });
  const send = (body: unknown, app = 'customer') =>
    fetch(`http://127.0.0.1:${String(port)}/api/v1/logs/client-errors`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-beautinique-app': app },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  // One tick of the 60 s timer, to the end of its writes: no guess at how long gzip takes on a busy
  // CI runner.
  const runTick = async () => {
    await tick?.();
  };
  return { service, send, runTick, collection, calls, notify, logger, clock };
}

describe("the apps' errors route (SR-099, AC-LOGS)", () => {
  it('takes an error with 204, and writes it with the next tick by its fingerprint, masked', async () => {
    const { send, runTick, collection, calls } = await open();

    const answer = await send(report);
    expect(answer.status).toBe(204);
    expect(collection(ERRORS).docs).toHaveLength(0);

    await send({ ...report, message: 'x is undefined for c@d.test' });
    await runTick();

    const docs = collection(ERRORS).docs;
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({
      source: 'app',
      where: 'customer',
      type: 'TypeError',
      route: '/cart',
      appVersion: '1.0.0',
      count: 2,
    });
    expect(String(docs[0]?.['message'])).not.toContain('a@b.test');
    expect(calls.filter(({ input }) => input.kind === 'logs.error.new')).toHaveLength(1);
  });

  it('a body over 4 KB is 413, and a body of the wrong shape is 400', async () => {
    const { send } = await open();
    const big = JSON.stringify({ ...report, stack: 'x'.repeat(CLIENT_ERROR_MAX_BYTES) });
    expect((await send(big)).status).toBe(413);
    expect((await send({ ...report, url: 'https://x.test/a?b=c' })).status).toBe(400);
    expect((await send({ ...report, route: '/cart?coupon=1' })).status).toBe(400);
  });

  it('takes 10 from one page load and drops the rest, still with 204', async () => {
    const { send, runTick, collection } = await open();
    for (let index = 0; index < 12; index += 1) expect((await send(report)).status).toBe(204);
    await runTick();
    expect(collection(ERRORS).docs[0]).toMatchObject({ count: 10 });
  });

  it('past 20 fingerprints of the apps in an hour, counts the rest as one, with no text', async () => {
    const { send, runTick, collection } = await open();
    for (let index = 0; index < 22; index += 1) {
      await send({
        ...report,
        pageLoadId: `page-load-${String(index)}`,
        type: `E${String(index)}`,
      });
    }
    await runTick();
    const docs = collection(ERRORS).docs;
    expect(docs).toHaveLength(21);
    expect(docs.at(-1)).toMatchObject({ type: 'overflow', message: '', count: 2 });
  });

  it('an app that is not one of the list is an unknown app', async () => {
    const { send, runTick, collection } = await open();
    await send(report, 'nobody');
    await runTick();
    expect(collection(ERRORS).docs[0]).toMatchObject({ where: 'unknown-app' });
  });
});

describe("the service's facade and timer (D-493)", () => {
  it("recordErrors writes the process's records, and a new fingerprint is an alert", async () => {
    const { service, collection, calls } = await open();
    const [binding] = service.facades;
    const client = createFacadeClient(
      logsFacade,
      inProcessTransport(binding?.facade ?? logsFacade, binding?.implementation as never),
    );
    const answer = await client.recordErrors(
      {
        errors: [
          {
            fingerprint: '0123456789abcdef',
            source: 'server',
            where: 'identity',
            type: 'Error',
            message: 'boom',
            count: 4,
            firstAt: '2026-12-10T01:00:00.000Z',
            lastAt: '2026-12-10T01:00:40.000Z',
          },
        ],
      },
      { actor: undefined, requestId: 'r' },
    );
    expect(answer).toBeNull();
    expect(collection(ERRORS).docs).toHaveLength(1);
    // The fake database has no released schema: that is an alert of its own at the start.
    expect(calls.map(({ input }) => [input.kind, input.key])).toEqual([
      ['logs.schema.mismatch', 'fingerprint'],
      ['logs.error.new', '0123456789abcdef'],
    ]);
  });

  it('each tick writes the chunk and takes a snapshot; the stop writes the hour', async () => {
    const { service, runTick, collection, clock } = await open();
    service.append(lineOf({ at: clock.now().toISOString() }));
    await runTick();
    expect(collection('log_chunks').docs).toHaveLength(1);
    expect(collection(OPS_HOURS).docs).toHaveLength(0);
    await service.stop();
    opened.length = 0;
    expect(collection(OPS_HOURS).docs[0]).toMatchObject({ instance: 'p1', samples: 1 });
    expect(collection(OPS_HOURS).docs[0]?.['measures']).toMatchObject({
      inFlight: { max: 3, mean: 3 },
    });
  });

  it('the service calls notify, and a notify out of reach is only a log line', async () => {
    const { service, send, runTick, logger } = await open({ failingNotify: true });
    expect(service.calls).toEqual(['notify']);
    await send(report);
    await runTick();
    expect(logger.errors.map((line) => line.message)).toContain(
      'An alert of logs could not be raised.',
    );
  });
});

describe('an alert that notify does not take is told again', () => {
  const told = (calls: Awaited<ReturnType<typeof open>>['calls'], from = 0) =>
    calls
      .slice(from)
      // What a new process puts right at its first look (D-512) is not of these tests.
      .filter(({ call, input }) => call === 'raiseAlert' || input.key === 'deadLetters')
      .map(({ call, input }) => `${call} ${input.kind}`)
      .sort();

  it('a new error, a threshold and the day’s summary reach it at the next tick, once each', async () => {
    let deadLetters = 1;
    const { send, runTick, calls, notify } = await open({
      failingNotify: true,
      released: true,
      measures: () => ({ deadLetters }),
    });
    await send(report);
    await runTick();
    const all = [
      'raiseAlert logs.day.summary',
      'raiseAlert logs.error.new',
      'raiseAlert logs.ops.threshold',
    ];
    expect(told(calls)).toEqual(all);

    // Still away: one question a tick, not one for each that waits.
    let from = calls.length;
    await runTick();
    expect(calls.slice(from)).toHaveLength(1);

    from = calls.length;
    notify.failing = false;
    await runTick();
    expect(told(calls, from)).toEqual(all);
    from = calls.length;
    await runTick();
    expect(calls.slice(from)).toEqual([]);

    // The "put right" the same.
    notify.failing = true;
    deadLetters = 0;
    await runTick();
    from = calls.length;
    notify.failing = false;
    await runTick();
    expect(told(calls, from)).toEqual(['resolveAlert logs.ops.threshold']);
    from = calls.length;
    await runTick();
    expect(calls.slice(from)).toEqual([]);
  });

  it('the last word on a key stands: what is over by then is not raised late', async () => {
    let deadLetters = 1;
    const { runTick, calls, notify } = await open({
      failingNotify: true,
      released: true,
      measures: () => ({ deadLetters }),
    });
    await runTick();
    deadLetters = 0;
    await runTick();
    const from = calls.length;
    notify.failing = false;
    await runTick();
    expect(told(calls, from)).toEqual([
      'raiseAlert logs.day.summary',
      'resolveAlert logs.ops.threshold',
    ]);
  });

  it('what notify can never take is not asked again', async () => {
    const { send, runTick, calls, notify, logger } = await open({ released: true });
    await runTick();
    notify.failing = true;
    notify.failure = new ZodError([]);
    await send(report);
    await runTick();
    expect(logger.errors.map(({ message }) => message)).toEqual([
      'An alert of logs could not be raised.',
    ]);
    const from = calls.length;
    await runTick();
    expect(calls.slice(from)).toEqual([]);
  });

  it('at most 100 wait: past it the oldest goes', async () => {
    const { service, runTick, calls, notify } = await open({ failingNotify: true, released: true });
    const at = '2026-12-10T01:00:00.000Z';
    const binding = service.facades[0];
    const facade = createFacadeClient(
      logsFacade,
      inProcessTransport(logsFacade, binding?.implementation as never),
    );
    await facade.recordErrors(
      {
        errors: Array.from({ length: OWED_ALERTS_MAX + 20 }, (_, index) => ({
          fingerprint: index.toString(16).padStart(16, '0'),
          source: 'server' as const,
          where: 'catalog',
          type: 'Error',
          message: 'm',
          count: 1,
          firstAt: at,
          lastAt: at,
        })),
      },
      { actor: undefined, requestId: 'req-1' },
    );
    const from = calls.length;
    notify.failing = false;
    await runTick();
    const again = calls.slice(from).filter(({ input }) => input.kind === 'logs.error.new');
    expect(again).toHaveLength(OWED_ALERTS_MAX);
    expect(again[0]?.input.key).toBe((20).toString(16).padStart(16, '0'));
  });
});

describe('the schema alert of this release (D-400)', () => {
  type Calls = Awaited<ReturnType<typeof open>>['calls'];
  const schemaCalls = (calls: Calls) =>
    calls.filter(({ input }) => input.kind === 'logs.schema.mismatch');

  it("the first tick after the laptop's release resolves the start's alert, and only once", async () => {
    const { runTick, collection, calls } = await open();
    await runTick();
    expect(schemaCalls(calls).map(({ call }) => call)).toEqual(['raiseAlert']);

    release(collection);
    await runTick();
    await runTick();
    expect(schemaCalls(calls)).toEqual([
      expect.objectContaining({ call: 'raiseAlert' }),
      {
        call: 'resolveAlert',
        input: { kind: 'logs.schema.mismatch', service: 'logs', key: 'fingerprint' },
      },
    ]);
  });

  it("at the release's schema from the start: no alert, and an older process's is resolved", async () => {
    const { runTick, calls, logger } = await open({ released: true });
    await runTick();
    expect(schemaCalls(calls).map(({ call }) => call)).toEqual(['resolveAlert']);
    expect(logger.errors).toEqual([]);
  });

  it('a tick whose read of the schema fails says nothing and reads again at the next one', async () => {
    const { runTick, collection, calls, logger } = await open();
    release(collection);
    vi.spyOn(collection(MIGRATIONS_COLLECTION), 'findOne').mockRejectedValueOnce(
      new Error('the database is out of reach'),
    );
    await runTick();
    expect(schemaCalls(calls).map(({ call }) => call)).toEqual(['raiseAlert']);
    expect(logger.errors.map(({ message }) => message)).not.toContain(
      'The schema of the logs database could not be checked.',
    );

    await runTick();
    expect(schemaCalls(calls).map(({ call }) => call)).toEqual(['raiseAlert', 'resolveAlert']);
  });

  it('a notify out of reach at the resolve is only a log line, and the service is still ready', async () => {
    const { service, logger } = await open({ released: true, failingNotify: true });
    expect(logger.errors.map(({ message }) => message)).toEqual([
      'An alert of logs could not be resolved.',
    ]);
    const schema = service.readiness.find(({ name }) => name === 'schema:logs');
    expect(await schema?.check()).toBe(true);
  });
});

describe("logs' own part of the ops snapshot (D-494)", () => {
  it("AC-LOGS-4: its pool's longest wait since the last read, and the watch ends with the stop", async () => {
    const { client } = fakeDb();
    const service = createLogsService({
      client,
      dbName: 'logs',
      clock: createFakeClock(new Date('2026-12-10T01:00:00.000Z')),
      logger: memoryLogger(),
      facades: fakeFacades().facades,
      actorOf: () => undefined,
      every: () => () => undefined,
    });
    const pool = client as unknown as EventEmitter;

    pool.emit('connectionCheckedOut', { durationMS: 30.2 });
    expect(await service.probe?.()).toEqual({ dbPoolWaitMs: 30 });
    expect(await service.probe?.()).toEqual({ dbPoolWaitMs: 0 });
    await service.stop();
    expect(pool.listenerCount('connectionCheckedOut')).toBe(0);
  });
});
