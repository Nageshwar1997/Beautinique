import { createHash } from 'node:crypto';

import {
  JOB_ATTEMPTS,
  dailyJob,
  defineJob,
  type JobKind,
  type ServiceJobs,
  type TimerHandler,
} from '@beautinique/backend-events';
import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import { istDay, istDayStart, istHour, nextIstDay, type Clock } from '@beautinique/shared-clock';
import {
  ALERT_BOXES,
  defineSetting,
  notifyPermissions,
  type AlertBox,
  type Service,
} from '@beautinique/shared-contracts';
import { ObjectId, type Db } from 'mongodb';
import { int } from 'zod';

import type { QueuedEmail } from '../email/queued.ts';
import { INBOX, type AlertState, type InboxItem, type PushState } from '../inbox/records.ts';
import type { NotifyLogger } from '../logger.ts';
import type { AlertDevices, PushSubscriptionRecord } from '../push/subscriptions.ts';
import { PushNotSent, type PushMessage, type PushTransport } from '../push/transport.ts';
import { ALERT_KINDS, type AlertKindName, type Severity } from './kinds.ts';

/** The push of an owed alert: its job's id is `notify.alert.push.<item id>`. */
export const ALERT_PUSH_JOB = 'notify.alert.push';
/** The daily test push to every alert device (SR-101), after 09:00 IST like the day's first wake. */
export const ALERT_TEST_TIMER = 'notify.alertPush.test';
export const ALERT_TEST_AT = Object.freeze({ hour: 9, minute: 0 });
/** At the night's end: the push of the alerts that began in it and are still open. */
export const ALERT_MORNING_TIMER = 'notify.alertPush.morning';
export const ALERT_MORNING_AT = Object.freeze({ hour: 9, minute: 0 });

/**
 * While the push services refuse every device, each alert finds that out again: this long it is one
 * `notify.alertPush.lost`, with one email.
 */
const REFUSED_IS_ONE_MS = 24 * 60 * 60_000;

/** The least time between two pushes of one alert that goes on. */
export const PUSH_AGAIN_MIN_MS = 60 * 60_000;

/** One fingerprint is one item within this time (docs/OPERATIONS.md §7 rule 4, D-483). */
export const alertSettings = {
  repeatMinutes: defineSetting({
    key: 'notify.alert.repeatMinutes',
    title: 'Same alert counts again after',
    group: 'Alerts',
    unit: 'minutes',
    change: notifyPermissions.settingsChange,
    schema: int('notify.alert.repeatMinutes is a whole number.')
      .min(1, 'notify.alert.repeatMinutes is 1 or more.')
      .max(1440, 'notify.alert.repeatMinutes is 1440 or less.'),
    defaultValue: 60,
    description:
      'Within this many minutes (never less than 60) the same alert only counts again, with no new email. While it goes on it is pushed again after this time, by day.',
  }),
} as const;

/** What an alert is raised with (the facade's `raiseAlert`). */
export interface RaisedAlert {
  kind: AlertKindName;
  service: Service;
  key?: string | undefined;
  details?: Readonly<Record<string, string | number>> | undefined;
}

export type AlertWho = Pick<RaisedAlert, 'kind' | 'service' | 'key'>;

/** Where an alert's push and email go: the owner's words only, never the alert's values (SR-101). */
const MASTER = 'Open the Beautinique Master app.';

type Pushed = Pick<AlertState, 'severity' | 'kind' | 'fingerprint'>;

/**
 * Pushes of one tag replace each other on the device's screen: a grave alert only by its own later
 * pushes, any other by one of its kind. A hash, for a payload names no kind and no key (SR-101).
 */
function tagOf({ severity, kind, fingerprint }: Pushed): string {
  const what = severity === 1 ? fingerprint : kind;
  return createHash('sha256').update(what).digest('base64url').slice(0, 22);
}

