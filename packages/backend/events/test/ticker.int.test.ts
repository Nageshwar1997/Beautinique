import {
  acquireLease,
  defineCollection,
  defineCollections,
  leasesCollection,
  queryPlanProblems,
  releaseSchema,
  withTransaction,
} from '@beautinique/backend-mongo';
import { serviceUnavailable } from '@beautinique/backend-server-kit';
import { Collection, ObjectId, type Db, type Document, type MongoClient } from 'mongodb';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { eventsCollections } from '../src/collections.ts';
import { MAX_ATTEMPTS, retryDelay, UNAVAILABLE_RETRY_MS } from '../src/retry.ts';
import {
  createTicker,
  TICK_BUDGET_MS,
  TICK_READS,
  TICKER_LEASE,
  TICKER_LEASE_MS,
  TIMER_BATCH_SIZE,
} from '../src/ticker.ts';
import {
  cancelTimer,
  dailyDueAt,
  dailyJob,
  onTimer,
  retryFailedTimer,
  scheduleTimer,
  TIMERS_COLLECTION,
  type TimerHandler,
  type TimerRecord,
} from '../src/timers.ts';
import { clockAt, recordingAlert, recordingLogger } from './utils/fixtures.ts';
import { setUpOnce } from './utils/hooks.ts';
import {
  connectTest,
  connectWatched,
  endOpenTransactions,
  holdTtls,
  integrationRuns,
  MONGO_PORT,
  testDatabase,
} from './utils/mongo.ts';
import { createWaits } from './utils/wait.ts';

// Every wait of this file: at most WAIT_MS, and none once one has run out.
const { waitUntil } = createWaits();

const runs = await integrationRuns('ticker.int.test.ts', [MONGO_PORT]);

const work = defineCollection({
  name: 'work',
  retention: 'tech',
  indexes: [],
  expiry: { never: 'A test collection.' },
  accountDelete: { none: 'A test collection.' },
});

const HOUR = 60 * 60_000;
const EXPIRE = 'commerce.reservation.expire';

