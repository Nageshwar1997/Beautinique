import { randomUUID } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

import {
  createMongoClient,
  MIGRATIONS_COLLECTION,
  releasedFingerprint,
} from '@beautinique/backend-mongo';
import type { ReadinessCheck } from '@beautinique/backend-server-kit';
import { createFacadeClient, inProcessTransport } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { MongoClient, type Binary, type Db, type Document } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import {
  AUDIT_ANCHORS,
  ERRORS,
  ERRORS_TTL_DAYS,
  LOG_CHUNKS,
  LOG_TTL_DAYS,
  logsCollections,
  OPS_DAILY,
  OPS_DAILY_TTL_DAYS,
  OPS_BACKUPS,
  OPS_BACKUPS_TTL_DAYS,
  OPS_HOURS,
  OPS_HOURS_TTL_DAYS,
  OPS_WAKES,
  OPS_WAKES_TTL_DAYS,
} from '../src/collections.ts';
import { createErrorStore, createErrorTally } from '../src/errors.ts';
import { logsFacade } from '../src/facade.ts';
import { releaseLogsSchema } from '../src/release.ts';
import { createLogsService, type LogsService } from '../src/service.ts';
import { fakeFacades, lineOf, memoryLogger } from './utils/lines.ts';
import { closedMongoDoor } from './utils/mongo-door.ts';
import { HELD_TTL_SECONDS, holdTtls, integrationRuns, MONGO_URI } from './utils/mongo.ts';

const runs = await integrationRuns('service.int.test.ts');
const clock = createFakeClock(new Date('2026-12-01T10:00:00.000Z'));

/** Each part of `/ready` of one service, by name. */
const readyOf = async (service: {
  readiness: readonly ReadinessCheck[];
}): Promise<Record<string, boolean>> =>
  Object.fromEntries(
    await Promise.all(
      service.readiness.map(async ({ name, check }): Promise<[string, boolean]> => [
        name,
        await check(),
      ]),
    ),
  );

/** The laptop's release as `migrations` keeps it: only the record, so no TTL starts here. */
const markReleased = (db: Db, fingerprint: string) =>
  db
    .collection<{ _id: string; at: Date; fingerprint: string }>(MIGRATIONS_COLLECTION)
    .insertOne({ _id: 'schema', at: clock.now(), fingerprint });