const PUSH_OF: Readonly<Record<'raised' | 'resolved', (alert: Pushed) => PushMessage>> = {
  raised: (alert) => ({
    payload: {
      severity: alert.severity,
      tag: tagOf(alert),
      title: 'Beautinique Master',
      body: `A severity ${String(alert.severity)} alert. ${MASTER}`,
    },
    ttlSeconds: alert.severity === 1 ? 12 * 3600 : 4 * 3600,
    urgency: alert.severity === 1 ? 'high' : 'normal',
  }),
  resolved: (alert) => ({
    payload: {
      severity: alert.severity,
      resolved: true,
      tag: tagOf(alert),
      title: 'Beautinique Master',
      body: `An alert was put right. ${MASTER}`,
    },
    ttlSeconds: 4 * 3600,
    urgency: 'normal',
  }),
};
const TEST_PUSH: PushMessage = {
  payload: {
    test: true,
    title: 'Beautinique Master',
    // The daily test and "Send test push" (D-508) are the same push.
    body: `A test of the alerts on this device. ${MASTER}`,
  },
  ttlSeconds: 3600,
  urgency: 'low',
};

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
/** The night begins 2 hours before IST midnight and ends 9 hours after it. */
const NIGHT_BEFORE_MIDNIGHT_MS = 2 * HOUR_MS;
const NIGHT_AFTER_MIDNIGHT_MS = 9 * HOUR_MS;
/** How far back the morning looks: a server that slept some mornings still finds its nights. */
const MORNING_LOOKS_BACK_MS = 7 * DAY_MS;

/** The night (D-322, D-324): 22:00 to 09:00 IST, when a severity 2 alert waits in its box for the morning. */
export function isIstNight(at: Date): boolean {
  const hour = istHour(at);
  return hour >= 22 || hour < 9;
}

/** Where a new alert's push starts (docs/OPERATIONS.md §7 rule 3, D-324). */
export function pushStateOf(severity: Severity, at: Date): PushState {
  if (severity === 3) return 'none';
  if (severity === 2 && isIstNight(at)) return 'night';
  return 'pending';
}

export function fingerprintOf({ kind, service, key }: AlertWho): string {
  return `${kind}|${service}|${key ?? ''}`;
}

export interface AlertsOptions {
  db: Db;
  clock: Clock;
  devices: AlertDevices;
  transport: PushTransport;
  /** Puts a grave alert's email on the alert line, to the owner's address (D-483). */
  queueEmail: (email: QueuedEmail) => Promise<string>;
  repeatMinutes: () => number;
  boxDays: () => number;
  logger: NotifyLogger;
}

/**
 * The owner's alerts (D-482 rule 5, D-483): an alert goes into its box in the call, a grave one's
 * email onto its line before that; the push and the email go by the queue. The same fingerprint
 * within the hour counts again on the item it has, with no new email; while it goes on it is pushed
 * again each hour by day. One process makes one item: calls of a fingerprint go in turn.
 */
