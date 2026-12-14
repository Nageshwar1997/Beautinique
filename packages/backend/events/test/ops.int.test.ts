import {
  defineCollections,
  leasesCollection,
  queryPlanProblems,
  releaseSchema,
} from '@beautinique/backend-mongo';
import { OPS_ITEMS_MAX, serviceOpsSchema } from '@beautinique/shared-contracts';
import { ObjectId, type Db, type MongoClient } from 'mongodb';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { eventsCollections } from '../src/collections.ts';
import { DEAD_LETTERS_COLLECTION, type DeadLetterRecord } from '../src/inbox.ts';
import { opsImplementation, readServiceOps } from '../src/ops.ts';
import { OUTBOX_COLLECTION, type OutboxRecord } from '../src/outbox.ts';
import type { Ticker } from '../src/ticker.ts';
import {
  dailyJob,
  onTimer,
  TIMERS_COLLECTION,
  type TimerRecord,
  type TimerStatus,
} from '../src/timers.ts';
import { clockAt } from './utils/fixtures.ts';
import { setUpOnce } from './utils/hooks.ts';
import { connectTest, holdTtls, integrationRuns, MONGO_PORT, testDatabase } from './utils/mongo.ts';

const runs = await integrationRuns('ops.int.test.ts', [MONGO_PORT]);

const CLOSE = 'commerce.day.close';
const STATS = 'commerce.stats.daily';
const NEW = 'commerce.report.daily';
const call = { actor: undefined, requestId: 'r-ops' };
const daily = (kind: string) => dailyJob({ kind, at: { hour: 2, minute: 0 }, run: async () => {} });