describe.skipIf(!runs)('the logs service on the real MongoDB (docs/tasks/04-logs/TASK.md)', () => {
  const dbName = `bq_test_logs_${randomUUID().slice(0, 8)}`;
  const bareDbName = `bq_test_logs_bare_${randomUUID().slice(0, 8)}`;
  const target = { where: 'development' as const, uri: MONGO_URI, dbName };
  let admin: MongoClient;
  let releasedTtls: Record<string, number> = {};

  const open = (
    name = dbName,
    client = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-logs', maxPoolSize: 3 }),
  ) => {
    const logger = memoryLogger();
    let tick = () => Promise.resolve();
    const { facades, calls } = fakeFacades();
    const service = createLogsService({
      client,
      dbName: name,
      clock,
      logger,
      facades,
      actorOf: () => undefined,
      // No timer: a test runs the 60 s tick itself.
      every: (_ms, work) => {
        tick = work;
        return () => undefined;
      },
    });
    return { service, logger, calls, tick: () => tick() };
  };
  const chunksOf = async (name = dbName) =>
    (await admin.db(name).collection(LOG_CHUNKS).find().toArray()) as Document[];
  const linesOf = (chunk: Document) =>
    gunzipSync((chunk['data'] as Binary).buffer)
      .toString('utf8')
      .trimEnd()
      .split('\n')
      .map((text) => JSON.parse(text) as Record<string, unknown>);

  beforeAll(async () => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-logs-admin', maxPoolSize: 3 });
    await releaseLogsSchema(target, { clock, owner: 'test' });
    // The fake clock's chunks pass their TTL by the wall clock: only this file takes them.
    releasedTtls = await holdTtls(admin.db(dbName));
  });

  afterAll(async () => {
    await admin.db(dbName).dropDatabase();
    await admin.db(bareDbName).dropDatabase();
    await admin.close();
  });

  test('D-400: the release step makes log_chunks with its validator and the TTL on startAt; again, nothing', async () => {
    const indexes = (await admin
      .db(dbName)
      .collection(LOG_CHUNKS)
      .listIndexes()
      .toArray()) as Document[];
    expect(indexes.find((index) => index['name'] === 'startAt_ttl')).toMatchObject({
      key: { startAt: 1 },
      expireAfterSeconds: HELD_TTL_SECONDS,
    });
    expect(releasedTtls[`${LOG_CHUNKS}.startAt_ttl`]).toBe(LOG_TTL_DAYS * 24 * 60 * 60);
    expect(await releasedFingerprint(admin.db(dbName))).toBe(logsCollections.fingerprint);
    expect((await releaseLogsSchema(target, { clock, owner: 'test' })).kind).toBe('unchanged');

    // The validator turns away a chunk with no time.
    await expect(
      admin.db(dbName).collection(LOG_CHUNKS).insertOne({ count: 1 }),
    ).rejects.toMatchObject({ code: 121 });
  });

  test('AC-LOGS-2, SR-105: lines go as one gzip chunk; a network over the limit is one count', async () => {
    const { service, logger } = open();
    await service.start();
    expect(logger.errors).toEqual([]);
    expect(await readyOf(service)).toEqual({ 'mongo:logs': true, 'schema:logs': true });

    const requests = [1, 2, 3].map((n) => lineOf({ requestId: `req-${String(n)}` }));
    for (const line of requests) service.append(line);
    for (let n = 0; n < 102; n += 1) {
      service.append(
        lineOf({ kind: 'wake', route: '/wake', status: 204, requestId: `w-${String(n)}` }),
      );
    }
    await service.stop();

    const chunks = await chunksOf();
    expect(chunks).toHaveLength(1);
    const [chunk] = chunks as [Document];
    expect(chunk['count']).toBe(104);
    expect(chunk['startAt']).toEqual(new Date('2026-12-01T10:00:00.000Z'));
    const lines = linesOf(chunk);
    expect(lines.slice(0, 3)).toEqual(requests);
    expect(lines.filter((line) => line['kind'] === 'wake')).toHaveLength(100);
    expect(lines.at(-1)).toEqual({
      kind: 'summary',
      of: 'wake',
      network: '203.0.113.7',
      route: '/wake',
      count: 2,
      firstAt: '2026-12-01T10:00:00.000Z',
      lastAt: '2026-12-01T10:00:00.000Z',
    });
  });

  test('D-493: the release makes errors, ops_hours and ops_daily with their TTLs and validators', async () => {
    const day = 24 * 60 * 60;
    expect(releasedTtls[`${ERRORS}.recordedAt_ttl`]).toBe(ERRORS_TTL_DAYS * day);
    expect(releasedTtls[`${OPS_HOURS}.hour_ttl`]).toBe(OPS_HOURS_TTL_DAYS * day);
    expect(releasedTtls[`${OPS_DAILY}.createdAt_ttl`]).toBe(OPS_DAILY_TTL_DAYS * day);
    for (const name of [ERRORS, OPS_HOURS, OPS_DAILY]) {
      await expect(admin.db(dbName).collection(name).insertOne({ count: 1 })).rejects.toMatchObject(
        {
          code: 121,
        },
      );
    }
  });

  test('one record of a window that the database refuses does not take the others, or their alerts, with it', async () => {
    const errors = admin.db(dbName).collection(ERRORS);
    const raised: string[] = [];
    const store = createErrorStore({
      db: admin.db(dbName),
      logger: memoryLogger(),
      raise: (_kind, fingerprint) => {
        raised.push(fingerprint);
        return Promise.resolve();
      },
    });
    const errorOf = (message: string) => ({
      source: 'app' as const,
      where: 'customer',
      type: 'Error',
      message,
    });
    try {
      // Many short emails: the text grows as they are masked (300 is the most a record takes).
      const tally = createErrorTally();
      for (const message of ['the first', 'x@y.zz '.repeat(42), 'the third']) {
        tally.add(errorOf(message), clock.now());
      }
      const window = tally.drain();
      await store.record(window, clock.now());
      expect(await errors.countDocuments()).toBe(3);
      expect(raised).toEqual(window.map((record) => record.fingerprint));

      // One that is refused whatever comes: it is thrown, and only then.
      raised.length = 0;
      const more = ['fourth', 'fifth', 'sixth'].map((message, index) => ({
        ...errorOf(index === 1 ? 'm'.repeat(301) : message),
        fingerprint: String(index).repeat(16),
        count: 1,
        firstAt: clock.now().toISOString(),
        lastAt: clock.now().toISOString(),
      }));
      await expect(store.record(more, clock.now())).rejects.toThrow('Document failed validation');
      expect(await errors.distinct('message', { fingerprint: /^[02]{16}$/ })).toEqual([
        'fourth',
        'sixth',
      ]);
      expect(raised).toEqual(['0'.repeat(16), '2'.repeat(16)]);
      expect(await errors.countDocuments()).toBe(5);
    } finally {
      await errors.deleteMany({});
    }
  });

  test('AC-LOGS-5, D-493: the facade reads back the lines of a window, of one request, and records errors', async () => {
    await admin.db(dbName).collection(LOG_CHUNKS).deleteMany({});
    const { service } = open();
    await service.start();
    const [binding] = service.facades;
    const client = createFacadeClient(
      logsFacade,
      inProcessTransport(binding?.facade ?? logsFacade, binding?.implementation as never),
    );
    const call = { actor: undefined, requestId: 'read' };
    service.append(lineOf({ requestId: 'read-1', at: '2026-12-01T10:00:01.000Z' }));
    service.append(lineOf({ requestId: 'read-2', at: '2026-12-01T10:00:02.000Z' }));
    await service.flush();

    const window = { from: '2026-12-01T09:00:00.000Z', to: '2026-12-01T11:00:00.000Z' };
    const all = await client.requestLines(window, call);
    const one = await client.requestLines({ ...window, requestId: 'read-1' }, call);
    await client.recordErrors(
      {
        errors: [
          {
            fingerprint: 'fedcba9876543210',
            source: 'server',
            where: 'identity',
            type: 'Error',
            message: 'boom',
            count: 1,
            firstAt: '2026-12-01T10:00:00.000Z',
            lastAt: '2026-12-01T10:00:00.000Z',
          },
        ],
      },
      call,
    );
    await service.stop();

    expect(all.items.map((item) => (item.kind === 'summary' ? '' : item.requestId))).toEqual([
      'read-2',
      'read-1',
    ]);
    expect(one.items).toHaveLength(1);
    expect(await admin.db(dbName).collection(ERRORS).countDocuments()).toBe(1);
  });

  test("the facade's append goes to the same chunks, and answers null", async () => {
    await admin.db(dbName).collection(LOG_CHUNKS).deleteMany({});
    const { service } = open();
    await service.start();
    const [binding] = service.facades;
    const client = createFacadeClient(
      logsFacade,
      inProcessTransport(binding?.facade ?? logsFacade, binding?.implementation as never),
    );

    const answer = await client.append(lineOf({ requestId: 'via-facade' }), {
      actor: undefined,
      requestId: 'via-facade',
    });
    await service.stop();

    expect(answer).toBeNull();
    const [chunk] = (await chunksOf()) as [Document];
    expect(linesOf(chunk)).toEqual([lineOf({ requestId: 'via-facade' })]);
  });

  test('D-486 rule 8: a day is anchored once; the same again is fine, another hash is a conflict', async () => {
    const { service } = open();
    await service.start();
    const [binding] = service.facades;
    const client = createFacadeClient(
      logsFacade,
      inProcessTransport(binding?.facade ?? logsFacade, binding?.implementation as never),
    );
    const call = { actor: undefined, requestId: 'anchor' };
    const day = (n: number) => `2026-11-${String(n).padStart(2, '0')}`;
    const anchorOf = (n: number, hash = String(n % 10).repeat(64)) => ({
      day: day(n),
      hash,
      count: n,
    });

    for (const n of [3, 1, 2]) expect(await client.anchorAuditDay(anchorOf(n), call)).toBeNull();
    expect(await client.anchorAuditDay(anchorOf(2), call)).toBeNull();
    await expect(client.anchorAuditDay(anchorOf(2, 'f'.repeat(64)), call)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await expect(client.anchorAuditDay({ ...anchorOf(2), count: 3 }, call)).rejects.toMatchObject({
      code: 'CONFLICT',
    });

    // The oldest first, only within the range, and only the day, the hash and the count.
    expect(await client.auditAnchors({ from: day(2), to: day(9) }, call)).toEqual([
      anchorOf(2),
      anchorOf(3),
    ]);
    expect(await client.auditAnchors({ from: day(4), to: day(9) }, call)).toEqual([]);
    const kept = (await admin
      .db(dbName)
      .collection(AUDIT_ANCHORS)
      .findOne({ day: day(1) })) as Document;
    expect(kept['anchoredAt']).toEqual(clock.now());

    // The validator turns away an anchor that is not a SHA-256, and the index a second one of a day.
    const anchors = admin.db(dbName).collection(AUDIT_ANCHORS);
    await expect(
      anchors.insertOne({ day: day(5), hash: 'x', count: 1, anchoredAt: clock.now() }),
    ).rejects.toMatchObject({ code: 121 });
    await expect(
      anchors.insertOne({ ...anchorOf(1, 'e'.repeat(64)), anchoredAt: clock.now() }),
    ).rejects.toMatchObject({ code: 11000 });
    await service.stop();
  });

  test("D-508: the server's wakes of the last day, each joined with its first pass, and the last backup's day", async () => {
    const day = 24 * 60 * 60;
    expect(releasedTtls[`${OPS_WAKES}.at_ttl`]).toBe(OPS_WAKES_TTL_DAYS * day);
    expect(releasedTtls[`${OPS_BACKUPS}.recordedAt_ttl`]).toBe(OPS_BACKUPS_TTL_DAYS * day);
    const { service } = open();
    await service.start();
    const [binding] = service.facades;
    const client = createFacadeClient(
      logsFacade,
      inProcessTransport(binding?.facade ?? logsFacade, binding?.implementation as never),
    );
    const call = { actor: undefined, requestId: 'ops' };
    // From one moment: the clock moves on below, between the two backups.
    const start = clock.now().getTime();
    const hoursAgo = (hours: number) => new Date(start - hours * 60 * 60_000).toISOString();
    const wake = (n: number) => String(n).repeat(24);

    expect(await client.opsRecords({}, call)).toEqual({ wakes: [], backup: null });
    for (const [wakeId, kind, at] of [
      [wake(1), 'booted', hoursAgo(25)],
      // A pass of a wake that began before the day: not shown alone.
      [wake(1), 'swept', hoursAgo(23.9)],
      [wake(2), 'booted', hoursAgo(5)],
      [wake(2), 'swept', hoursAgo(4.99)],
      [wake(3), 'booted', hoursAgo(1)],
    ] as const) {
      expect(await client.recordWake({ wakeId, kind, at, version: 'abc1234' }, call)).toBeNull();
    }
    expect(await client.recordBackup({ day: '2026-11-29', note: 'Atlas export' }, call)).toBeNull();
    clock.advance(1_000);
    expect(await client.recordBackup({ day: '2026-11-30', note: '' }, call)).toBeNull();

    expect(await client.opsRecords({}, call)).toEqual({
      wakes: [
        { bootedAt: hoursAgo(1), sweptAt: null, version: 'abc1234' },
        { bootedAt: hoursAgo(5), sweptAt: hoursAgo(4.99), version: 'abc1234' },
      ],
      backup: { day: '2026-11-30', note: '', recordedAt: clock.now().toISOString() },
    });
    await expect(
      client.recordWake({ wakeId: 'x', kind: 'booted', at: hoursAgo(0), version: 'v' }, call),
    ).rejects.toThrow('wakeId must be 24 hex characters.');
    // The validators turn away what the facade would never send.
    for (const [name, record] of [
      [OPS_WAKES, { wakeId: wake(4), kind: 'woke', at: clock.now(), version: 'v' }],
      [OPS_BACKUPS, { day: '30-11-2026', note: '', recordedAt: clock.now() }],
    ] as const) {
      await expect(admin.db(dbName).collection(name).insertOne(record)).rejects.toMatchObject({
        code: 121,
      });
    }
    await service.stop();
  });

  test('a database not at this release: the start says so, /ready says so until the release (QA-Q-14), and the service still takes lines', async () => {
    const { service, logger, calls } = open(bareDbName);
    await service.start();
    expect(await readyOf(service)).toEqual({ 'mongo:logs': true, 'schema:logs': false });
    // The laptop's release while it runs: ready from then on, with no restart, and the alert ends.
    await markReleased(admin.db(bareDbName), logsCollections.fingerprint);
    expect(await readyOf(service)).toEqual({ 'mongo:logs': true, 'schema:logs': true });
    // A second read resolves nothing again.
    expect(await readyOf(service)).toEqual({ 'mongo:logs': true, 'schema:logs': true });
    expect(
      calls.filter(({ input }) => input.kind === 'logs.schema.mismatch').map(({ call }) => call),
    ).toEqual(['raiseAlert', 'resolveAlert']);

    expect(logger.errors).toEqual([
      expect.objectContaining({
        message: expect.stringContaining('npm run db:release -- logs') as string,
        fields: { released: 'none', planned: logsCollections.fingerprint },
      }),
    ]);
    service.append(lineOf());
    await service.stop();
    expect(await chunksOf(bareDbName)).toHaveLength(1);
  });

  test('a database out of reach at the start: the first tick after it is back connects and writes the lines held', async () => {
    await admin.db(dbName).collection(LOG_CHUNKS).deleteMany({});
    const door = await closedMongoDoor();
    const late = open(dbName, new MongoClient(door.uri, { serverSelectionTimeoutMS: 300 }));
    try {
      await late.service.start();
      late.service.append(lineOf({ requestId: 'req-late' }));
      await late.tick();
      expect(late.logger.errors.map(({ message }) => message)).toContain(
        'A chunk of request logs was not written; the next flush tries again.',
      );
      const said = late.logger.errors.length;

      door.open();
      await late.tick();

      expect(await readyOf(late.service)).toEqual({ 'mongo:logs': true, 'schema:logs': true });
      const [chunk] = (await chunksOf()) as [Document];
      expect(linesOf(chunk)).toEqual([lineOf({ requestId: 'req-late' })]);
      expect(late.logger.errors).toHaveLength(said);
    } finally {
      await late.service.stop();
      await door.stop();
    }
  });

  test('a check of /ready after the stop does not open the client again', async () => {
    const { service } = open(`${bareDbName}_stopped`);
    await service.start();
    await service.stop();
    const connects = vi.spyOn(MongoClient.prototype, 'connect');
    try {
      await expect(readyOf(service)).rejects.toThrow();
      expect(connects).not.toHaveBeenCalled();
    } finally {
      connects.mockRestore();
    }
  });

  test('a stop with nothing held writes nothing', async () => {
    await admin.db(dbName).collection(LOG_CHUNKS).deleteMany({});
    const { service }: { service: LogsService } = open();
    await service.start();
    await service.stop();
    expect(await chunksOf()).toEqual([]);
  });
});
