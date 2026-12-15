import { randomUUID } from 'node:crypto';
import { Socket } from 'node:net';

import {
  DEAD_LETTERS_COLLECTION,
  HEAVY_QUEUE,
  OUTBOX_COLLECTION,
  type OutboxRecord,
} from '@beautinique/backend-events';
import { createMongoClient } from '@beautinique/backend-mongo';
import {
  createFacadeClient,
  inProcessTransport,
  type FacadeResolver,
  type ServiceModule,
} from '@beautinique/backend-server-kit';
import { createAuditService, releaseAuditSchema } from '@beautinique/service-audit';
import {
  createIdentityService,
  leakCheckOf,
  loadIdentityConfig,
} from '@beautinique/service-identity';
import { createLogsService, releaseLogsSchema } from '@beautinique/service-logs';
import { notifyFacade } from '@beautinique/service-notify/facade';
import { createFakeClock } from '@beautinique/shared-clock';
import { defineAuditActions } from '@beautinique/shared-contracts';
import { Queue } from 'bullmq';
import { ObjectId, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import { bundleDelivery } from '../src/events.ts';
import { openProcessJobs, type ProcessJobs } from '../src/jobs.ts';
import { moduleParts, queueParts } from '../src/parts.ts';
import { bundleResolver } from '../src/resolver.ts';

// The tests' real MongoDB and Valkey (`npm run infra:up -- backend`); always up in the CI.
const MONGO_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
const VALKEY_PORT = Number(process.env['BQ_VALKEY_PORT'] ?? 6379);
const MONGO_URI = `mongodb://127.0.0.1:${String(MONGO_PORT)}/?directConnection=true`;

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
if (!runs) console.warn('MongoDB or Valkey does not answer: ops.int.test.ts is skipped.');

const START = new Date('2026-12-10T10:00:00.000Z');
const fakeProducer = defineAuditActions('catalog', {
  'product.priceChanged': { description: 'A seller changed a price.', shown: ['pricePaise'] },
});
const quiet = () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() });

// An audited action of no list: audit refuses it, and at its last try it is a dead letter.
const refused = (eventId: string) =>
  JSON.stringify({
    eventId,
    type: 'catalog.audit.recorded',
    version: 1,
    occurredAt: START.toISOString(),
    producer: 'catalog',
    aggregate: { type: 'product', id: 'prd-1', version: 2 },
    actor: { type: 'account', id: 'acc-1' },
    correlationId: eventId,
    causationId: eventId,
    data: {
      action: 'catalog.product.deleted',
      actor: {
        accountId: 'acc-1',
        personId: 'per-1',
        role: 'seller-owner',
        app: 'seller',
        sessionId: 'ses-1',
      },
      target: { type: 'product', id: 'prd-1' },
      scope: { type: 'seller', id: 'sel-1' },
      changes: [],
      reason: null,
      result: 'succeeded',
      ip: null,
      browser: null,
      requestId: eventId,
    },
  });

interface NotifyCall {
  call: 'raiseAlert' | 'resolveAlert';
  kind: string;
  key: string;
  details?: Readonly<Record<string, unknown>>;
}

