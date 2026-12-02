import { Socket } from 'node:net';

import { describe, expect, test } from 'vitest';

import { openProcessJobs } from '../src/jobs.ts';
import { memoryLogger } from './utils/http.ts';

// The tests' real Valkey (`npm run infra:up -- backend`); always up in the CI.
const VALKEY_PORT = Number(process.env['BQ_VALKEY_PORT'] ?? 6379);

function valkeyReachable(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new Socket();
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(1_000);
    socket.once('connect', () => {
      done(true);
    });
    socket.once('timeout', () => {
      done(false);
    });
    socket.once('error', () => {
      done(false);
    });
    socket.connect(VALKEY_PORT, '127.0.0.1');
  });
}

const runs = process.env['CI'] !== undefined || (await valkeyReachable());
if (!runs) console.warn('Valkey does not answer: jobs.int.test.ts is skipped.');

describe.skipIf(!runs)("the process's job queues on the real Valkey", () => {
  test('on the real Valkey the workers start, stop and the connection closes', async () => {
    const logger = { ...memoryLogger(), warn: () => undefined };
    const processJobs = openProcessJobs({
      redisUrl: `redis://127.0.0.1:${String(VALKEY_PORT)}`,
      prefix: `bq-test-gateway-${String(process.pid)}`,
      name: 'bq-test-gateway-jobs',
      logger,
    });
    processJobs.jobs.startWorkers();
    await processJobs.stopWorkers();
    await processJobs.closeConnection();
    expect(logger.errors).toEqual([]);
  });
});
