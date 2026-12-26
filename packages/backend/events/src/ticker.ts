import { serializeError } from '@beautinique/backend-logger';
import {
  acquireLease,
  QUERY_MAX_TIME_MS,
  releaseLease,
  withTransaction,
} from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import type { ClientSession, Db, MongoClient } from 'mongodb';

import type { Alert, EventsLogger } from './inbox.ts';
import { isUnavailable, MAX_ATTEMPTS, retryDelay, UNAVAILABLE_RETRY_MS } from './retry.ts';
import { scheduleTimer, TIMERS_COLLECTION, type TimerHandler, type TimerRecord } from './timers.ts';
import { checkWait, startLoop, type Loop } from './utils/loop.ts';
import { tellOver } from './utils/tell-over.ts';

/** The lease that one instance holds to run a service's timers (§4 rule 4). */
export const TICKER_LEASE = 'ticker';

/** How long the lease is held from each renewal. */
export const TICKER_LEASE_MS = 120_000;

/** How often the ticker looks for due timers (docs/ARCHITECTURE.md §4 rule 1). */
export const TICK_MS = 60_000;

/** The first tick after boot: a whole sweep, once the service is up (§4 rule 1). */
export const BOOT_SWEEP_DELAY_MS = 30_000;

/** How many due timers one read takes; a tick reads again until none is due. */
export const TIMER_BATCH_SIZE = 50;

/** How many reads one tick makes at most; what is still due then waits for the next tick. */
export const TICK_READS = 100;

/** How long a timer run outside a transaction is held by its instance. */
export const TIMER_CLAIM_MS = 10 * 60_000;

/** A tick stops taking new timers after this long, so it ends before the next. */
export const TICK_BUDGET_MS = 50_000;

/** What puts the pending work back on the job queues (`createJobQueues`'s `requeuePending`). */
export interface Requeue {
  requeuePending(): Promise<number>;
}

export interface TickResult {
  /** Whether this instance held the lease; without it the tick did nothing. */
  held: boolean;
  done: number;
  failed: number;
  /**
   * Timers that were done by another instance, or moved, before this one got to them; and timers
   * due again in the tick that ran them, which wait for the next tick.
   */
  skipped: number;
  /** Jobs put back on the queues. */
  requeued: number;
}

export interface Ticker {
  /** One tick: every due timer, then the job queues. The loop runs it; a test may call it. */
  tick(): Promise<TickResult>;
  /** Starts the loop: the first tick after `BOOT_SWEEP_DELAY_MS`, then every `TICK_MS`. */
  start(): void;
  /**
   * When this instance's last whole pass ended: a tick that held the lease and ran every due timer
   * (the ops page's "last sweep", D-508); `null` before the first.
   */
  lastSweepAt(): Date | null;
  stop(): Promise<void>;
}

export interface TickerOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  owner: string;
  /** The service whose timers these are (for its alerts). */
  service: string;
  handlers: readonly TimerHandler[];
  queues?: Requeue;
  logger: EventsLogger;
  alert: Alert;
  tickMs?: number;
  bootDelayMs?: number;
}

// The timer was done by another instance, or moved, after it was read: nothing to write.
class TimerGone extends Error {}

/**
 * The ticker of a service (docs/ARCHITECTURE.md §4 rules 1, 2, 4 and 6): behind the `ticker`
 * lease, it runs each due timer once, the soonest first, until none is due; a sleeping server that
 * wakes catches up (late, never lost). Then it puts back on the queues the work that is pending in
 * the database but not on a queue (an empty Valkey).
 */