describe.skipIf(!runs)(
  "the ops snapshot's parts in bundle mode, for real: alerts are raised and resolved (AC-LOGS-4, D-494)",
  () => {
    const clock = createFakeClock(START);
    const suffix = randomUUID().slice(0, 8);
    const names = {
      identity: `bq_test_ops_identity_${suffix}`,
      audit: `bq_test_ops_audit_${suffix}`,
      logs: `bq_test_ops_logs_${suffix}`,
    };
    const prefix = `bq-test-ops-${suffix}`;
    const calls: NotifyCall[] = [];
    const ticks: (() => Promise<void>)[] = [];
    const modules: ServiceModule[] = [];
    let admin: MongoClient;
    let processJobs: ProcessJobs;
    let heavy: Queue;

    // Notify as the bundle has it, its input checked by its contract; it only keeps the calls.
    const notify = createFacadeClient(
      notifyFacade,
      inProcessTransport(notifyFacade, {
        raiseAlert: (input: { kind: string; key: string; details: Record<string, unknown> }) => {
          calls.push({ call: 'raiseAlert', ...input });
          return Promise.resolve(null);
        },
        resolveAlert: (input: { kind: string; key: string }) => {
          calls.push({ call: 'resolveAlert', ...input });
          return Promise.resolve(null);
        },
      } as never),
    );
    const others = bundleResolver(() => modules);
    const facades = ((facade: typeof notifyFacade) =>
      facade === notifyFacade ? notify : others(facade)) as unknown as FacadeResolver;
    const partsOf = (key: string) =>
      calls
        .filter((one) => one.key === key)
        .map(({ call, details }) => (details === undefined ? { call } : { call, details }));

    beforeAll(async () => {
      admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-ops-admin', maxPoolSize: 3 });
      await releaseAuditSchema(
        { where: 'development', uri: MONGO_URI, dbName: names.audit },
        { clock, owner: 'test' },
      );
      await releaseLogsSchema(
        { where: 'development', uri: MONGO_URI, dbName: names.logs },
        { clock, owner: 'test' },
      );
      const config = loadIdentityConfig({
        NODE_ENV: 'test',
        IDENTITY_MONGO_URI: MONGO_URI,
        IDENTITY_RELEASE_MONGO_URI: MONGO_URI,
        IDENTITY_MONGO_DB: names.identity,
        IDENTITY_BLIND_KEYS: `t1:${Buffer.alloc(32, 7).toString('base64url')}`,
        IDENTITY_FIELD_KEYS: `t1:${Buffer.alloc(32, 9).toString('base64url')}`,
        IDENTITY_LEAK_CHECK: 'fake',
      });
      processJobs = openProcessJobs({
        redisUrl: `redis://127.0.0.1:${String(VALKEY_PORT)}`,
        prefix,
        name: 'bq-test-ops-jobs',
        logger: quiet(),
      });
      heavy = new Queue(HEAVY_QUEUE, {
        connection: { host: '127.0.0.1', port: VALKEY_PORT },
        prefix,
      });

      modules.push(
        createLogsService({
          client: createMongoClient({
            uri: MONGO_URI,
            appName: 'bq-test-ops-logs',
            maxPoolSize: 3,
          }),
          dbName: names.logs,
          clock,
          logger: quiet(),
          facades,
          actorOf: () => undefined,
          // The root's parts and each module's, read at every snapshot, as the bundle gives them.
          parts: () => [...moduleParts(() => modules)(), queueParts(processJobs.jobs)],
          every: (_ms, work) => {
            ticks.push(work);
            return () => undefined;
          },
        }),
        createAuditService({
          client: createMongoClient({
            uri: MONGO_URI,
            appName: 'bq-test-ops-audit',
            maxPoolSize: 3,
          }),
          dbName: names.audit,
          clock,
          logger: quiet(),
          facades,
          alert: () => undefined,
          actorOf: () => undefined,
          producers: [fakeProducer],
          every: () => () => undefined,
          tickMs: 3_600_000,
          bootDelayMs: 3_600_000,
        }),
        createIdentityService({
          client: createMongoClient({
            uri: MONGO_URI,
            appName: 'bq-test-ops-identity',
            maxPoolSize: 3,
          }),
          releaseClient: createMongoClient({
            uri: MONGO_URI,
            appName: 'bq-test-ops-release',
            maxPoolSize: 1,
          }),
          dbName: names.identity,
          blindKeys: config.IDENTITY_BLIND_KEYS,
          fieldKeys: config.IDENTITY_FIELD_KEYS,
          leakCheck: leakCheckOf(config),
          tickMs: 3_600_000,
          bootDelayMs: 3_600_000,
          clock,
          logger: quiet(),
          actorOf: () => undefined,
          facades,
          delivery: {
            subscribers: new Set(['audit']),
            deliver: () => Promise.resolve('delivered'),
          },
          alert: () => Promise.resolve(),
        }),
      );
      for (const module of modules) await module.start();
    });

    afterAll(async () => {
      for (const module of [...modules].reverse()) await module.stop();
      await heavy.obliterate({ force: true });
      await heavy.close();
      await processJobs.stopWorkers();
      await processJobs.closeConnection();
      for (const name of Object.values(names)) await admin.db(name).dropDatabase();
      await admin.close();
    });

    const tick = async (done: (seen: readonly NotifyCall[]) => void) => {
      expect(ticks).toHaveLength(1);
      await ticks[0]?.();
      await vi.waitFor(
        () => {
          done(calls);
        },
        { timeout: 10_000, interval: 50 },
      );
    };

    test('an old outbox event, a dead letter and a full queue each raise their own alert, and each is resolved', async () => {
      // Identity: an event of 2 minutes that waits for its next try.
      const later = new Date(START.getTime() + 60 * 60_000);
      const _id = new ObjectId();
      await admin
        .db(names.identity)
        .collection<OutboxRecord>(OUTBOX_COLLECTION)
        .insertOne({
          _id,
          type: 'identity.audit.recorded',
          producer: 'identity',
          aggregateKey: `account:${new ObjectId().toHexString()}`,
          aggregateVersion: 1,
          occurredAt: new Date(START.getTime() - 120_000),
          payload: '{}',
          deliveries: [
            {
              subscriber: 'audit',
              status: 'pending',
              attempts: 1,
              nextAttemptAt: later,
              deliveredAt: null,
              lastError: null,
            },
          ],
          pendingCount: 1,
          nextAttemptAt: later,
          doneAt: null,
        });
      // Audit: one dead letter, through the bundle's delivery.
      expect(
        await bundleDelivery(() => modules).deliver({
          subscriber: 'audit',
          payload: refused('evt-ops-dead'),
          attempt: 5,
          maxAttempts: 5,
        }),
      ).toBe('dead');
      // The heavy queue: 101 jobs not done.
      await heavy.addBulk(
        Array.from({ length: 101 }, (_, index) => ({ name: 'test.fill', data: { index } })),
      );

      // The day's summary is the last call of a snapshot.
      await tick((seen) => {
        expect(seen.some((one) => one.kind === 'logs.day.summary')).toBe(true);
      });
      expect(partsOf('outboxAgeSeconds:identity')).toEqual([
        {
          call: 'raiseAlert',
          details: { measure: 'outboxAgeSeconds', part: 'identity', value: 120, threshold: 60 },
        },
      ]);
      expect(partsOf('deadLetters:audit')).toEqual([
        {
          call: 'raiseAlert',
          details: { measure: 'deadLetters', part: 'audit', value: 1, threshold: 0 },
        },
      ]);
      expect(partsOf('queueDepth:heavy')).toEqual([
        {
          call: 'raiseAlert',
          details: { measure: 'queueDepth', part: 'heavy', value: 101, threshold: 100 },
        },
      ]);
      // Every module that measures itself is a part. No pool waited a second, so each is only put
      // right once, at this process's first look, for what an earlier process left open (D-512).
      for (const part of ['logs', 'audit', 'identity']) {
        expect(partsOf(`dbPoolWaitMs:${part}`)).toEqual([{ call: 'resolveAlert' }]);
      }

      // Dealt with: the event delivered, the letter resolved, the queue emptied.
      await admin
        .db(names.identity)
        .collection<OutboxRecord>(OUTBOX_COLLECTION)
        .updateOne({ _id }, { $set: { pendingCount: 0, nextAttemptAt: null, doneAt: START } });
      await admin
        .db(names.audit)
        .collection(DEAD_LETTERS_COLLECTION)
        .updateOne({ eventId: 'evt-ops-dead' }, { $set: { resolvedAt: START } });
      await heavy.obliterate({ force: true });

      const keys = ['outboxAgeSeconds:identity', 'deadLetters:audit', 'queueDepth:heavy'];
      await tick((seen) => {
        for (const key of keys) {
          expect(seen.some((one) => one.key === key && one.call === 'resolveAlert')).toBe(true);
        }
      });
      for (const key of keys) {
        expect(partsOf(key).map((one) => one.call)).toEqual(['raiseAlert', 'resolveAlert']);
        expect(calls.find((one) => one.key === key && one.call === 'resolveAlert')?.kind).toBe(
          'logs.ops.threshold',
        );
      }
    });
  },
);
