import { randomUUID } from 'node:crypto';

import { createMongoClient } from '@beautinique/backend-mongo';
import { createFakeClock } from '@beautinique/shared-clock';
import { Binary, type Db, type Document, type MongoClient, type ObjectId } from 'mongodb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';

import {
  CHUNK_BEHIND_DAYS,
  createChain,
  dayHashOf,
  GENESIS_HASH,
  PART_ENTRIES,
  type AuditDay,
  type ChainAlertKind,
  type DayAnchor,
} from '../src/chain.ts';
import {
  AUDIT_CHUNKS,
  AUDIT_DAYS,
  AUDIT_ENTRIES,
  CHUNK_AGE_DAYS,
  ENTRY_TTL_DAYS,
  SECURITY_EVENTS,
} from '../src/collections.ts';
import { dayStart } from '../src/days.ts';
import {
  contentHashOf,
  entryOfAction,
  entryOfDenied,
  entryOfEvent,
  withHash,
  type AuditEntry,
  type StoredEntry,
} from '../src/entries.ts';
import { releaseAuditSchema } from '../src/release.ts';
import {
  actionRecord,
  catalogAudit,
  deniedCall,
  memoryLogger,
  recordedEvent,
} from './utils/fixtures.ts';
import { HELD_TTL_SECONDS, holdTtls, integrationRuns, MONGO_URI } from './utils/mongo.ts';

const runs = await integrationRuns('chain.int.test.ts');
const clock = createFakeClock(new Date('2026-11-05T19:00:00.000Z'));

interface Raised {
  kind: ChainAlertKind;
  key: string;
  details: Readonly<Record<string, string | number>>;
}

