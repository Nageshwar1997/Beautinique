import { fork } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { Socket } from 'node:net';

import { createMongoClient } from '@beautinique/backend-mongo';
import { logsFacade } from '@beautinique/service-logs/facade';
import { systemClock } from '@beautinique/shared-clock';
import { afterAll, describe, expect, test } from 'vitest';

import type { ServiceEntry } from '../src/registry.ts';
import { splitResolver } from '../src/resolver.ts';
import { childChecks, startChildren, stopChildren, type Spawn } from '../src/split.ts';

// The tests' real MongoDB and Valkey (`npm run infra:up -- backend`); always up in the CI.
const MONGO_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
const VALKEY_PORT = Number(process.env['BQ_VALKEY_PORT'] ?? 6379);
const REDIS_URL = `redis://127.0.0.1:${String(VALKEY_PORT)}`;
const MONGO_URI = `mongodb://127.0.0.1:${String(MONGO_PORT)}/?directConnection=true`;
const PORT = 4191; // not the laptop's split port, so a running `npm run dev` is left alone

function reachable(port: number): Promise<boolean> {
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
    socket.connect(port, '127.0.0.1');
  });
}

const runs =
  process.env['CI'] !== undefined ||
  ((await reachable(MONGO_PORT)) && (await reachable(VALKEY_PORT)));
if (!runs) console.warn('MongoDB or Valkey does not answer: split.int.test.ts is skipped.');

describe.skipIf(!runs)(
  'split mode for real: the logs service in its own process (D-479, SR-071)',
  () => {
    const dbName = `bq_test_split_${randomUUID().slice(0, 8)}`;
    const admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-split', maxPoolSize: 2 });

    afterAll(async () => {
      await admin.db(dbName).dropDatabase();
      await admin.close();
    });

    test('the gateway forks service-main; a signed facade call is answered; a stop message ends it and writes the lines', async () => {
      // The child reads its keys from its env, as on a platform; no env file is opened.
      const spawn: Spawn = (path, args, options) =>
        fork(path, args, {
          ...options,
          env: {
            ...process.env,
            NODE_ENV: 'production',
            LOGS_MONGO_URI: MONGO_URI,
            LOGS_MONGO_DB: dbName,
          },
        });
      const entry: ServiceEntry = {
        service: 'logs',
        splitPort: PORT,
        open: () => {
          throw new Error('the parent never opens a service in split mode');
        },
      };
      const keyHex = randomBytes(32).toString('hex');
      const children = await startChildren({
        entries: [entry],
        keyHex,
        redisUrl: REDIS_URL,
        spawn,
        readyMs: 30_000,
      });
      try {
        expect(await childChecks(children)[0]?.check()).toBe(true);

        const logs = splitResolver({
          key: { id: 'split', secret: Buffer.from(keyHex, 'hex') },
          clock: systemClock,
          portOf: () => PORT,
        })(logsFacade);
        const line = {
          kind: 'request' as const,
          at: '2026-12-01T10:00:00.000Z',
          requestId: 'split-1',
          method: 'GET',
          route: '/api/v1/catalog/products/:productId',
          status: 200,
          durationMs: 9,
          ip: '203.0.113.7',
        };
        expect(await logs.append(line, { actor: undefined, requestId: 'split-1' })).toBeNull();

        // A call signed with another key is turned away.
        const stranger = splitResolver({
          key: { id: 'split', secret: randomBytes(32) },
          clock: systemClock,
          portOf: () => PORT,
        })(logsFacade);
        await expect(
          stranger.append(line, { actor: undefined, requestId: 'split-2' }),
        ).rejects.toMatchObject({ status: 401 });
      } finally {
        await stopChildren(children);
      }

      const child = children[0]?.process;
      expect(child?.exitCode).toBe(0);
      expect(await childChecks(children)[0]?.check()).toBe(false);
      const chunks = await admin.db(dbName).collection('log_chunks').find().toArray();
      expect(chunks.map((chunk) => chunk['count'] as number)).toEqual([1]);
    }, 60_000);
  },
);