export function createTicker(options: TickerOptions): Ticker {
  const { client, db, clock, owner, service, logger, alert } = options;
  const tickMs = options.tickMs ?? TICK_MS;
  const bootDelayMs = options.bootDelayMs ?? BOOT_SWEEP_DELAY_MS;
  checkWait('tickMs', tickMs, 1);
  checkWait('bootDelayMs', bootDelayMs, 0);
  const byKind = new Map<string, TimerHandler>();
  for (const handler of options.handlers) {
    if (byKind.has(handler.kind))
      throw new RangeError(`The timer kind ${handler.kind} has two handlers.`);
    byKind.set(handler.kind, handler);
  }
  const timers = db.collection<TimerRecord>(TIMERS_COLLECTION);
  const lease = (now: Date) =>
    acquireLease(db, { name: TICKER_LEASE, owner, now, ttlMs: TICKER_LEASE_MS });
  let chainsStarted = false;
  let sweptAt: Date | null = null;

  // The first timer of each chain (a daily job) that has none.
  async function startChains(now: Date): Promise<void> {
    for (const handler of byKind.values()) {
      if (handler.start === undefined) continue;
      const open = await timers.findOne(
        { kind: handler.kind, status: { $in: ['pending', 'failed'] } },
        { projection: { _id: 1 }, maxTimeMS: QUERY_MAX_TIME_MS },
      );
      if (open === null) await scheduleTimer(db, handler.start(now));
    }
  }

  // Marks the timer done, in the given transaction; `TimerGone` when it was not still this read.
  async function markDone(
    timer: TimerRecord,
    handler: TimerHandler,
    session: ClientSession,
    claimed: boolean,
  ): Promise<void> {
    const marked = await timers.updateOne(
      {
        _id: timer._id,
        status: 'pending',
        attempts: timer.attempts,
        ...(claimed ? { claimedBy: owner } : {}),
      },
      { $set: { status: 'done', doneAt: clock.now(), claimedBy: null, claimUntil: null } },
      { session },
    );
    if (marked.matchedCount === 0) throw new TimerGone();
    await handler.after?.(timer, { db, session });
  }

  // A try that failed: tried again later (`undefined`), or failed for good after the last try (and
  // an alert). `skipped` when another instance wrote this try first, or took over the claim: its
  // write, log and alert stand, so an alert is never raised twice.
  async function failed(
    timer: TimerRecord,
    thrown: unknown,
    claimed: boolean,
  ): Promise<'failed' | 'skipped' | undefined> {
    const now = clock.now();
    const down = isUnavailable(thrown);
    const attempts = down ? timer.attempts : timer.attempts + 1;
    const last = !down && attempts >= MAX_ATTEMPTS;
    const { type, message } = serializeError(thrown);
    const marked = await timers.updateOne(
      {
        _id: timer._id,
        status: 'pending',
        attempts: timer.attempts,
        ...(claimed ? { claimedBy: owner } : {}),
      },
      {
        $set: {
          attempts,
          status: last ? 'failed' : 'pending',
          runAt: new Date(now.getTime() + (down ? UNAVAILABLE_RETRY_MS : retryDelay(attempts))),
          claimedBy: null,
          claimUntil: null,
          lastError: `${type}: ${message}`,
        },
      },
      { maxTimeMS: QUERY_MAX_TIME_MS },
    );
    if (marked.matchedCount === 0) return 'skipped';
    const details = { kind: timer.kind, ref: timer.ref, attempts };
    if (!last) {
      logger.warn({ ...details, err: thrown }, 'A timer failed and will be tried again.');
      return undefined;
    }
    logger.error({ ...details, err: thrown }, 'A timer failed after its last try.');
    try {
      await alert({
        kind: 'events.timerFailed',
        severity: 2,
        service,
        message: `The timer ${timer.kind} failed after ${String(attempts)} tries.`,
        details,
      });
    } catch (raised) {
      logger.error({ ...details, err: raised }, 'The alert of a failed timer could not be raised.');
    }
    return 'failed';
  }

  // A timer that had failed for good is done: with no other of its kind left, the alert is put right.
  const ranAfterAll = (kind: string): Promise<void> =>
    tellOver(
      options,
      {
        kind: 'events.timerFailed',
        service,
        message: `The timers ${kind} run again.`,
        details: { kind },
      },
      () =>
        timers.findOne(
          { kind, status: 'failed' },
          { projection: { _id: 1 }, maxTimeMS: QUERY_MAX_TIME_MS },
        ),
    );

  // What became of a timer; `undefined` when it is tried again later.
  async function runOne(timer: TimerRecord): Promise<'done' | 'failed' | 'skipped' | undefined> {
    const handler = byKind.get(timer.kind);
    let claimed = false;
    try {
      if (handler === undefined)
        throw new RangeError(`No handler takes the timer kind ${timer.kind}.`);
      if (handler.mode === 'transaction') {
        await withTransaction(
          client,
          async (session) => {
            // Done first: of two instances, the second finds it done and writes nothing.
            await markDone(timer, handler, session, false);
            await handler.run(timer, { db, session });
          },
          { clock },
        );
        return 'done';
      }
      // Outside a transaction: claimed first, so no other instance runs it at the same time.
      const now = clock.now();
      const claim = await timers.updateOne(
        {
          _id: timer._id,
          status: 'pending',
          attempts: timer.attempts,
          $or: [{ claimUntil: null }, { claimUntil: { $lte: now } }],
        },
        { $set: { claimedBy: owner, claimUntil: new Date(now.getTime() + TIMER_CLAIM_MS) } },
        { maxTimeMS: QUERY_MAX_TIME_MS },
      );
      if (claim.matchedCount === 0) return 'skipped';
      claimed = true;
      await handler.run(timer, { db, session: undefined });
      await withTransaction(client, (session) => markDone(timer, handler, session, true), {
        clock,
      });
      return 'done';
    } catch (thrown) {
      if (thrown instanceof TimerGone) return 'skipped';
      return failed(timer, thrown, claimed);
    }
  }

  async function tick(): Promise<TickResult> {
    const result: TickResult = { held: false, done: 0, failed: 0, skipped: 0, requeued: 0 };
    const start = clock.now();
    if (!(await lease(start))) return result;
    result.held = true;
    let renewedAt = start.getTime();
    if (!chainsStarted) {
      await startChains(start);
      chainsStarted = true;
    }
    // A timer another instance holds stays due; this tick does not read it again.
    const passedOver: TimerRecord['_id'][] = [];
    // A timer this tick ran is not due again in it: done, or moved to a later try. One that is (its
    // handler set it due again, or the clock stands still) waits for the next tick, so a tick ends.
    const ran = new Set<string>();
    // A tick ends when no timer is due, at its time budget, or after its reads. The last two may
    // leave timers due for the next tick, and say so; with no read more, it is not known whether the
    // last read took the last of them, so the warning is given either way.
    let drained = false;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    for (const _read of new Array<undefined>(TICK_READS)) {
      const now = clock.now();
      if (now.getTime() - start.getTime() > TICK_BUDGET_MS) break;
      const due = await timers
        .find(
          {
            status: 'pending',
            runAt: { $lte: now },
            ...(passedOver.length > 0 ? { _id: { $nin: passedOver } } : {}),
          },
          { sort: { runAt: 1, _id: 1 }, limit: TIMER_BATCH_SIZE, maxTimeMS: QUERY_MAX_TIME_MS },
        )
        .toArray();
      if (due.length === 0) {
        drained = true;
        break;
      }
      for (const timer of due) {
        const id = timer._id.toHexString();
        if (ran.has(id)) {
          logger.warn(
            { kind: timer.kind, ref: timer.ref },
            'A timer was due again in the tick that ran it; it waits for the next tick.',
          );
          result.skipped += 1;
          passedOver.push(timer._id);
          continue;
        }
        ran.add(id);
        const at = clock.now().getTime();
        if (at - renewedAt > TICKER_LEASE_MS / 3) {
          if (!(await lease(new Date(at)))) return result;
          renewedAt = at;
        }
        const outcome = await runOne(timer);
        if (outcome === 'done') {
          result.done += 1;
          if (timer.retried === true) await ranAfterAll(timer.kind);
        } else if (outcome === 'failed') result.failed += 1;
        else if (outcome === 'skipped') {
          result.skipped += 1;
          passedOver.push(timer._id);
        }
      }
    }
    if (!drained) {
      logger.warn(
        { done: result.done, failed: result.failed, skipped: result.skipped },
        'A tick stopped at its time or its reads; a timer that is still due waits for the next tick.',
      );
    }
    if (options.queues !== undefined) result.requeued = await options.queues.requeuePending();
    if (drained) sweptAt = clock.now();
    return result;
  }

  let loop: Loop | undefined;
  return {
    tick,
    lastSweepAt: () => sweptAt,
    start() {
      if (loop !== undefined) return;
      loop = startLoop({
        run: tick,
        everyMs: tickMs,
        firstInMs: bootDelayMs,
        onError: (thrown) => {
          logger.error({ err: thrown }, 'A tick failed.');
        },
      });
    },
    async stop() {
      if (loop === undefined) return;
      const stopping = loop;
      loop = undefined;
      await stopping.stop();
      await releaseLease(db, { name: TICKER_LEASE, owner }).catch(() => undefined);
    },
  };
}