describe.skipIf(!runs)('the chain of days on the real MongoDB (D-486 rules 6 to 8)', () => {
  const dbName = `bq_test_audit_chain_${randomUUID().slice(0, 8)}`;
  let admin: MongoClient;
  let db: Db;
  const anchors = new Map<string, DayAnchor>();
  let raised: Raised[] = [];
  const putRight: string[] = [];
  let releasedTtls: Record<string, number> = {};
  const logger = memoryLogger();

  const chain = () =>
    createChain({
      db,
      clock,
      anchors: {
        put: (anchor) => {
          anchors.set(anchor.day, { ...anchor });
          return Promise.resolve();
        },
        range: (from, to) =>
          Promise.resolve(
            [...anchors.values()]
              .filter((anchor) => anchor.day >= from && anchor.day <= to)
              .sort((left, right) => (left.day < right.day ? -1 : 1)),
          ),
      },
      alert: (kind, key, details) => {
        raised.push({ kind, key, details });
        return Promise.resolve();
      },
      chunkedLate: (day) => {
        putRight.push(day);
        return Promise.resolve();
      },
      logger,
    });

  const entries = () => db.collection<StoredEntry & { _id?: ObjectId }>(AUDIT_ENTRIES);
  const put = async (recordedAt: string, requestId = 'req-chain') =>
    entries().insertOne(withHash(entryOfDenied(deniedCall({ requestId }), new Date(recordedAt))));
  const daysOf = async () =>
    db
      .collection<AuditDay>(AUDIT_DAYS)
      .find({}, { projection: { _id: 0 } })
      .sort({ day: 1 })
      .toArray();
  const kinds = () => raised.map((alert) => `${alert.kind} ${alert.key}`);

  beforeAll(async () => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-audit-chain', maxPoolSize: 3 });
    await releaseAuditSchema(
      { where: 'development', uri: MONGO_URI, dbName },
      { clock, owner: 'test' },
    );
    db = admin.db(dbName);
    // The days here pass their TTL by the wall clock: only this file takes their entries.
    releasedTtls = await holdTtls(db);
  });

  afterAll(async () => {
    await admin.db(dbName).dropDatabase();
    await admin.close();
  });

  beforeEach(() => {
    raised = [];
  });

  test('D-487: the release makes the TTL of 45 days on the entries, and the indexes of the chain', async () => {
    const indexesOf = async (name: string) =>
      Object.fromEntries(
        ((await db.collection(name).listIndexes().toArray()) as Document[]).map((index) => [
          index['name'] as string,
          index,
        ]),
      );
    const onEntries = await indexesOf(AUDIT_ENTRIES);
    expect(Object.keys(onEntries).sort()).toEqual([
      '_id_',
      'recordedAt_1__id_1',
      'recordedAt_ttl',
      'requestId_1',
    ]);
    expect(onEntries['recordedAt_ttl']).toMatchObject({
      key: { recordedAt: -1 },
      expireAfterSeconds: HELD_TTL_SECONDS,
    });
    expect(releasedTtls[`${AUDIT_ENTRIES}.recordedAt_ttl`]).toBe(ENTRY_TTL_DAYS * 24 * 60 * 60);
    expect(ENTRY_TTL_DAYS).toBe(45);
    expect(ENTRY_TTL_DAYS - CHUNK_AGE_DAYS).toBe(15);
    expect((await indexesOf(AUDIT_DAYS))['day_unique']).toMatchObject({ unique: true });
    expect((await indexesOf(AUDIT_CHUNKS))['day_1_part_1']).toMatchObject({
      key: { day: 1, part: 1 },
      unique: true,
    });
    expect((await indexesOf(SECURITY_EVENTS))['recordedAt_1__id_1']).toBeDefined();

    // A part with no data, and a part that is neither a number nor `done`, are turned away.
    const chunks = db.collection(AUDIT_CHUNKS);
    const base = { day: '2026-01-01', count: 1, chunkedAt: new Date() };
    await expect(chunks.insertOne({ ...base, part: 0 })).rejects.toMatchObject({ code: 121 });
    await expect(chunks.insertOne({ ...base, part: 'x', parts: 1 })).rejects.toMatchObject({
      code: 121,
    });
  });

  test('the first close begins with the oldest entry, closes every day, and anchors each', async () => {
    // 00:00 and 23:59:59.999 IST of 1 Nov, and one on 3 Nov.
    await put('2026-10-31T18:30:00.000Z', 'req-a');
    await put('2026-11-01T18:29:59.999Z', 'req-b');
    await put('2026-11-03T06:00:00.000Z', 'req-c');

    const closed = await chain().close('2026-11-04');

    expect(closed.map(({ day, count }) => [day, count])).toEqual([
      ['2026-11-01', 2],
      ['2026-11-02', 0],
      ['2026-11-03', 1],
      ['2026-11-04', 0],
    ]);
    const stored = await daysOf();
    expect(stored).toEqual(closed);
    const first = (
      await entries()
        .find({ requestId: { $in: ['req-a', 'req-b'] } })
        .sort({ recordedAt: 1 })
        .toArray()
    ).map((entry) => entry.contentHash);
    expect(stored[0]).toMatchObject({
      previousHash: GENESIS_HASH,
      hash: dayHashOf(GENESIS_HASH, '2026-11-01', first),
      closedAt: clock.now(),
    });
    for (let n = 1; n < stored.length; n += 1) {
      expect(stored[n]?.previousHash).toBe(stored[n - 1]?.hash);
    }
    expect([...anchors.values()]).toEqual(
      stored.map(({ day, hash, count }) => ({ day, hash, count })),
    );
    expect(kinds()).toEqual(stored.map(({ day }) => `audit.day.summary ${day}`));
    expect(raised[0]?.details).toEqual({ day: '2026-11-01', count: 2, hash: stored[0]?.hash });
  });

  test("a close run again closes nothing, and puts the day's anchor again", async () => {
    anchors.delete('2026-11-04');
    expect(await chain().close('2026-11-04')).toEqual([]);
    expect(anchors.has('2026-11-04')).toBe(true);
    expect(kinds()).toEqual(['audit.day.summary 2026-11-04']);

    const next = await chain().close('2026-11-05');
    expect(next.map((record) => record.day)).toEqual(['2026-11-05']);
  });

  test('a whole chain checks clean', async () => {
    expect(await chain().verify('2026-11-05')).toEqual([]);
    expect(raised).toEqual([]);
  });

  test('a changed entry, a changed or lost anchor, and an anchor of no day are each found', async () => {
    await entries().updateOne({ requestId: 'req-c' }, { $set: { ip: '198.51.100.1' } });
    const kept = anchors.get('2026-11-01') as DayAnchor;
    anchors.set('2026-11-01', { ...kept, count: 3 });
    anchors.delete('2026-11-02');
    anchors.set('2026-10-20', { day: '2026-10-20', hash: GENESIS_HASH, count: 0 });
    try {
      const problems = await chain().verify('2026-11-05');
      expect(problems).toEqual([
        { day: '2026-11-03', what: 'entry' },
        { day: '2026-11-01', what: 'anchor' },
        { day: '2026-11-02', what: 'anchorMissing' },
        { day: '2026-10-20', what: 'dayMissing' },
      ]);
      expect(raised).toEqual([
        {
          kind: 'audit.chain.broken',
          key: '2026-11-03',
          details: { day: '2026-11-03', what: 'entry', problems: 4 },
        },
      ]);
    } finally {
      await entries().updateOne({ requestId: 'req-c' }, { $set: { ip: '203.0.113.9' } });
      anchors.set('2026-11-01', kept);
      anchors.delete('2026-10-20');
      await chain().close('2026-11-05');
      const { day, hash, count } = (await daysOf())[1] as AuditDay;
      anchors.set(day, { day, hash, count });
    }
  });

  test('ST-4: days past the chunk age go into chunks that give their hash again', async () => {
    const done = await chain().chunk('2026-12-04');

    expect(done).toEqual(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']);
    const markers = await db
      .collection(AUDIT_CHUNKS)
      .find({ part: 'done' }, { projection: { _id: 0, day: 1, parts: 1, count: 1 } })
      .sort({ day: 1 })
      .toArray();
    expect(markers).toEqual([
      { day: '2026-11-01', parts: 1, count: 2 },
      { day: '2026-11-02', parts: 0, count: 0 },
      { day: '2026-11-03', parts: 1, count: 1 },
      { day: '2026-11-04', parts: 0, count: 0 },
    ]);
    const back = [];
    for await (const line of chain().chunkEntries('2026-11-01', 1)) back.push(line);
    expect(back.map((line) => [line.entry.requestId, line.valid])).toEqual([
      ['req-a', true],
      ['req-b', true],
    ]);
    expect(await chain().chunk('2026-12-04')).toEqual([]);
    expect(raised).toEqual([]);
    expect(await chain().verify('2026-11-05')).toEqual([]);
  });

  test("a chunk's part that changed is found by the check", async () => {
    const chunks = db.collection(AUDIT_CHUNKS);
    const which = { day: '2026-11-03', part: 0 };
    const part = (await chunks.findOne(which)) as Document;
    const data = part['data'] as Binary;
    const changed = Buffer.from(data.buffer);
    changed[changed.length - 1] = (changed.at(-1) ?? 0) ^ 0xff;
    await chunks.updateOne(which, { $set: { data: new Binary(changed) } });
    try {
      expect(await chain().verify('2026-11-05')).toEqual([{ day: '2026-11-03', what: 'chunk' }]);
    } finally {
      await chunks.updateOne(which, { $set: { data } });
    }
  });

  test('a day whose entries are gone before its chunk is broken, and behind after 37 days', async () => {
    await put('2026-11-06T06:00:00.000Z', 'req-gone');
    await chain().close('2026-11-06');
    await entries().deleteMany({ requestId: 'req-gone' });
    raised = [];
    // No day was behind so far.
    expect(putRight).toEqual([]);

    expect(await chain().chunk('2026-12-14')).toEqual(['2026-11-05']);
    expect(kinds()).toEqual(['audit.chain.broken 2026-11-06', 'audit.chunk.behind 2026-11-06']);
    expect(raised[1]?.details).toEqual({ day: '2026-11-06', ageDays: CHUNK_BEHIND_DAYS + 1 });
    // 5 November was as late, and is in chunks now: only its alert is put right.
    expect(putRight).toEqual(['2026-11-05']);
  });

  test('a day of more entries than a part is split into parts, read back in order', async () => {
    const day = '2026-11-20';
    const start = dayStart(day).getTime();
    await entries().insertMany(
      Array.from({ length: PART_ENTRIES + 1 }, (_, n) =>
        withHash(
          entryOfDenied(deniedCall({ requestId: `req-${String(n)}` }), new Date(start + n * 10)),
        ),
      ),
    );
    await chain().close(day);

    expect(await chain().chunk('2026-12-20')).toContain(day);
    const marker = await db.collection(AUDIT_CHUNKS).findOne({ day, part: 'done' });
    expect(marker).toMatchObject({ parts: 2, count: PART_ENTRIES + 1 });
    const ids: string[] = [];
    for await (const line of chain().chunkEntries(day, 2)) ids.push(line.entry.requestId ?? '');
    expect(ids).toHaveLength(PART_ENTRIES + 1);
    expect(ids.at(0)).toBe('req-0');
    expect(ids.at(-1)).toBe(`req-${String(PART_ENTRIES)}`);
  });
});

