// A service's part of the owner's ops page (docs/tasks/20-app-master/TASK.md §3 rule 2, D-508): its
// ticker's last pass, each daily job's last whole day, the dead letters not dealt with and the
// failed timers, and the two ways to try stuck work again. Every service with events or timers
// gives it through the same small facade, which only the gateway calls.
import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import {
  defineFacade,
  type Facade,
  type FacadeImplementation,
} from '@beautinique/backend-server-kit';
import { previousIstDay, type Clock } from '@beautinique/shared-clock';
import {
  gatewayRoutes,
  OPS_ITEMS_MAX,
  serviceOpsSchema,
  type Service,
} from '@beautinique/shared-contracts';
import type { Db } from 'mongodb';
import { boolean, strictObject, type output } from 'zod';

import { DEAD_LETTERS_COLLECTION, openDeadLetters, type DeadLetterRecord } from './inbox.ts';
import { retryDeadDelivery } from './outbox.ts';
import type { Ticker } from './ticker.ts';
import {
  retryFailedTimer,
  TIMERS_COLLECTION,
  type TimerHandler,
  type TimerRecord,
} from './timers.ts';

export type ServiceOps = output<typeof serviceOpsSchema>;

const { retryDeadLetter, retryFailedTimer: retryTimerRoute } = gatewayRoutes;

/**
 * The calls of a service's ops facade: the same for every service, only the gateway makes them.
 * Made with a service's facade, not as the module loads (docs/MUTATION_TIMEOUTS.md §1 rule 3).
 */
function opsMethods() {
  return Object.freeze({
    opsState: { input: strictObject({}, 'opsState takes nothing.'), output: serviceOpsSchema },
    opsRetryDelivery: {
      input: strictObject({
        eventId: retryDeadLetter.body.shape.eventId,
        subscriber: retryDeadLetter.body.shape.subscriber,
      }),
      output: boolean(),
    },
    opsRetryTimer: {
      input: strictObject({
        kind: retryTimerRoute.body.shape.kind,
        ref: retryTimerRoute.body.shape.ref,
      }),
      output: boolean(),
    },
  });
}

export type OpsMethods = ReturnType<typeof opsMethods>;

const facades = new Map<Service, Facade<OpsMethods>>();

/** The ops facade of a service: one object for each, so a resolver finds the same one each time. */
export function opsFacadeOf(service: Service): Facade<OpsMethods> {
  let facade = facades.get(service);
  if (facade === undefined) {
    facade = defineFacade(service, opsMethods());
    facades.set(service, facade);
  }
  return facade;
}

export interface ServiceOpsOptions {
  service: Service;
  db: Db;
  clock: Clock;
  /** The handlers its ticker runs: those that start a chain are its daily jobs, in this order. */
  timers: readonly TimerHandler[];
  /** Its ticker, once it has started. */
  ticker: () => Ticker | undefined;
  /**
   * Whether it produces events. One that does not has no outbox to read: audit's user may not even
   * read one (its custom role), so a retry of its "delivery" is nothing to try, not a 500.
   */
  outbox: boolean;
}

/** The kinds of the daily jobs among a service's timer handlers: those that start a chain. */
export const dailyJobKinds = (timers: readonly TimerHandler[]): string[] =>
  timers.filter((handler) => handler.start !== undefined).map((handler) => handler.kind);

/** A daily job's state: the day before its pending timer's is its last whole day (§4 rule 6). */
async function dailyJobOf(db: Db, kind: string): Promise<ServiceOps['dailyJobs'][number]> {
  const timers = db.collection<TimerRecord>(TIMERS_COLLECTION);
  const options = { projection: { _id: 0, ref: 1 }, maxTimeMS: QUERY_MAX_TIME_MS };
  const pending = await timers.findOne({ kind, status: 'pending' }, options);
  if (pending !== null) return { kind, lastDoneDay: previousIstDay(pending.ref), state: 'running' };
  // Its chain stopped at the oldest failed day: the days before it were done.
  const failed = await timers.findOne(
    { kind, status: 'failed' },
    { ...options, sort: { kind: 1, ref: 1 } },
  );
  if (failed !== null) return { kind, lastDoneDay: previousIstDay(failed.ref), state: 'failed' };
  return { kind, lastDoneDay: null, state: 'not_started' };
}

/** What the page shows of a service now: each read by an index, none sorted in memory. */
export async function readServiceOps({
  db,
  timers,
  ticker,
}: Pick<ServiceOpsOptions, 'db' | 'timers' | 'ticker'>): Promise<ServiceOps> {
  const read = { maxTimeMS: QUERY_MAX_TIME_MS };
  const [jobs, open, letters, failed] = await Promise.all([
    Promise.all(dailyJobKinds(timers).map((kind) => dailyJobOf(db, kind))),
    openDeadLetters(db),
    db
      .collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION)
      .find({ resolvedAt: null }, { ...read, sort: { resolvedAt: 1, failedAt: -1 } })
      .limit(OPS_ITEMS_MAX)
      .toArray(),
    db
      .collection<TimerRecord>(TIMERS_COLLECTION)
      .find({ status: 'failed' }, { ...read, sort: { kind: 1, ref: 1 } })
      .limit(OPS_ITEMS_MAX)
      .toArray(),
  ]);
  return {
    lastSweepAt: ticker()?.lastSweepAt()?.toISOString() ?? null,
    dailyJobs: jobs,
    deadLetters: {
      open,
      items: letters.map((letter) => ({
        eventId: letter.eventId,
        subscriber: letter.subscriber,
        producer: letter.producer as Service,
        type: letter.type,
        error: {
          type: letter.error.type,
          code: letter.error.code === undefined ? null : String(letter.error.code),
        },
        attempts: letter.attempts,
        failedAt: letter.failedAt.toISOString(),
      })),
    },
    failedTimers: failed.map((timer) => ({
      kind: timer.kind,
      ref: timer.ref,
      attempts: timer.attempts,
      dueAt: timer.dueAt.toISOString(),
    })),
  };
}

/**
 * The implementation of a service's ops facade. A retry is `false` when there is nothing to try:
 * the delivery is not dead (or this service did not produce it), the timer did not fail, or its
 * kind is another service's.
 */
export function opsImplementation(options: ServiceOpsOptions): FacadeImplementation<OpsMethods> {
  const { service, db, clock, outbox } = options;
  return {
    opsState: () => readServiceOps(options),
    opsRetryDelivery: async ({ eventId, subscriber }) =>
      outbox && retryDeadDelivery(db, { eventId, subscriber, now: clock.now() }),
    opsRetryTimer: async ({ kind, ref }) =>
      kind.startsWith(`${service}.`) && retryFailedTimer(db, { kind, ref, now: clock.now() }),
  };
}