describe.skipIf(!runs)("a service's part of the ops page on the real MongoDB (D-508)", () => {
  let client: MongoClient;
  let db: Db;
  const clock = clockAt(new Date('2026-12-14T03:30:00.000Z'));
  const now = clock.now();
  const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

  setUpOnce(async () => {
    ({ client } = await connectTest('ops'));
    db = testDatabase(client, 'ops');
    await releaseSchema(
      db,
      defineCollections('commerce', [...eventsCollections, leasesCollection]),
      { clock, owner: 'test' },
    );
    await holdTtls(db);
  });

  beforeEach(async () => {
    for (const name of [TIMERS_COLLECTION, DEAD_LETTERS_COLLECTION, OUTBOX_COLLECTION]) {
      await db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  const timer = (kind: string, ref: string, status: TimerStatus, attempts = 0): TimerRecord => ({
    _id: new ObjectId(),
    kind,
    ref,
    dueAt: minutesAgo(60),
    runAt: minutesAgo(60),
    status,
    attempts,
    claimedBy: null,
    claimUntil: null,
    doneAt: status === 'done' ? minutesAgo(30) : null,
    lastError: status === 'failed' ? 'TypeError: x' : null,
  });
  const letter = (
    failedAt: Date,
    resolvedAt: Date | null,
    code?: string | number,
  ): DeadLetterRecord => {
    const eventId = new ObjectId().toHexString();
    return {
      _id: `${eventId}:audit`,
      eventId,
      subscriber: 'audit',
      type: 'commerce.audit.recorded',
      producer: 'commerce',
      payload: '{"secret":"never shown"}',
      error: {
        type: 'TypeError',
        message: 'the value 9876543210 is wrong',
        ...(code === undefined ? {} : { code }),
      },
      attempts: 8,
      failedAt,
      resolvedAt,
    };
  };

  it("gives each daily job's last whole day, its sweep, and the stuck work without its data", async () => {
    await db.collection<TimerRecord>(TIMERS_COLLECTION).insertMany([
      timer(CLOSE, '2026-12-12', 'done'),
      timer(CLOSE, '2026-12-13', 'pending'),
      // A chain that stopped at its oldest failed day.
      timer(STATS, '2026-12-11', 'failed', 8),
      timer(STATS, '2026-12-12', 'failed', 8),
    ]);
    await db
      .collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION)
      .insertMany([
        letter(minutesAgo(50), null, 11000),
        letter(minutesAgo(10), null),
        letter(minutesAgo(5), minutesAgo(1)),
      ]);
    const sweptAt = minutesAgo(1);
    const ticker = { lastSweepAt: () => sweptAt } as Ticker;

    // The handlers that start a chain are the daily jobs; a one-off kind is not one.
    const ops = await readServiceOps({
      db,
      timers: [
        daily(CLOSE),
        onTimer('commerce.reservation.expire', async () => {}),
        daily(STATS),
        daily(NEW),
      ],
      ticker: () => ticker,
    });

    expect(serviceOpsSchema.parse(ops)).toEqual(ops);
    expect(ops.lastSweepAt).toBe(sweptAt.toISOString());
    expect(ops.dailyJobs).toEqual([
      { kind: CLOSE, lastDoneDay: '2026-12-12', state: 'running' },
      { kind: STATS, lastDoneDay: '2026-12-10', state: 'failed' },
      { kind: NEW, lastDoneDay: null, state: 'not_started' },
    ]);
    // Open ones only, the newest first; the error's type and code, never its message or payload.
    expect(ops.deadLetters.open).toBe(2);
    expect(ops.deadLetters.items.map((item) => item.failedAt)).toEqual([
      minutesAgo(10).toISOString(),
      minutesAgo(50).toISOString(),
    ]);
    expect(ops.deadLetters.items[0]?.error).toEqual({ type: 'TypeError', code: null });
    expect(ops.deadLetters.items[1]?.error).toEqual({ type: 'TypeError', code: '11000' });
    expect(JSON.stringify(ops)).not.toMatch(/9876543210|never shown/);
    expect(ops.failedTimers).toEqual([
      { kind: STATS, ref: '2026-12-11', attempts: 8, dueAt: minutesAgo(60).toISOString() },
      { kind: STATS, ref: '2026-12-12', attempts: 8, dueAt: minutesAgo(60).toISOString() },
    ]);

    // Without a ticker yet, no sweep.
    expect(
      (await readServiceOps({ db, timers: [], ticker: () => undefined })).lastSweepAt,
    ).toBeNull();
  });

  it(`shows at most ${String(OPS_ITEMS_MAX)} of each, and counts every open dead letter`, async () => {
    await db
      .collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION)
      .insertMany(
        Array.from({ length: OPS_ITEMS_MAX + 5 }, (_, index) => letter(minutesAgo(index), null)),
      );
    await db
      .collection<TimerRecord>(TIMERS_COLLECTION)
      .insertMany(
        Array.from({ length: OPS_ITEMS_MAX + 5 }, (_, index) =>
          timer(STATS, `2026-11-${String(index + 1).padStart(2, '0')}`, 'failed', 8),
        ),
      );

    const ops = await readServiceOps({ db, timers: [], ticker: () => undefined });

    expect(ops.deadLetters.open).toBe(OPS_ITEMS_MAX + 5);
    expect(ops.deadLetters.items).toHaveLength(OPS_ITEMS_MAX);
    expect(ops.failedTimers).toHaveLength(OPS_ITEMS_MAX);
  });

  it('RT-24: reads every list by an index, none sorted in memory (CR-40)', async () => {
    const shapes = [
      { name: 'daily job pending', filter: { kind: CLOSE, status: 'pending' }, limit: 1 },
      {
        name: 'daily job failed',
        filter: { kind: STATS, status: 'failed' },
        sort: { kind: 1, ref: 1 },
        limit: 1,
      },
      { name: 'failed timers', filter: { status: 'failed' }, sort: { kind: 1, ref: 1 }, limit: 20 },
    ];
    for (const shape of shapes) {
      expect(await queryPlanProblems(db.collection(TIMERS_COLLECTION), shape)).toEqual([]);
    }
    expect(
      await queryPlanProblems(db.collection(DEAD_LETTERS_COLLECTION), {
        name: 'open dead letters',
        filter: { resolvedAt: null },
        sort: { resolvedAt: 1, failedAt: -1 },
        limit: 20,
      }),
    ).toEqual([]);
  });

  it('tries a failed timer and a dead delivery again, and says when there was nothing to try', async () => {
    const ops = opsImplementation({
      service: 'commerce',
      db,
      clock,
      timers: [daily(STATS)],
      ticker: () => undefined,
      outbox: true,
    });
    await db
      .collection<TimerRecord>(TIMERS_COLLECTION)
      .insertOne(timer(STATS, '2026-12-12', 'failed', 8));

    expect(await ops.opsRetryTimer({ kind: STATS, ref: '2026-12-12' }, call)).toBe(true);
    expect(
      await db.collection<TimerRecord>(TIMERS_COLLECTION).findOne({ kind: STATS }),
    ).toMatchObject({
      status: 'pending',
      attempts: 0,
      runAt: now,
    });
    // Pending now: nothing failed to try.
    expect(await ops.opsRetryTimer({ kind: STATS, ref: '2026-12-12' }, call)).toBe(false);
    expect((await ops.opsState({}, call)).dailyJobs).toEqual([
      { kind: STATS, lastDoneDay: '2026-12-11', state: 'running' },
    ]);

    const eventId = new ObjectId();
    await db.collection<OutboxRecord>(OUTBOX_COLLECTION).insertOne({
      _id: eventId,
      type: 'commerce.audit.recorded',
      producer: 'commerce',
      aggregateKey: 'order:1',
      aggregateVersion: 1,
      occurredAt: minutesAgo(400),
      payload: '{}',
      deliveries: [
        {
          subscriber: 'audit',
          status: 'dead',
          attempts: 8,
          nextAttemptAt: null,
          deliveredAt: null,
          lastError: 'TypeError',
        },
      ],
      pendingCount: 0,
      nextAttemptAt: null,
      doneAt: null,
    });
    const delivery = { eventId: eventId.toHexString(), subscriber: 'audit' };
    expect(await ops.opsRetryDelivery({ ...delivery, subscriber: 'notify' }, call)).toBe(false);
    expect(await ops.opsRetryDelivery(delivery, call)).toBe(true);
    expect(await ops.opsRetryDelivery(delivery, call)).toBe(false);
  });
});