describe.skipIf(!runs)('the chain on a database of its own', () => {
  let admin: MongoClient;
  const made: Db[] = [];

  /** A new database at the schema, its chain, its anchors and the alerts it raised. */
  async function fresh() {
    const db = admin.db(`bq_test_audit_chain_${randomUUID().slice(0, 8)}`);
    made.push(db);
    await releaseAuditSchema(
      { where: 'development', uri: MONGO_URI, dbName: db.databaseName },
      { clock, owner: 'test' },
    );
    await holdTtls(db);
    const anchors = new Map<string, DayAnchor>();
    const raised: Raised[] = [];
    const notify = { away: false };
    const chain = createChain({
      db,
      clock,
      anchors: {
        put: (anchor) => {
          anchors.set(anchor.day, anchor);
          return Promise.resolve();
        },
        range: () => Promise.resolve([...anchors.values()]),
      },
      alert: (kind, key, details) => {
        if (notify.away) return Promise.reject(new Error('notify is away'));
        if (kind !== 'audit.day.summary') raised.push({ kind, key, details });
        return Promise.resolve();
      },
      logger: memoryLogger(),
    });
    const entries = db.collection<StoredEntry>(AUDIT_ENTRIES);
    const denied = (recordedAt: string) =>
      entries.insertOne(withHash(entryOfDenied(deniedCall(), new Date(recordedAt))));
    return { chain, anchors, raised, notify, entries, denied };
  }

  beforeAll(() => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-audit-days', maxPoolSize: 3 });
  });

  afterAll(async () => {
    for (const db of made) await db.dropDatabase();
    await admin.close();
  });

  afterEach(() => {
    clock.set(new Date('2026-11-05T19:00:00.000Z'));
  });

  test('days that were never closed are missing from the first of them, each night until they are closed', async () => {
    const { chain, raised, denied } = await fresh();
    await denied('2026-11-01T06:00:00.000Z');
    await chain.close('2026-11-01');
    for (const day of ['02', '03', '04']) await denied(`2026-11-${day}T06:00:00.000Z`);

    const missing = [{ day: '2026-11-02', what: 'missing' }];
    expect(await chain.verify('2026-11-02')).toEqual(missing);
    expect(await chain.verify('2026-11-04')).toEqual(missing);
    const alert = {
      kind: 'audit.chain.broken',
      key: '2026-11-02',
      details: { day: '2026-11-02', what: 'missing', problems: 1 },
    };
    expect(raised).toEqual([alert, alert]);

    // The day of the last closed one itself, and a chain that caught up, are whole.
    expect(await chain.verify('2026-11-01')).toEqual([]);
    await chain.close('2026-11-04');
    expect(await chain.verify('2026-11-04')).toEqual([]);
  });

  test('entries with no closed day at all are missing days, from the oldest; a new audit has none yet', async () => {
    const { chain, raised, denied } = await fresh();
    expect(await chain.verify('2026-11-04')).toEqual([]);
    // Its first entries are of today: yesterday had none.
    await denied('2026-11-05T06:00:00.000Z');
    expect(await chain.verify('2026-11-04')).toEqual([]);
    expect(raised).toEqual([]);

    expect(await chain.verify('2026-11-05')).toEqual([{ day: '2026-11-05', what: 'missing' }]);
    await denied('2026-11-03T06:00:00.000Z');
    expect(await chain.verify('2026-11-05')).toEqual([{ day: '2026-11-03', what: 'missing' }]);
  });

  test('an alert that is not taken fails the job, after every anchor and every chunk', async () => {
    const { chain, anchors, raised, notify, entries, denied } = await fresh();
    for (const day of ['01', '02', '03']) await denied(`2026-11-${day}T06:00:00.000Z`);
    await entries.updateOne({}, { $set: { ip: '198.51.100.1' } }, { sort: { recordedAt: 1 } });
    notify.away = true;
    await expect(chain.close('2026-11-03')).rejects.toThrow('notify is away');
    expect([...anchors.keys()]).toEqual(['2026-11-01', '2026-11-02', '2026-11-03']);
    await expect(chain.verify('2026-11-03')).rejects.toThrow('notify is away');

    // The first day's chunk does not give its hash again; the days after it have theirs.
    await expect(chain.chunk('2026-12-03')).rejects.toThrow('notify is away');
    expect([...(await chain.chunkedDays()).keys()].sort()).toEqual(['2026-11-02', '2026-11-03']);

    notify.away = false;
    expect(await chain.close('2026-11-03')).toEqual([]);
    expect(await chain.chunk('2026-12-03')).toEqual([]);
    expect(raised).toEqual([
      {
        kind: 'audit.chain.broken',
        key: '2026-11-01',
        details: { day: '2026-11-01', what: 'chunk' },
      },
    ]);
  });

  // Half of an emoji's surrogate pair, as a client that cuts a text at a length sends it.
  const HALF = '\ud83c';
  const at = new Date('2026-11-05T06:00:00.000Z');
  const reasoned = (reason: string) =>
    entryOfEvent(catalogAudit.event.schema.parse(recordedEvent({ data: { reason } })), at);
  const retried = (ref: string) =>
    entryOfAction(
      actionRecord({
        target: { type: 'failedTimer', id: ref },
        changes: [{ field: 'ref', shown: true, before: ref, after: ref }],
      }),
      at,
    );
  /** An entry as the code before this one wrote it: hashed as it came, whatever the database keeps. */
  const asBefore = (entry: AuditEntry): StoredEntry => ({
    ...entry,
    contentHash: contentHashOf(entry),
  });

  test('a text with half of a surrogate pair is hashed as it is kept: its day checks clean and goes into a chunk', async () => {
    const { chain, raised, entries } = await fresh();
    await entries.insertMany([
      withHash(reasoned(`Wrong price ${HALF}`)),
      withHash(retried(`2026-11-04${HALF}`)),
    ]);
    for (const { _id, contentHash, ...content } of await entries.find().toArray()) {
      expect([_id, contentHash]).toEqual([_id, contentHashOf(content)]);
    }
    await chain.close('2026-11-05');

    expect(await chain.verify('2026-11-05')).toEqual([]);
    clock.set(new Date('2026-12-06T19:20:00.000Z'));
    expect(await chain.chunk('2026-12-06')).toEqual(['2026-11-05']);
    expect(raised).toEqual([]);
  });

  test('a day that already holds an entry hashed with its half checks clean and goes into a chunk, and nothing is rewritten', async () => {
    const { chain, raised, entries } = await fresh();
    await entries.insertMany([
      asBefore(retried(`2026-11-04${HALF}`)),
      asBefore(reasoned(`\udf89 Wrong price`)),
      withHash(reasoned('Wrong price')),
    ]);
    const before = await entries.find().toArray();
    await chain.close('2026-11-05');

    expect(await chain.verify('2026-11-05')).toEqual([]);
    clock.set(new Date('2026-12-06T19:20:00.000Z'));
    expect(await chain.chunk('2026-12-06')).toEqual(['2026-11-05']);
    expect(raised).toEqual([]);
    const lines = [];
    for await (const line of chain.chunkEntries('2026-11-05', 1)) lines.push(line.valid);
    expect(lines).toEqual([true, true, true]);
    expect(await entries.find().toArray()).toEqual(before);
  });

  test.each([
    ['another ref with the same mark', { 'changes.0.before': '2026-11-03\ufffd' }],
    ['the mark moved', { 'changes.0.before': '2026-11-0\ufffd4' }],
    ['the mark taken away', { 'changes.0.before': '2026-11-04' }],
    ['a second mark', { 'changes.0.before': '2026-11-04\ufffd\ufffd' }],
    ['a mark in a field that had none', { reason: '\ufffd' }],
    ['another account', { 'actor.accountId': 'acc-9' }],
    ['another time', { occurredAt: new Date('2026-11-05T05:00:00.000Z') }],
    ['a field more', { note: 'x' }],
  ])(
    'such an entry that is changed after its day closed is still found: %s',
    async (_name, change) => {
      const { chain, raised, entries } = await fresh();
      await entries.insertOne(asBefore(retried(`2026-11-04${HALF}`)));
      await chain.close('2026-11-05');
      expect(await chain.verify('2026-11-05')).toEqual([]);

      await entries.updateOne({}, { $set: change });

      expect(await chain.verify('2026-11-05')).toEqual([{ day: '2026-11-05', what: 'entry' }]);
      expect(raised).toHaveLength(1);
      clock.set(new Date('2026-12-06T19:20:00.000Z'));
      expect(await chain.chunk('2026-12-06')).toEqual([]);
    },
  );

  test('such an entry whose hash is changed with its content is found by the hash of its day', async () => {
    const { chain, entries } = await fresh();
    await entries.insertOne(asBefore(retried(`2026-11-04${HALF}`)));
    await chain.close('2026-11-05');
    const changed = asBefore(retried(`2026-11-03${HALF}`));

    await entries.updateOne({}, { $set: changed });

    expect(await chain.verify('2026-11-05')).toEqual([{ day: '2026-11-05', what: 'entries' }]);
  });
});