export function createAlerts(options: AlertsOptions) {
  const { db, clock, devices, transport, queueEmail, repeatMinutes, boxDays, logger } = options;
  const items = db.collection<InboxItem>(INBOX);
  const opts = { maxTimeMS: QUERY_MAX_TIME_MS };
  const inTurn = new Map<string, Promise<unknown>>();
  let jobs: ServiceJobs | undefined;

  function serially<T>(fingerprint: string, work: () => Promise<T>): Promise<T> {
    const before = inTurn.get(fingerprint) ?? Promise.resolve();
    const run = before.then(work, work);
    const settled = run.catch(() => undefined);
    inTurn.set(fingerprint, settled);
    void settled.then(() => {
      if (inTurn.get(fingerprint) === settled) inTurn.delete(fingerprint);
    });
    return run;
  }

  async function enqueue(itemId: ObjectId): Promise<void> {
    const recordId = itemId.toHexString();
    if (jobs === undefined) {
      logger.warn(
        { itemId: recordId },
        "An alert's push waits for the ticker: the service has not started.",
      );
      return;
    }
    // A job lost here is not a push lost: the ticker puts back what is owed (R-010).
    await jobs.enqueue(pushKind, recordId).catch((error: unknown) => {
      logger.warn(
        { err: error, itemId: recordId },
        "An alert's push was not queued; the ticker will queue it.",
      );
    });
  }

  // How long the same alert is one item, and the least time between two of its pushes of a day.
  const againMs = (): number => Math.max(repeatMinutes() * 60_000, PUSH_AGAIN_MIN_MS);

  /**
   * By day, the push of an open alert again: one the night held, or one whose last push was owed at
   * `before` or earlier. One conditional update, so two processes at once owe one push.
   */
  async function pushAgain(id: ObjectId, now: Date, before: Date): Promise<void> {
    if (isIstNight(now)) return;
    const owed = await items.updateOne(
      {
        _id: id,
        'alert.severity': { $lt: 3 },
        'alert.resolvedAt': { $exists: false },
        $or: [
          { 'alert.push': 'night' },
          {
            'alert.push': { $ne: 'pending' },
            // An item of before this field had its one push when it was made.
            $or: [
              { 'alert.pushedAt': { $lte: before } },
              { 'alert.pushedAt': { $exists: false }, createdAt: { $lte: before } },
            ],
          },
        ],
      },
      {
        $set: {
          'alert.push': 'pending',
          'alert.pushDue': true,
          'alert.pushedAt': now,
          'alert.pushedTo': [],
          'alert.pushTries': 0,
        },
      },
      opts,
    );
    if (owed.modifiedCount === 1) await enqueue(id);
  }

  /**
   * The morning's pushes: each alert that began in the night and is still open, once. A severity 2
   * was held for it; a severity 1 was pushed in the night, and nothing may raise it again: only a
   * push of this day stops its morning push, however short ago the night's was.
   */
  async function pushTheNight(): Promise<void> {
    const now = clock.now();
    if (isIstNight(now)) return;
    const midnight = istDayStart(istDay(now)).getTime();
    const nightBegan = new Date(midnight - NIGHT_BEFORE_MIDNIGHT_MS);
    const nightsLastMs = new Date(midnight + NIGHT_AFTER_MIDNIGHT_MS - 1);
    const since = Math.floor((now.getTime() - MORNING_LOOKS_BACK_MS) / 1000);
    const found = await items
      .find(
        {
          box: { $in: [...ALERT_BOXES] },
          _id: { $gte: ObjectId.createFromTime(since) },
          'alert.resolvedAt': { $exists: false },
          $or: [
            { 'alert.push': 'night' },
            { 'alert.severity': 1, createdAt: { $gte: nightBegan } },
          ],
        },
        { ...opts, projection: { createdAt: 1, 'alert.fingerprint': 1, 'alert.push': 1 } },
      )
      .toArray();
    const fingerprints = new Set(
      found.flatMap(({ alert, createdAt }) =>
        alert !== undefined && (alert.push === 'night' || isIstNight(createdAt))
          ? [alert.fingerprint]
          : [],
      ),
    );
    for (const fingerprint of fingerprints) {
      await serially(fingerprint, async () => {
        // Its newest open item speaks for all of them.
        const newest = await items.findOne(
          { 'alert.fingerprint': fingerprint, 'alert.resolvedAt': { $exists: false } },
          { ...opts, sort: { _id: -1 }, projection: { _id: 1 } },
        );
        if (newest === null) return;
        await pushAgain(newest._id, now, nightsLastMs);
        await items.updateMany(
          {
            'alert.fingerprint': fingerprint,
            _id: { $ne: newest._id },
            'alert.push': 'night',
          },
          { $set: { 'alert.push': 'none' } },
          opts,
        );
      });
    }
  }

  async function raise(alert: RaisedAlert, sameForMs = againMs()): Promise<void> {
    const fingerprint = fingerprintOf(alert);
    await serially(fingerprint, async () => {
      const now = clock.now();
      const again = await items.findOneAndUpdate(
        {
          'alert.fingerprint': fingerprint,
          'alert.resolvedAt': { $exists: false },
          'alert.lastAt': { $gt: new Date(now.getTime() - sameForMs) },
        },
        { $inc: { 'alert.count': 1 }, $set: { 'alert.lastAt': now } },
        { ...opts, sort: { _id: -1 }, projection: { _id: 1 } },
      );
      if (again !== null) {
        await pushAgain(again._id, now, new Date(now.getTime() - againMs()));
        return;
      }

      const kind = ALERT_KINDS[alert.kind];
      const itemId = new ObjectId();
      if (kind.severity === 1) {
        // The owner's grave email, on its own line (SR-078): within the day's 5, else the next day.
        // Before all else, with the item's id: a later raise only counts again on the item, so an
        // item without its email would never get it. With no record of it the raise is refused.
        await queueEmail({
          id: itemId.toHexString(),
          line: 'alert',
          template: 'alert@1',
          app: 'master',
          recipient: { kind: 'alerts' },
          params: { kind: alert.kind, severity: 1, raisedAt: now.toISOString() },
        });
      }
      const push = pushStateOf(kind.severity, now);
      const state: AlertState = {
        kind: alert.kind,
        severity: kind.severity,
        service: alert.service,
        fingerprint,
        count: 1,
        lastAt: now,
        push,
        pushDue: push === 'pending',
        ...(push === 'pending' ? { pushedAt: now } : {}),
        pushedTo: [],
        pushTries: 0,
      };
      const item: InboxItem = {
        _id: itemId,
        box: kind.box,
        template: 'alert@1',
        params: alert.details ?? {},
        alert: state,
        createdAt: now,
        expireAt: new Date(now.getTime() + boxDays() * DAY_MS),
      };
      await items.insertOne(item, opts);
      // `from`, not `service`: the logger's own `service` is notify, and a line has one of each key.
      logger.warn(
        { alert: alert.kind, from: alert.service, severity: kind.severity },
        'An alert was raised.',
      );
      if (state.pushDue) await enqueue(itemId);
    });
  }

  async function resolve(who: AlertWho): Promise<void> {
    const fingerprint = fingerprintOf(who);
    await serially(fingerprint, async () => {
      const now = clock.now();
      // Every open item of the fingerprint (D-510): past the repeat window a raise makes a new
      // item while an older one may still be open, and one put right is all of them put right.
      // Few: one item per repeat window at most, and only while the trouble lasts.
      const open = await items
        .find(
          { 'alert.fingerprint': fingerprint, 'alert.resolvedAt': { $exists: false } },
          { ...opts, sort: { _id: -1 }, projection: { _id: 1, 'alert.push': 1 } },
        )
        .toArray();
      for (const item of open) {
        const pushed = item.alert?.push === 'pending' || item.alert?.push === 'sent';
        await items.updateOne(
          { _id: item._id, 'alert.resolvedAt': { $exists: false } },
          {
            $set: {
              'alert.resolvedAt': now,
              ...(pushed ? { 'alert.resolvedPush': 'pending', 'alert.pushDue': true } : {}),
            },
          },
          opts,
        );
        if (pushed) await enqueue(item._id);
      }
    });
  }

  type Phase = 'raised' | 'resolved';
  const phaseOf = (alert: AlertState): Phase | undefined => {
    if (alert.push === 'pending') return 'raised';
    if (alert.resolvedPush === 'pending') return 'resolved';
    return undefined;
  };

  /** Ends a phase of an item's push, and clears `pushDue` only when no other phase is owed. */
  async function finish(id: ObjectId, phase: Phase, outcome: 'sent' | 'failed'): Promise<void> {
    const field = phase === 'raised' ? 'alert.push' : 'alert.resolvedPush';
    await items.updateOne(
      { _id: id },
      { $set: { [field]: outcome, 'alert.pushedTo': [], 'alert.pushTries': 0 } },
      opts,
    );
    await items.updateOne(
      { _id: id, 'alert.push': { $ne: 'pending' }, 'alert.resolvedPush': { $ne: 'pending' } },
      { $set: { 'alert.pushDue': false } },
      opts,
    );
  }

  /** Pushes an item's owed alert to its box's devices, each once; a 429 or 5xx is tried again by the queue. */
  async function run(recordId: string): Promise<void> {
    if (!ObjectId.isValid(recordId))
      throw new RangeError("An alert push job has an id that is not an item's.");
    const id = new ObjectId(recordId);
    for (;;) {
      const item = await items.findOne({ _id: id }, opts);
      const alert = item?.alert;
      if (item === null || alert === undefined || !alert.pushDue) return;
      const phase = phaseOf(alert);
      if (phase === undefined) {
        await items.updateOne({ _id: id }, { $set: { 'alert.pushDue': false } }, opts);
        return;
      }
      if (phase === 'raised' && (alert.pushedAt ?? item.createdAt) > item.createdAt) {
        // It was owed again, and that push is late: none once it is put right, and none by night.
        if (alert.resolvedAt !== undefined) {
          await finish(id, phase, 'sent');
          continue;
        }
        if (isIstNight(clock.now())) {
          await items.updateOne(
            { _id: id, 'alert.resolvedAt': { $exists: false } },
            { $set: { 'alert.push': 'night', 'alert.pushDue': false } },
            opts,
          );
          return;
        }
      }
      const reached = new Set(alert.pushedTo.map((sub) => sub.toHexString()));
      const targets = (await devices.forBox(item.box as AlertBox)).filter(
        (sub) => !reached.has(sub._id.toHexString()),
      );
      let turnedBack: PushNotSent | undefined;
      let refused = false;
      for (const sub of targets) {
        const outcome = await pushTo(sub, PUSH_OF[phase](alert));
        if (outcome === 'gone') continue;
        if (outcome instanceof PushNotSent) {
          if (outcome.retryable) turnedBack = outcome;
          else refused = true;
          continue;
        }
        reached.add(sub._id.toHexString());
        await items.updateOne({ _id: id }, { $addToSet: { 'alert.pushedTo': sub._id } }, opts);
      }
      if (turnedBack !== undefined) {
        const tries = alert.pushTries + 1;
        if (tries >= JOB_ATTEMPTS) await finish(id, phase, 'failed');
        else await items.updateOne({ _id: id }, { $set: { 'alert.pushTries': tries } }, opts);
        // The queue tries again after its wait; the last throw raises the job's alert.
        throw turnedBack;
      }
      if (refused && reached.size === 0) {
        // Every device that is left refuses it (its keys, or ours, are not taken): nobody was told.
        if (alert.kind !== 'notify.alertPush.lost') {
          await raise(
            { kind: 'notify.alertPush.lost', service: 'notify', key: item.box },
            REFUSED_IS_ONE_MS,
          );
        }
        await finish(id, phase, 'failed');
        continue;
      }
      await finish(id, phase, 'sent');
    }
  }

  /** One push: whether it went or the device is gone; one that did not go is given back. */
  async function pushTo(
    sub: PushSubscriptionRecord,
    message: PushMessage,
  ): Promise<'sent' | 'gone' | PushNotSent> {
    try {
      const result = await transport.send(sub, message);
      if (result === 'gone') await devices.removeGone(sub._id);
      return result;
    } catch (thrown) {
      if (!(thrown instanceof PushNotSent)) throw thrown;
      if (thrown.retryable) return thrown;
      logger.error(
        { status: thrown.status, subscriptionId: sub._id.toHexString() },
        'A push service refused an alert push.',
      );
      return thrown;
    }
  }

  const pushKind: JobKind = defineJob({
    name: ALERT_PUSH_JOB,
    queue: 'light',
    async pending(pendingDb, limit) {
      const owed = await pendingDb
        .collection<InboxItem>(INBOX)
        .find(
          { 'alert.pushDue': true },
          { projection: { _id: 1 }, sort: { _id: 1 }, limit, maxTimeMS: QUERY_MAX_TIME_MS },
        )
        .toArray();
      return owed.map((item) => item._id.toHexString());
    },
    run: (recordId) => run(recordId),
  });

  /**
   * The test push to one device, and whether it went; a device the push service says is gone goes.
   * The daily one keeps its IST day for the Ops page's "Last 7 days" (D-526); "Send test push" does not.
   */
  async function testOne(sub: PushSubscriptionRecord, daily: boolean): Promise<void> {
    let ok = false;
    try {
      if ((await transport.send(sub, TEST_PUSH)) === 'gone') {
        await devices.removeGone(sub._id);
        return;
      }
      ok = true;
    } catch (thrown) {
      if (!(thrown instanceof PushNotSent)) throw thrown;
      logger.warn(
        { status: thrown.status, subscriptionId: sub._id.toHexString() },
        'A test push did not go.',
      );
    }
    await devices.recordTest(sub._id, ok, daily ? istDay(clock.now()) : undefined);
  }

  /** The test push of one day to every alert device; a missed day of a long sleep is not pushed late. */
  async function testDay(day: string): Promise<void> {
    if (nextIstDay(day) !== istDay(clock.now())) return;
    for (const sub of await devices.all()) await testOne(sub, true);
  }

  /**
   * "Send test push" on a device (D-508): the same push as the daily one, now. `false` when the
   * device gets no alerts.
   */
  async function testDevice(accountId: string, deviceId: string): Promise<boolean> {
    const sub = await devices.find(accountId, deviceId);
    if (sub === null) return false;
    await testOne(sub, false);
    return true;
  }

  const testTimer: TimerHandler = dailyJob({
    kind: ALERT_TEST_TIMER,
    at: ALERT_TEST_AT,
    run: (day) => testDay(day),
  });

  const morningTimer: TimerHandler = dailyJob({
    kind: ALERT_MORNING_TIMER,
    at: ALERT_MORNING_AT,
    run: () => pushTheNight(),
  });

  return {
    raise: (alert: RaisedAlert) => raise(alert),
    resolve,
    pushKind,
    testTimer,
    morningTimer,
    run,
    pushTheNight,
    testDay,
    testDevice,
    /** Called once the service's jobs are given to the process's queues (at start). */
    attach(serviceJobs: ServiceJobs): void {
      jobs = serviceJobs;
    },
  };
}

export type Alerts = ReturnType<typeof createAlerts>;