describe.skipIf(!runs)(
  'timers and the ticker on the real MongoDB (docs/ARCHITECTURE.md §4)',
  () => {
    let client: MongoClient;
    let db: Db;
    const clock = clockAt();
    const logger = recordingLogger();
    const alert = recordingAlert();
    let failing: Error | undefined;

    const days: string[] = [];
    let expire: TimerHandler;
    let daily: TimerHandler;
    // Made for each test, not while the file is collected: a change that makes them throw then
    // fails the test (docs/LESSONS.md §6).
    beforeEach(() => {
      // Each run of a timer counts one in `work`, in the timer's transaction.
      expire = onTimer(EXPIRE, async (timer, { db: own, session }) => {
        if (failing !== undefined) throw failing;
        await own
          .collection<{ _id: string; runs: number }>('work')
          .updateOne({ _id: timer.ref }, { $inc: { runs: 1 } }, { upsert: true, session });
      });
      daily = dailyJob({
        kind: 'commerce.stats.daily',
        at: { hour: 2, minute: 0 },
        run: (day) => {
          if (failing !== undefined) return Promise.reject(failing);
          days.push(day);
          return Promise.resolve();
        },
      });
    });
    const ticker = (owner = 'instance-a', handlers: readonly TimerHandler[] = [expire]) =>
      createTicker({ client, db, clock, owner, service: 'commerce', handlers, logger, alert });
    const runsOf = async (ref: string) =>
      (await db.collection<{ _id: string; runs: number }>('work').findOne({ _id: ref }))?.runs ?? 0;
    const timerOf = (kind: string, ref: string) =>
      db.collection<TimerRecord>(TIMERS_COLLECTION).findOne({ kind, ref });

    setUpOnce(async () => {
      ({ client } = await connectTest('ticker'));
      db = testDatabase(client, 'ticker');
      await releaseSchema(
        db,
        defineCollections('commerce', [...eventsCollections, leasesCollection, work]),
        {
          clock,
          owner: 'test',
        },
      );
      // The fake clock's records pass their TTL by the wall clock: only this file takes them.
      await holdTtls(db);
    });

    beforeEach(async () => {
      await db.collection(TIMERS_COLLECTION).deleteMany({});
      await db.collection('leases').deleteMany({});
      await db.collection('work').deleteMany({});
      days.length = 0;
      clock.advance(TICKER_LEASE_MS * 2);
    });

    afterEach(() => {
      failing = undefined;
    });

    afterAll(async () => {
      await endOpenTransactions(client);
      await db.dropDatabase();
      await client.close();
    });

    it('CR-19: a timer is set in the transaction of its change; set again it moves; cancelled it goes', async () => {
      const dueAt = new Date(clock.now().getTime() + HOUR);
      await withTransaction(
        client,
        (session) => scheduleTimer(db, { kind: EXPIRE, ref: 'r1', dueAt }, { session }),
        { clock },
      );
      await expect(
        withTransaction(
          client,
          async (session) => {
            await scheduleTimer(db, { kind: EXPIRE, ref: 'r2', dueAt }, { session });
            throw new TypeError('rolled back');
          },
          { clock },
        ),
      ).rejects.toThrow('rolled back');
      expect(await timerOf(EXPIRE, 'r2')).toBeNull();
      expect(await timerOf(EXPIRE, 'r1')).toMatchObject({
        status: 'pending',
        dueAt,
        runAt: dueAt,
        attempts: 0,
      });

      const later = new Date(dueAt.getTime() + HOUR);
      await scheduleTimer(db, { kind: EXPIRE, ref: 'r1', dueAt: later });
      expect(
        await db.collection(TIMERS_COLLECTION).countDocuments({ kind: EXPIRE, ref: 'r1' }),
      ).toBe(1);
      expect(await timerOf(EXPIRE, 'r1')).toMatchObject({ dueAt: later, runAt: later });

      // Set by two at once: still one.
      await Promise.all(
        [1, 2, 3, 4, 5].map(() => scheduleTimer(db, { kind: EXPIRE, ref: 'r3', dueAt })),
      );
      expect(
        await db.collection(TIMERS_COLLECTION).countDocuments({ kind: EXPIRE, ref: 'r3' }),
      ).toBe(1);

      expect(await cancelTimer(db, { kind: EXPIRE, ref: 'r1' })).toBe(true);
      expect(await cancelTimer(db, { kind: EXPIRE, ref: 'r1' })).toBe(false);
    });

    it('AC-PLATFORM-6: two instances tick at once (a deploy): every due timer runs once', async () => {
      const refs = Array.from({ length: 60 }, (_, index) => `res-${String(index)}`);
      for (const ref of refs) await scheduleTimer(db, { kind: EXPIRE, ref, dueAt: clock.now() });
      const a = ticker('instance-a');
      const b = ticker('instance-b');

      // Both believe they hold the lease (one ran out while a tick went on).
      const results = await Promise.all([
        a.tick(),
        (async () => {
          await db.collection('leases').deleteMany({});
          return b.tick();
        })(),
      ]);

      for (const ref of refs) expect(await runsOf(ref)).toBe(1);
      expect(results.reduce((sum, result) => sum + result.done, 0)).toBe(refs.length);
      expect(await db.collection(TIMERS_COLLECTION).countDocuments({ status: 'done' })).toBe(
        refs.length,
      );
    });

    it('AC-PLATFORM-6: only the lease holder ticks; after its lease another takes over', async () => {
      await scheduleTimer(db, { kind: EXPIRE, ref: 'one', dueAt: clock.now() });
      expect(
        await acquireLease(db, {
          name: TICKER_LEASE,
          owner: 'instance-a',
          now: clock.now(),
          ttlMs: TICKER_LEASE_MS,
        }),
      ).toBe(true);

      expect(await ticker('instance-b').tick()).toMatchObject({ held: false, done: 0 });
      clock.advance(TICKER_LEASE_MS);
      expect(await ticker('instance-b').tick()).toMatchObject({ held: true, done: 1 });
    });

    it('AC-PLATFORM-6: the process was down 11 hours: at boot every due timer is caught, the soonest first, and none that is not due', async () => {
      const start = clock.now().getTime();
      const order: string[] = [];
      const recording = onTimer(EXPIRE, (timer) => {
        order.push(timer.ref);
        return Promise.resolve();
      });
      // One every 10 minutes over the 11 hours: more than one batch.
      const due = Array.from({ length: 66 }, (_, index) => ({
        ref: `due-${String(index).padStart(3, '0')}`,
        at: start + index * 10 * 60_000,
      }));
      for (const { ref, at } of [...due].reverse())
        await scheduleTimer(db, { kind: EXPIRE, ref, dueAt: new Date(at) });
      await scheduleTimer(db, {
        kind: EXPIRE,
        ref: 'tomorrow',
        dueAt: new Date(start + 24 * HOUR),
      });
      expect(due.length).toBeGreaterThan(TIMER_BATCH_SIZE);

      clock.advance(11 * HOUR);
      const result = await ticker('instance-a', [recording]).tick();

      expect(result.done).toBe(due.length);
      expect(order).toEqual(due.map(({ ref }) => ref));
      expect((await timerOf(EXPIRE, 'tomorrow'))?.status).toBe('pending');
    });

    it('AC-PLATFORM-6: a daily job begins with the last whole day, and after days asleep builds every missed day in order', async () => {
      // 27 Nov 2026, 10:00 IST.
      clock.set(new Date('2026-11-27T04:30:00.000Z'));
      const one = ticker('instance-a', [daily]);
      // The ops page's last sweep (D-508): none before a pass, then the end of the last whole one.
      expect(one.lastSweepAt()).toBeNull();

      expect((await one.tick()).done).toBe(1);
      expect(days).toEqual(['2026-11-26']);
      expect(one.lastSweepAt()).toEqual(clock.now());
      expect(await timerOf('commerce.stats.daily', '2026-11-27')).toMatchObject({
        status: 'pending',
        dueAt: dailyDueAt({ at: { hour: 2, minute: 0 } }, '2026-11-27'),
      });

      // Asleep until 1 Dec, 10:00 IST: 27, 28, 29 and 30 Nov are whole, each built once, in order.
      clock.set(new Date('2026-12-01T04:30:00.000Z'));
      expect((await one.tick()).done).toBe(4);
      expect(days).toEqual(['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']);

      // A new instance does not start the chain again: it is pending for 1 Dec.
      await db.collection('leases').deleteMany({});
      const other = ticker('instance-b', [daily]);
      expect((await other.tick()).done).toBe(0);
      // A tick that does not hold the lease is no pass of its own.
      const third = ticker('instance-c', [daily]);
      expect((await third.tick()).held).toBe(false);
      expect(third.lastSweepAt()).toBeNull();
      expect(
        await db
          .collection(TIMERS_COLLECTION)
          .countDocuments({ kind: 'commerce.stats.daily', status: 'pending' }),
      ).toBe(1);
    });

    it("AC-PLATFORM-6: a day's work that fails is tried again, and the later days wait for it (in order)", async () => {
      clock.set(new Date('2026-11-27T04:30:00.000Z'));
      const one = ticker('instance-a', [daily]);
      failing = new TypeError('The counts could not be read.');

      expect(await one.tick()).toMatchObject({ done: 0 });
      expect(await timerOf('commerce.stats.daily', '2026-11-26')).toMatchObject({
        status: 'pending',
        attempts: 1,
        claimedBy: null,
      });

      failing = undefined;
      clock.set(new Date('2026-11-29T04:30:00.000Z'));
      expect((await one.tick()).done).toBe(3);
      expect(days).toEqual(['2026-11-26', '2026-11-27', '2026-11-28']);
    });

    it('AC-PLATFORM-6: a failed daily job, tried again from the Master app, goes on and builds the days it missed in order', async () => {
      const DAILY = 'commerce.stats.daily';
      clock.set(new Date('2026-11-27T04:30:00.000Z'));
      const one = ticker('instance-a', [daily]);
      failing = new TypeError('The counts could not be read.');
      await one.tick();
      await db
        .collection<TimerRecord>(TIMERS_COLLECTION)
        .updateOne(
          { kind: DAILY, ref: '2026-11-26' },
          { $set: { attempts: MAX_ATTEMPTS - 1, runAt: clock.now() } },
        );
      expect(await one.tick()).toMatchObject({ failed: 1 });
      const dueAt = dailyDueAt({ at: { hour: 2, minute: 0 } }, '2026-11-26');

      // Failed, the chain stands still: no tick begins it again.
      clock.set(new Date('2026-11-29T04:30:00.000Z'));
      expect(await one.tick()).toMatchObject({ done: 0, failed: 0 });
      expect(await timerOf(DAILY, '2026-11-26')).toMatchObject({ status: 'failed' });

      expect(await retryFailedTimer(db, { kind: DAILY, ref: '2026-11-26', now: clock.now() })).toBe(
        true,
      );
      expect(await timerOf(DAILY, '2026-11-26')).toMatchObject({
        status: 'pending',
        dueAt,
        runAt: clock.now(),
        attempts: 0,
        claimedBy: null,
        claimUntil: null,
        lastError: null,
      });
      expect(await retryFailedTimer(db, { kind: DAILY, ref: '2026-11-26', now: clock.now() })).toBe(
        false,
      );

      failing = undefined;
      expect((await one.tick()).done).toBe(3);
      expect(days).toEqual(['2026-11-26', '2026-11-27', '2026-11-28']);
    });

    it('the alert of failed timers is put right when one tried again is done and none of its kind is left', async () => {
      const timersOf = db.collection<TimerRecord>(TIMERS_COLLECTION);
      const DAILY = 'commerce.stats.daily';
      const now = clock.now();
      const failedOne = (kind: string, ref: string): TimerRecord => ({
        _id: new ObjectId(),
        kind,
        ref,
        dueAt: now,
        runAt: now,
        status: 'failed',
        attempts: MAX_ATTEMPTS,
        claimedBy: null,
        claimUntil: null,
        doneAt: null,
        lastError: 'TypeError: first.',
      });
      await timersOf.insertMany([
        failedOne(EXPIRE, 'r1'),
        failedOne(EXPIRE, 'r2'),
        // Of another kind: another alert.
        failedOne(DAILY, '2026-11-20'),
      ]);
      // One that never failed for good says nothing of the ones that did.
      await scheduleTimer(db, { kind: EXPIRE, ref: 'r3', dueAt: now });
      const from = alert.raised.length;
      const one = ticker('instance-a', [expire, daily]);
      expect(await one.tick()).toMatchObject({ done: 1 });
      expect(await retryFailedTimer(db, { kind: EXPIRE, ref: 'r1', now })).toBe(true);
      expect(await one.tick()).toMatchObject({ done: 1 });
      expect(alert.raised).toHaveLength(from);

      // Tried again, it fails a try first: it is not over yet.
      expect(await retryFailedTimer(db, { kind: EXPIRE, ref: 'r2', now })).toBe(true);
      failing = new TypeError('Not yet.');
      expect(await one.tick()).toMatchObject({ done: 0 });
      expect(alert.raised).toHaveLength(from);
      failing = undefined;
      clock.advance(HOUR);
      expect(await one.tick()).toMatchObject({ done: 1 });
      expect(alert.raised.slice(from)).toEqual([
        {
          kind: 'events.timerFailed',
          severity: 2,
          over: true,
          service: 'commerce',
          message: `The timers ${EXPIRE} run again.`,
          details: { kind: EXPIRE },
        },
      ]);

      // With none failed, one that never did has nothing to put right.
      await scheduleTimer(db, { kind: EXPIRE, ref: 'r4', dueAt: clock.now() });
      expect(await one.tick()).toMatchObject({ done: 1 });
      expect(alert.raised).toHaveLength(from + 1);
    });

    it('AC-PLATFORM-6: of two failed timers of one kind and ref the oldest is tried again; with one pending beside, none', async () => {
      const timersOf = db.collection<TimerRecord>(TIMERS_COLLECTION);
      const failedOne = (lastError: string): TimerRecord => ({
        _id: new ObjectId(),
        kind: EXPIRE,
        ref: 'r8',
        dueAt: clock.now(),
        runAt: clock.now(),
        status: 'failed',
        attempts: MAX_ATTEMPTS,
        claimedBy: null,
        claimUntil: null,
        doneAt: null,
        lastError,
      });
      const older = failedOne('TypeError: first.');
      const newer = failedOne('TypeError: second.');
      // The newer goes in first: the order is of the ids, not of the writes.
      await timersOf.insertMany([newer, older]);
      const now = new Date(clock.now().getTime() + 1_000);

      expect(await retryFailedTimer(db, { kind: EXPIRE, ref: 'r8', now })).toBe(true);
      expect(await timersOf.findOne({ _id: older._id })).toMatchObject({
        status: 'pending',
        attempts: 0,
        runAt: now,
        lastError: null,
      });
      // The pending one does the work: the other failed one stays as it was.
      expect(await retryFailedTimer(db, { kind: EXPIRE, ref: 'r8', now })).toBe(false);
      expect(await timersOf.findOne({ _id: newer._id })).toEqual(newer);
      expect(await retryFailedTimer(db, { kind: EXPIRE, ref: 'none', now })).toBe(false);
    });

    it('AC-PLATFORM-6: a timer outside a transaction held by another instance is not run twice', async () => {
      clock.set(new Date('2026-11-27T04:30:00.000Z'));
      await scheduleTimer(db, {
        kind: 'commerce.stats.daily',
        ref: '2026-11-26',
        dueAt: clock.now(),
      });
      await db
        .collection<TimerRecord>(TIMERS_COLLECTION)
        .updateOne(
          { ref: '2026-11-26' },
          { $set: { claimedBy: 'instance-b', claimUntil: new Date(clock.now().getTime() + HOUR) } },
        );

      const before = logger.lines.length;
      expect(await ticker('instance-a', [daily]).tick()).toMatchObject({ done: 0, skipped: 1 });
      expect(days).toEqual([]);
      // Skipped at its first read, and passed over: not read again in the tick, so nothing is logged.
      expect(logger.lines.slice(before)).toEqual([]);
    });

    it('AC-PLATFORM-6: a failing timer is tried with a longer wait each time, and after the last try it fails for good with an alert', async () => {
      await scheduleTimer(db, { kind: EXPIRE, ref: 'bad', dueAt: clock.now() });
      failing = new TypeError('A bug.');
      const one = ticker();
      const alerts = alert.raised.length;

      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
        const result = await one.tick();
        const timer = await timerOf(EXPIRE, 'bad');
        expect(timer?.attempts).toBe(attempt);
        if (attempt < MAX_ATTEMPTS) {
          expect(result.failed).toBe(0);
          expect(timer).toMatchObject({ status: 'pending', lastError: 'TypeError: A bug.' });
          expect(timer?.runAt).toEqual(new Date(clock.now().getTime() + retryDelay(attempt)));
          clock.advance(retryDelay(attempt));
        } else {
          expect(result.failed).toBe(1);
          expect(timer?.status).toBe('failed');
        }
      }
      expect(alert.raised.slice(alerts)).toEqual([
        {
          kind: 'events.timerFailed',
          severity: 2,
          service: 'commerce',
          message: `The timer ${EXPIRE} failed after 8 tries.`,
          details: { kind: EXPIRE, ref: 'bad', attempts: 8 },
        },
      ]);
      expect(await runsOf('bad')).toBe(0);
    });

    it('AC-PLATFORM-6: a database out of reach does not count; a kind with no handler is a failure', async () => {
      await scheduleTimer(db, { kind: EXPIRE, ref: 'down', dueAt: clock.now() });
      await scheduleTimer(db, { kind: 'commerce.unknown.work', ref: 'x', dueAt: clock.now() });
      // The work finds its database out of reach (a 503 of the transaction helper).
      failing = serviceUnavailable(5);

      await ticker().tick();

      expect(await timerOf(EXPIRE, 'down')).toMatchObject({ status: 'pending', attempts: 0 });
      expect((await timerOf(EXPIRE, 'down'))?.runAt).toEqual(
        new Date(clock.now().getTime() + UNAVAILABLE_RETRY_MS),
      );
      expect(await timerOf('commerce.unknown.work', 'x')).toMatchObject({
        attempts: 1,
        lastError: 'RangeError: No handler takes the timer kind commerce.unknown.work.',
      });
    });

    it('AC-PLATFORM-7: a tick puts the pending jobs back on their queues', async () => {
      const requeuePending = vi.fn(() => Promise.resolve(3));
      const one = createTicker({
        client,
        db,
        clock,
        owner: 'instance-a',
        service: 'commerce',
        handlers: [],
        queues: { requeuePending },
        logger,
        alert,
      });
      expect(await one.tick()).toMatchObject({ requeued: 3 });
    });

    it('AC-PLATFORM-6: started, the first tick comes after its wait (the boot sweep); stopped, the lease is given up', async () => {
      await scheduleTimer(db, { kind: EXPIRE, ref: 'loop', dueAt: clock.now() });
      const one = createTicker({
        client,
        db,
        clock,
        owner: 'instance-loop',
        service: 'commerce',
        handlers: [expire],
        logger,
        alert,
        bootDelayMs: 0,
        tickMs: 60 * 60_000,
      });
      one.start();
      one.start();
      await waitUntil(async () => {
        expect(await runsOf('loop')).toBe(1);
      });
      await one.stop();
      await one.stop();
      expect(
        await acquireLease(db, {
          name: TICKER_LEASE,
          owner: 'instance-b',
          now: clock.now(),
          ttlMs: 1_000,
        }),
      ).toBe(true);
    });

    it('AC-PLATFORM-6: a tick that ran past its lease and lost it to another instance stops', async () => {
      await scheduleTimer(db, { kind: EXPIRE, ref: 'slow', dueAt: clock.now() });
      await scheduleTimer(db, { kind: EXPIRE, ref: 'next', dueAt: clock.now() });
      // The first timer takes longer than the lease, and instance b takes it meanwhile.
      const slow = onTimer(EXPIRE, async (timer, { db: own, session }) => {
        if (timer.ref === 'slow') {
          clock.advance(TICKER_LEASE_MS + 1);
          await acquireLease(db, {
            name: TICKER_LEASE,
            owner: 'instance-b',
            now: clock.now(),
            ttlMs: TICKER_LEASE_MS,
          });
        }
        await own
          .collection<{ _id: string; runs: number }>('work')
          .updateOne({ _id: timer.ref }, { $inc: { runs: 1 } }, { upsert: true, session });
      });

      expect(await ticker('instance-a', [slow]).tick()).toMatchObject({ done: 1 });
      expect([await runsOf('slow'), await runsOf('next')]).toEqual([1, 0]);
    });

    it('AC-PLATFORM-6: an alert of a failed timer that cannot be raised is logged', async () => {
      await scheduleTimer(db, { kind: EXPIRE, ref: 'last', dueAt: clock.now() });
      await db
        .collection<TimerRecord>(TIMERS_COLLECTION)
        .updateOne({ ref: 'last' }, { $set: { attempts: MAX_ATTEMPTS - 1 } });
      failing = new TypeError('A bug.');
      const one = createTicker({
        client,
        db,
        clock,
        owner: 'instance-a',
        service: 'commerce',
        handlers: [expire],
        logger,
        alert: () => Promise.reject(new Error('The push service is down.')),
      });

      const before = logger.lines.length;
      expect(await one.tick()).toMatchObject({ failed: 1 });
      const details = { kind: EXPIRE, ref: 'last', attempts: MAX_ATTEMPTS };
      expect(logger.lines.slice(before)).toEqual([
        {
          level: 'error',
          fields: { ...details, err: failing },
          message: 'A timer failed after its last try.',
        },
        {
          level: 'error',
          fields: { ...details, err: new Error('The push service is down.') },
          message: 'The alert of a failed timer could not be raised.',
        },
      ]);
    });

    it('AC-PLATFORM-6: a tick that fails is told, and the loop goes on', async () => {
      const { client: closed } = await connectTest('ticker-closed');
      await closed.close();
      const broken = createTicker({
        client: closed,
        db: closed.db('closed'),
        clock,
        owner: 'instance-closed',
        service: 'commerce',
        handlers: [],
        logger,
        alert,
        bootDelayMs: 0,
        tickMs: 60 * 60_000,
      });
      const before = logger.lines.length;

      broken.start();
      await waitUntil(() => {
        expect(logger.lines.slice(before).map((line) => line.message)).toContain('A tick failed.');
      });
      await broken.stop();
      const failed = logger.lines.slice(before).find((line) => line.message === 'A tick failed.');
      expect(failed?.fields['err']).toBeInstanceOf(Error);
    });

    // A timer of work in a transaction that only moves the clock on, as a long run does.
    const taking = (ms: number, ran: string[] = []) =>
      onTimer(EXPIRE, (timer) => {
        ran.push(timer.ref);
        clock.advance(ms);
        return Promise.resolve();
      });
    const leaseUntil = async () =>
      (await db.collection('leases').findOne({ _id: TICKER_LEASE as never }))?.['until'] as Date;

    it('AC-PLATFORM-6: a tick keeps its lease: renewed only past a third of its time, and it goes on after', async () => {
      const start = clock.now().getTime();
      for (const ref of ['r1', 'r2', 'r3']) {
        await scheduleTimer(db, { kind: EXPIRE, ref, dueAt: clock.now() });
      }

      expect(await ticker('instance-a', [taking(20_000)]).tick()).toMatchObject({ done: 3 });
      expect(await leaseUntil()).toEqual(new Date(start + TICKER_LEASE_MS));
      expect(await db.collection('leases').findOne({ _id: 'ticker' as never })).toMatchObject({
        owner: 'instance-a',
      });

      clock.advance(TICKER_LEASE_MS * 2);
      const again = clock.now().getTime();
      for (const ref of ['r4', 'r5', 'r6']) {
        await scheduleTimer(db, { kind: EXPIRE, ref, dueAt: clock.now() });
      }
      // 41 seconds each: renewed before the second and the third.
      expect(await ticker('instance-a', [taking(41_000)]).tick()).toMatchObject({ done: 3 });
      expect(await leaseUntil()).toEqual(new Date(again + 82_000 + TICKER_LEASE_MS));
    });

    it('AC-PLATFORM-6: a tick reads again for what came due while it ran, until 50 seconds have gone', async () => {
      const start = clock.now().getTime();
      await scheduleTimer(db, { kind: EXPIRE, ref: 'now', dueAt: new Date(start) });
      await scheduleTimer(db, { kind: EXPIRE, ref: 'soon', dueAt: new Date(start + 50_000) });
      const ran: string[] = [];

      expect(await ticker('instance-a', [taking(50_000, ran)]).tick()).toMatchObject({ done: 2 });
      expect(ran).toEqual(['now', 'soon']);

      clock.advance(TICKER_LEASE_MS * 2);
      const again = clock.now().getTime();
      await scheduleTimer(db, { kind: EXPIRE, ref: 'now2', dueAt: new Date(again) });
      await scheduleTimer(db, { kind: EXPIRE, ref: 'soon2', dueAt: new Date(again + 50_001) });
      ran.length = 0;
      expect(await ticker('instance-a', [taking(50_001, ran)]).tick()).toMatchObject({ done: 1 });
      expect(ran).toEqual(['now2']);
    });

    it('AC-PLATFORM-6: the due timers go soonest first; one held by another is read past, and what came due after it still goes', async () => {
      const start = clock.now().getTime();
      await scheduleTimer(db, { kind: EXPIRE, ref: 'later', dueAt: new Date(start - 1_000) });
      await scheduleTimer(db, { kind: EXPIRE, ref: 'sooner', dueAt: new Date(start - 2_000) });
      await scheduleTimer(db, { kind: EXPIRE, ref: 'next', dueAt: new Date(start + 30_000) });
      await scheduleTimer(db, {
        kind: 'commerce.stats.daily',
        ref: '2026-11-26',
        dueAt: new Date(start - 3_000),
      });
      await db
        .collection<TimerRecord>(TIMERS_COLLECTION)
        .updateOne(
          { ref: '2026-11-26' },
          { $set: { claimedBy: 'instance-b', claimUntil: new Date(start + HOUR) } },
        );
      const ran: string[] = [];

      expect(await ticker('instance-a', [taking(15_000, ran), daily]).tick()).toMatchObject({
        done: 3,
        skipped: 1,
      });
      expect(ran).toEqual(['sooner', 'later', 'next']);
    });

    it('AC-PLATFORM-6: a timer outside a transaction is claimed for 10 minutes and runs with the database; a claim run out is taken over', async () => {
      const kind = 'commerce.export.build';
      const seen: { db: unknown; claim: TimerRecord | null }[] = [];
      const build: TimerHandler = {
        kind,
        mode: 'outside',
        async run(timer, context) {
          seen.push({ db: context.db, claim: await timerOf(kind, timer.ref) });
        },
      };
      await scheduleTimer(db, { kind, ref: 'x1', dueAt: clock.now() });
      await db
        .collection<TimerRecord>(TIMERS_COLLECTION)
        .updateOne(
          { ref: 'x1' },
          { $set: { claimedBy: 'instance-b', claimUntil: new Date(clock.now().getTime() - 1) } },
        );

      expect(await ticker('instance-a', [build]).tick()).toMatchObject({ done: 1 });
      expect(seen[0]?.db).toBe(db);
      expect(seen[0]?.claim).toMatchObject({
        claimedBy: 'instance-a',
        claimUntil: new Date(clock.now().getTime() + 10 * 60_000),
      });
    });

    it('AC-PLATFORM-6: a timer that another instance did while this tick read it is skipped, and not read again', async () => {
      const doing = onTimer(EXPIRE, async (timer) => {
        if (timer.ref !== 'first') return;
        await db
          .collection<TimerRecord>(TIMERS_COLLECTION)
          .updateOne({ ref: 'second' }, { $set: { status: 'done', doneAt: clock.now() } });
      });
      const start = clock.now().getTime();
      await scheduleTimer(db, { kind: EXPIRE, ref: 'first', dueAt: new Date(start - 2_000) });
      await scheduleTimer(db, { kind: EXPIRE, ref: 'second', dueAt: new Date(start - 1_000) });
      const updates = vi.spyOn(Collection.prototype, 'updateOne');

      try {
        expect(await ticker('instance-a', [doing]).tick()).toMatchObject({ done: 1, skipped: 1 });
        // Gone, it is not written as a failed try either: no write of a try's error at all.
        expect(
          updates.mock.calls.filter((call) => JSON.stringify(call[1]).includes('lastError')),
        ).toEqual([]);
      } finally {
        updates.mockRestore();
      }
    });

    it('AC-PLATFORM-6: a timer outside a transaction whose claim another took meanwhile is left to it', async () => {
      const kind = 'commerce.export.build';
      const build: TimerHandler = {
        kind,
        mode: 'outside',
        async run(timer) {
          // Run in a transaction (it must not be), this write would wait on the transaction's own
          // write of the timer until the server ends it: the limit fails it at once instead.
          await db
            .collection<TimerRecord>(TIMERS_COLLECTION)
            .updateOne(
              { _id: timer._id },
              { $set: { claimedBy: 'instance-b' } },
              { maxTimeMS: 2_000 },
            );
        },
      };
      await scheduleTimer(db, { kind, ref: 'x2', dueAt: clock.now() });

      expect(await ticker('instance-a', [build]).tick()).toMatchObject({
        done: 0,
        failed: 0,
        skipped: 1,
      });
      expect(await timerOf(kind, 'x2')).toMatchObject({
        status: 'pending',
        attempts: 0,
        claimedBy: 'instance-b',
      });
    });

    it('AC-PLATFORM-6: a failed try that another instance wrote first, or whose claim it took, is left to it: no count, log or alert twice', async () => {
      const kind = 'commerce.export.build';
      const timersOf = db.collection<TimerRecord>(TIMERS_COLLECTION);
      let other: Partial<TimerRecord> = {};
      const build: TimerHandler = {
        kind,
        mode: 'outside',
        async run(timer) {
          // Another instance (its claim ran out here) writes first, then this one fails.
          await timersOf.updateOne({ _id: timer._id }, { $set: other }, { maxTimeMS: 2_000 });
          throw new TypeError('A bug.');
        },
      };
      const alerts = alert.raised.length;
      const lines = logger.lines.length;

      // Its last try, counted and alerted by the other instance.
      await scheduleTimer(db, { kind, ref: 'x3', dueAt: clock.now() });
      await timersOf.updateOne({ kind, ref: 'x3' }, { $set: { attempts: MAX_ATTEMPTS - 1 } });
      other = { attempts: MAX_ATTEMPTS, status: 'failed', claimedBy: null, claimUntil: null };
      expect(await ticker('instance-a', [build]).tick()).toMatchObject({
        done: 0,
        failed: 0,
        skipped: 1,
      });
      expect(await timerOf(kind, 'x3')).toMatchObject({
        status: 'failed',
        attempts: MAX_ATTEMPTS,
        lastError: null,
      });

      // The claim taken over by another instance, which still runs it.
      await scheduleTimer(db, { kind, ref: 'x4', dueAt: clock.now() });
      other = { claimedBy: 'instance-b' };
      expect(await ticker('instance-a', [build]).tick()).toMatchObject({
        done: 0,
        failed: 0,
        skipped: 1,
      });
      expect(await timerOf(kind, 'x4')).toMatchObject({
        attempts: 0,
        claimedBy: 'instance-b',
        lastError: null,
      });

      expect(alert.raised.slice(alerts)).toEqual([]);
      expect(
        logger.lines.slice(lines).filter((line) => line.message.startsWith('A timer failed')),
      ).toEqual([]);
    });

    it('AC-PLATFORM-6: the work of a timer in a transaction that throws leaves nothing, and is tried again (not skipped)', async () => {
      const throwing = onTimer(EXPIRE, async (timer, { db: own, session }) => {
        await own
          .collection<{ _id: string; runs: number }>('work')
          .updateOne({ _id: timer.ref }, { $inc: { runs: 1 } }, { upsert: true, session });
        throw new TypeError('The reservation is not there.');
      });
      await scheduleTimer(db, { kind: EXPIRE, ref: 'r9', dueAt: clock.now() });
      const before = logger.lines.length;

      expect(await ticker('instance-a', [throwing]).tick()).toMatchObject({
        done: 0,
        failed: 0,
        skipped: 0,
      });
      expect(await runsOf('r9')).toBe(0);
      expect(await timerOf(EXPIRE, 'r9')).toMatchObject({ status: 'pending', attempts: 1 });
      const told = logger.lines.slice(before).at(-1);
      expect(told).toMatchObject({
        level: 'warn',
        fields: { kind: EXPIRE, ref: 'r9', attempts: 1 },
        message: 'A timer failed and will be tried again.',
      });
      expect(told?.fields['err']).toEqual(new TypeError('The reservation is not there.'));
    });

    it('AC-PLATFORM-6: a timer due again in the tick that ran it waits for the next tick, so a tick ends', async () => {
      let runs = 0;
      // A clock that moves a second at each read: a tick that kept reading this timer would still
      // end, on its 50 seconds (some 50 reads), and fail here, not hang the test.
      let at = clock.now().getTime();
      const moving = { now: () => new Date((at += 1_000)) };
      // It sets its own timer due again at once.
      const again = onTimer(EXPIRE, async (timer, { db: own, session }) => {
        runs += 1;
        // A tick that ran it on and on would never end: its third run fails instead.
        if (runs > 2) throw new TypeError('Run again in one tick.');
        await own
          .collection<TimerRecord>(TIMERS_COLLECTION)
          .updateOne(
            { _id: timer._id },
            { $set: { status: 'pending', runAt: moving.now(), doneAt: null } },
            { session },
          );
      });
      await scheduleTimer(db, { kind: EXPIRE, ref: 'r10', dueAt: moving.now() });
      const before = logger.lines.length;
      const one = createTicker({
        client,
        db,
        clock: moving,
        owner: 'instance-a',
        service: 'commerce',
        handlers: [again],
        logger,
        alert,
      });

      expect(await one.tick()).toMatchObject({ done: 1, failed: 0, skipped: 1 });
      expect(runs).toBe(1);
      expect(await timerOf(EXPIRE, 'r10')).toMatchObject({ status: 'pending', attempts: 0 });
      expect(logger.lines.slice(before)).toEqual([
        {
          level: 'warn',
          fields: { kind: EXPIRE, ref: 'r10' },
          message: 'A timer was due again in the tick that ran it; it waits for the next tick.',
        },
      ]);

      // The next tick runs it once more.
      expect(await one.tick()).toMatchObject({ done: 1, failed: 0, skipped: 1 });
      expect(runs).toBe(2);
    });

    it('AC-PLATFORM-6: a tick past its time takes no more timers and says so; the next tick takes them', async () => {
      await scheduleTimer(db, { kind: EXPIRE, ref: 'r11', dueAt: clock.now() });
      // A clock that moves a minute at each read: the tick is past its 50 seconds at its first read.
      let at = clock.now().getTime();
      const late = { now: () => new Date((at += 60_000)) };
      const before = logger.lines.length;
      const slow = createTicker({
        client,
        db,
        clock: late,
        owner: 'instance-a',
        service: 'commerce',
        handlers: [expire],
        logger,
        alert,
      });

      expect(await slow.tick()).toMatchObject({ held: true, done: 0, failed: 0, skipped: 0 });
      expect(60_000).toBeGreaterThan(TICK_BUDGET_MS);
      expect(logger.lines.slice(before)).toEqual([
        {
          level: 'warn',
          fields: { done: 0, failed: 0, skipped: 0 },
          message:
            'A tick stopped at its time or its reads; a timer that is still due waits for the next tick.',
        },
      ]);
      expect(await runsOf('r11')).toBe(0);

      expect(await ticker().tick()).toMatchObject({ done: 1 });
      expect(await runsOf('r11')).toBe(1);
    });

    it('AC-PLATFORM-6: work that keeps making due timers does not hold a tick: after its reads it stops and says so', async () => {
      // Each run sets one more timer due at once, so each read finds one new timer.
      const chain = onTimer(EXPIRE, async (timer, { db: own, session }) => {
        const next = Number(timer.ref.slice('c'.length)) + 1;
        await scheduleTimer(
          own,
          { kind: EXPIRE, ref: `c${String(next)}`, dueAt: clock.now() },
          { session },
        );
      });
      await scheduleTimer(db, { kind: EXPIRE, ref: 'c0', dueAt: clock.now() });
      const before = logger.lines.length;
      const one = ticker('instance-a', [chain]);

      expect(await one.tick()).toMatchObject({ done: TICK_READS, failed: 0, skipped: 0 });
      expect(logger.lines.slice(before)).toEqual([
        {
          level: 'warn',
          fields: { done: TICK_READS, failed: 0, skipped: 0 },
          message:
            'A tick stopped at its time or its reads; a timer that is still due waits for the next tick.',
        },
      ]);
      expect(await timerOf(EXPIRE, `c${String(TICK_READS)}`)).toMatchObject({ status: 'pending' });
      // A tick that stopped before the due work was done is no whole pass of the ops page (D-508).
      expect(one.lastSweepAt()).toBeNull();
    });

    it('AC-PLATFORM-6: a chain is begun only when it has no timer pending or failed, whatever other kinds have', async () => {
      // No chain at all: nothing to begin.
      expect(await ticker('instance-a', [expire]).tick()).toMatchObject({ held: true });

      await scheduleTimer(db, {
        kind: EXPIRE,
        ref: 'r1',
        dueAt: new Date(clock.now().getTime() + HOUR),
      });
      await ticker('instance-a', [expire, daily]).tick();
      const chain = db.collection<TimerRecord>(TIMERS_COLLECTION);
      expect(await chain.countDocuments({ kind: 'commerce.stats.daily' })).toBeGreaterThan(0);

      await chain.deleteMany({ kind: 'commerce.stats.daily' });
      await chain.insertOne({
        _id: new ObjectId(),
        kind: 'commerce.stats.daily',
        ref: '2026-01-01',
        dueAt: clock.now(),
        runAt: clock.now(),
        status: 'failed',
        attempts: MAX_ATTEMPTS,
        claimedBy: null,
        claimUntil: null,
        doneAt: null,
        lastError: 'TypeError: A bug.',
      });
      clock.advance(TICKER_LEASE_MS * 2);
      await ticker('instance-a', [expire, daily]).tick();
      expect(await chain.countDocuments({ kind: 'commerce.stats.daily' })).toBe(1);
    });

    it('docs/ARCHITECTURE.md §10.2 rule 3: the reads of a tick: each with its time, chains looked at once, due ones soonest first', async () => {
      const { client: watched, started } = await connectWatched('ticker-watched');
      try {
        const one = createTicker({
          client: watched,
          db: watched.db(db.databaseName),
          clock,
          owner: 'instance-w',
          service: 'commerce',
          handlers: [expire, daily],
          logger,
          alert,
        });
        failing = new TypeError('A bug.');
        await scheduleTimer(db, { kind: EXPIRE, ref: 'w1', dueAt: clock.now() });
        await one.tick();
        failing = undefined;
        const firstTick = started.filter((event) => event.commandName !== 'commitTransaction');
        const chainLook = firstTick.find(
          (event) => event.commandName === 'find' && event.command['limit'] === 1,
        )?.command;
        expect(chainLook?.['projection']).toEqual({ _id: 1 });
        const due = firstTick.find((event) => event.command['sort'] !== undefined)?.command;
        // The driver sends a sort as a map, in its order.
        expect([...(due?.['sort'] as Map<string, number>)]).toEqual([
          ['runAt', 1],
          ['_id', 1],
        ]);
        expect(due?.['limit']).toBe(TIMER_BATCH_SIZE);
        expect((due?.['filter'] as Record<string, unknown>)['_id']).toBeUndefined();
        for (const event of firstTick) {
          // A command of a transaction has autocommit false; a write outside one has a txnNumber too
          // (a retryable write), so that is not the sign.
          if (
            ['find', 'update'].includes(event.commandName) &&
            event.command['autocommit'] === undefined
          ) {
            expect(event.command['maxTimeMS'], JSON.stringify(event.command)).toBe(2_000);
          }
        }

        started.length = 0;
        await one.tick();
        expect(started.filter((event) => event.command['limit'] === 1)).toEqual([]);

        // One tried again is done: the look for one more failed of its kind.
        await db
          .collection<TimerRecord>(TIMERS_COLLECTION)
          .updateOne({ kind: EXPIRE, ref: 'w1' }, { $set: { status: 'failed' } });
        const again = { kind: EXPIRE, ref: 'w1', now: clock.now() };
        expect(await retryFailedTimer(db, again)).toBe(true);
        started.length = 0;
        expect(await one.tick()).toMatchObject({ done: 1 });
        expect(
          started.filter((event) => event.command['limit'] === 1).map((event) => event.command),
        ).toMatchObject([
          {
            find: TIMERS_COLLECTION,
            filter: { kind: EXPIRE, status: 'failed' },
            projection: { _id: 1 },
            maxTimeMS: 2_000,
          },
        ]);
      } finally {
        await watched.close();
      }
    });

    it('AC-PLATFORM-6: a second start makes no second loop; the waits are as given; stopped, only its lease goes', async () => {
      const other = { name: 'other-work', owner: 'z', now: clock.now(), ttlMs: HOUR };
      expect(await acquireLease(db, other)).toBe(true);
      const one = createTicker({
        client,
        db,
        clock,
        owner: 'instance-loop',
        service: 'commerce',
        handlers: [expire],
        logger,
        alert,
        bootDelayMs: 1_234,
        tickMs: 2_345,
      });
      const timers = vi.spyOn(globalThis, 'setTimeout');
      try {
        one.start();
        one.start();
        expect(timers.mock.calls.filter(([, ms]) => ms === 1_234)).toHaveLength(1);
        await waitUntil(() => {
          expect(timers.mock.calls.some(([, ms]) => ms === 2_345)).toBe(true);
        });
      } finally {
        timers.mockRestore();
      }
      await one.stop();

      expect(await db.collection('leases').findOne({ _id: TICKER_LEASE as never })).toBeNull();
      expect(await db.collection('leases').findOne({ _id: 'other-work' as never })).toMatchObject({
        owner: 'z',
      });
    });

    it('CR-19: the database takes a timer only of its shape: one pending of a kind for a ref, and a done one beside it', async () => {
      const records = db.collection(TIMERS_COLLECTION);
      const good = (ref: string) => ({
        _id: new ObjectId(),
        kind: EXPIRE,
        ref,
        dueAt: clock.now(),
        runAt: clock.now(),
        status: 'pending',
        attempts: 0,
        claimedBy: null,
        claimUntil: null,
        doneAt: null,
        lastError: null,
      });
      await records.insertOne(good('shape-ok'));
      const wrong: Record<string, unknown> = {
        _id: 'x',
        kind: 7,
        ref: 7,
        dueAt: 'soon',
        runAt: 'soon',
        status: 'lost',
        attempts: -1,
        doneAt: 'never',
      };
      for (const [field, value] of Object.entries(wrong)) {
        await expect(
          records.insertOne({ ...good(`shape-${field}`), [field]: value }),
          field,
        ).rejects.toMatchObject({ code: 121 });
      }
      // One pending timer of a kind for a ref; a done one of the same ref is no matter.
      await expect(records.insertOne(good('shape-ok'))).rejects.toMatchObject({ code: 11000 });
      await records.insertOne({ ...good('shape-ok'), status: 'done', doneAt: clock.now() });

      const indexes = (await records.listIndexes().toArray()) as Document[];
      const byName = new Map(indexes.map((index) => [index['name'], index]));
      expect(byName.get('runAt_id_pending')).toMatchObject({
        partialFilterExpression: { status: 'pending' },
      });
      expect(byName.get('kind_ref_pending')).toMatchObject({
        unique: true,
        partialFilterExpression: { status: 'pending' },
      });
    });

    it('SR-071: two handlers of one kind are refused at boot', () => {
      expect(() => ticker('a', [expire, expire])).toThrow(
        `The timer kind ${EXPIRE} has two handlers.`,
      );
    });

    it("RT-24: the ticker's query uses its index, on many timers (CR-40)", async () => {
      const now = clock.now();
      await db.collection(TIMERS_COLLECTION).insertMany(
        Array.from({ length: 10_000 }, (_, index) => ({
          _id: new ObjectId(),
          kind: EXPIRE,
          ref: `many-${String(index)}`,
          dueAt: now,
          runAt: new Date(now.getTime() + index * 1_000),
          status: index % 4 === 0 ? 'done' : 'pending',
          attempts: 0,
          claimedBy: null,
          claimUntil: null,
          doneAt: index % 4 === 0 ? now : null,
          lastError: null,
        })),
      );
      expect(
        await queryPlanProblems(db.collection(TIMERS_COLLECTION), {
          name: 'due timers',
          filter: { status: 'pending', runAt: { $lte: now } },
          sort: { runAt: 1, _id: 1 },
          limit: TIMER_BATCH_SIZE,
        }),
      ).toEqual([]);
    });
  },
);
