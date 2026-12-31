import { randomUUID } from 'node:crypto';

import type { JobQueues } from '@beautinique/backend-events';
import {
  acquireLease,
  createMongoClient,
  MIGRATIONS_COLLECTION,
  RELEASE_LEASE_MS,
  releaseSchema,
} from '@beautinique/backend-mongo';
import { createFakeClock } from '@beautinique/shared-clock';
import { ObjectId, type Db, type MongoClient } from 'mongodb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { logisticsCollections } from '../src/collections.ts';
import { PINCODES, type PincodeRecord } from '../src/places.ts';
import { createLogisticsService, type LogisticsService } from '../src/service.ts';
import { integrationRuns, MONGO_URI } from './utils/mongo.ts';

const runs = await integrationRuns('service.int.test.ts');
const clock = createFakeClock(new Date('2026-12-22T06:00:00.000Z'));

const ELSEWHERE =
  'Another process holds the logistics data migrations; they are asked for again until they are done.';
const STOPPED =
  'The logistics data migrations stopped before their end; the next run goes on from there.';

/** A queue that takes nothing: no job runs here. */
const jobs: JobQueues = {
  service: () => ({
    enqueue: () => Promise.resolve(),
    requeuePending: () => Promise.resolve(0),
  }),
  startWorkers: () => undefined,
  holdHeavy: () => undefined,
  depths: () => Promise.resolve({}),
  close: () => Promise.resolve(),
};

describe.skipIf(!runs)('the data migrations of a start (docs/ARCHITECTURE.md §10.4)', () => {
  let admin: MongoClient;
  let db: Db;
  let service: LogisticsService | undefined;
  let warnings: string[];

  const open = (migrationRetryMs?: number) => {
    warnings = [];
    const opened = createLogisticsService({
      client: createMongoClient({ uri: MONGO_URI, appName: 'bq-test-logistics', maxPoolSize: 3 }),
      releaseClient: createMongoClient({
        uri: MONGO_URI,
        appName: 'bq-test-logistics-release',
        maxPoolSize: 1,
      }),
      dbName: db.databaseName,
      clock,
      logger: {
        error: (_fields, message) => warnings.push(`error: ${message}`),
        warn: (_fields, message) => warnings.push(message),
        info: () => undefined,
      },
      actorOf: () => undefined,
      jobs,
      alert: () => undefined,
      delivery: {
        subscribers: new Set(['audit', 'notify']),
        deliver: () => Promise.resolve('delivered'),
      },
      tickMs: 3_600_000,
      bootDelayMs: 3_600_000,
      ...(migrationRetryMs === undefined ? {} : { migrationRetryMs }),
    });
    service = opened;
    return opened;
  };
  /** The lease of the migrations, as a process that was killed left it. */
  const heldByAnother = () =>
    acquireLease(db, {
      name: 'release-data',
      owner: 'killed',
      now: clock.now(),
      ttlMs: RELEASE_LEASE_MS,
    });
  const migration = () =>
    db
      .collection<{ _id: string; done?: boolean; after?: unknown }>(MIGRATIONS_COLLECTION)
      .findOne({ _id: 'data:2026-12-pincode-states' });

  beforeAll(() => {
    admin = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-logistics-admin',
      maxPoolSize: 3,
    });
  });

  beforeEach(async () => {
    db = admin.db(`bq_test_logistics_service_${randomUUID().slice(0, 8)}`);
    await releaseSchema(db, logisticsCollections, { clock, owner: 'test' });
    // Of two states, as an import before the migration left it.
    await db.collection<PincodeRecord>(PINCODES).insertOne({
      _id: '413999',
      states: [27, 29],
      subDistricts: [],
      dataPrimary: null,
      primary: null,
      primaryBy: 'data',
      review: false,
      retired: false,
      importId: new ObjectId(),
      updatedAt: clock.now(),
    });
  });

  afterEach(async () => {
    await service?.stop();
    service = undefined;
    await db.dropDatabase();
  });

  afterAll(async () => {
    await admin.close();
  });

  it('go on once the lease of a killed process is out, and the start does not wait for them', async () => {
    await heldByAnother();
    const starting = open(20);
    await starting.start();
    await vi.waitFor(() => {
      expect(warnings).toEqual([ELSEWHERE]);
    });
    clock.advance(RELEASE_LEASE_MS - 1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await migration()).toBeNull();

    clock.advance(1);
    await starting.migrated;
    expect(await migration()).toMatchObject({ done: true });
    expect(await db.collection(PINCODES).findOne({}, { projection: { others: 1 } })).toMatchObject({
      others: [{ state: 29 }],
    });
    // Said once, however often they were asked for.
    expect(warnings).toEqual([ELSEWHERE]);
  });

  it('a stop ends the wait for the lease at once', async () => {
    await heldByAnother();
    const starting = open();
    await starting.start();
    await vi.waitFor(() => {
      expect(warnings).toEqual([ELSEWHERE]);
    });
    const before = performance.now();
    await starting.stop();
    expect(performance.now() - before).toBeLessThan(2_000);
    expect(await migration()).toBeNull();
  });

  it('a stop between two batches says so, and the next start goes on from there', async () => {
    const first = open();
    await first.start();
    await vi.waitFor(async () => {
      expect(await migration()).toMatchObject({ after: '413999' });
    });
    await first.stop();
    expect(warnings).toEqual([STOPPED]);
    expect((await migration())?.done).toBeUndefined();

    const next = open();
    await next.start();
    await next.migrated;
    expect(await migration()).toMatchObject({ done: true });
    expect(warnings).toEqual([]);
  });
});
