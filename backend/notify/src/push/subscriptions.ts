import { defineCollection, QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { ALERT_BOXES, type AlertBox } from '@beautinique/shared-contracts';
import type { Db, ObjectId } from 'mongodb';

import type { PushTarget } from './transport.ts';

export const PUSH_SUBSCRIPTIONS = 'push_subscriptions';

/**
 * A browser's push subscription (TASK 07 §5). `alert`: a device of the owner (or the Head of
 * Operations) for the alerts of the boxes its account reads, bound to the device and not to the
 * session (SR-101, D-401). The other kind, `session`, is a person's own news (SR-074):
 * `person-devices.ts`.
 */
export interface PushSubscriptionRecord extends PushTarget {
  _id: ObjectId;
  kind: 'alert';
  accountId: string;
  deviceId: string;
  /** The browser and system in a few words (D-535 rule 4); none on one turned on before that. */
  browser?: string;
  boxes: AlertBox[];
  createdAt: Date;
  updatedAt: Date;
  /** The daily test push (SR-101): when it went last, and whether the push service took it. */
  lastTestAt?: Date;
  lastTestOk?: boolean;
  /**
   * The daily test pushes of the last days, the oldest first and at most `TEST_DAYS_KEPT`: the IST
   * day each went and whether the push service took it, for the Ops page's "Last 7 days" (D-526).
   */
  testDays?: TestDay[];
}

/** A day's test push of one device (D-526): `day` is the IST day it went. */
export interface TestDay {
  day: string;
  ok: boolean;
}

/** The days of daily test pushes a device keeps (D-526): the card's 7, and one more for a late day. */
export const TEST_DAYS_KEPT = 8;

export const pushSubscriptionsCollection = defineCollection({
  name: PUSH_SUBSCRIPTIONS,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: ['kind', 'accountId', 'deviceId', 'endpoint', 'p256dh', 'auth', 'createdAt'],
    properties: {
      kind: { enum: ['alert', 'session'] },
      accountId: { bsonType: 'string' },
      deviceId: { bsonType: 'string' },
      sessionId: { bsonType: 'string' },
      browser: { bsonType: 'string', maxLength: 64 },
      boxes: { bsonType: 'array', items: { enum: [...ALERT_BOXES] } },
      endpoint: { bsonType: 'string', maxLength: 1024 },
      p256dh: { bsonType: 'string' },
      auth: { bsonType: 'string' },
      createdAt: { bsonType: 'date' },
      expireAt: { bsonType: 'date' },
    },
  },
  indexes: [
    // One subscription of a kind for each device of an account: subscribing again replaces it.
    { name: 'kind_accountId_deviceId', key: { kind: 1, accountId: 1, deviceId: 1 }, unique: true },
    // The devices of a box, for an alert's push.
    { name: 'kind_boxes', key: { kind: 1, boxes: 1 } },
    // A browser is of one person at a time (SR-074).
    {
      name: 'sessionEndpoint',
      key: { endpoint: 1 },
      unique: true,
      partialFilterExpression: { kind: 'session' },
    },
    // The subscription of a session that signs out.
    {
      name: 'sessionId',
      key: { sessionId: 1 },
      partialFilterExpression: { kind: 'session' },
    },
    { name: 'expireAt_ttl', key: { expireAt: 1 }, expireAfterSeconds: 0 },
  ],
  // A person's goes with its session, at the latest by its `expireAt`. An alert device has none: it
  // stays until "alerts off" on the device, a 404 or 410, its removal or the account's delete (D-401).
  expiry: { ttlIndex: 'expireAt_ttl' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection(PUSH_SUBSCRIPTIONS)
        .deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

/** A device, as the alert device route shows it. */
export interface AlertDevice {
  boxes: AlertBox[];
  createdAt: Date;
  lastTestAt?: Date;
  lastTestOk?: boolean;
}

export interface AlertDevicesOptions {
  db: Db;
  clock: Clock;
  /** Told of a box that no device gets the alerts of any more (SR-101): a grave alert. */
  onLost: (box: AlertBox) => Promise<void>;
}

/** The owner's alert devices (SR-101, D-401): one subscription for each device of an account. */
export function createAlertDevices({ db, clock, onLost }: AlertDevicesOptions) {
  const subscriptions = db.collection<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS);
  const opts = { maxTimeMS: QUERY_MAX_TIME_MS };

  // A box that had a device and now has none: the alert of a lost subscription.
  async function checkLost(boxes: readonly AlertBox[]): Promise<void> {
    for (const box of boxes) {
      const left = await subscriptions.countDocuments(
        { kind: 'alert', boxes: box },
        { ...opts, limit: 1 },
      );
      if (left === 0) await onLost(box);
    }
  }

  return {
    /** Tells of each of these boxes that has no device left (a removal in its own transaction). */
    checkLost,

    async get(accountId: string, deviceId: string): Promise<AlertDevice | undefined> {
      const found = await subscriptions.findOne({ kind: 'alert', accountId, deviceId }, opts);
      if (found === null) return undefined;
      return {
        boxes: found.boxes,
        createdAt: found.createdAt,
        ...(found.lastTestAt === undefined ? {} : { lastTestAt: found.lastTestAt }),
        ...(found.lastTestOk === undefined ? {} : { lastTestOk: found.lastTestOk }),
      };
    },

    /** This device gets the alerts of `boxes`; a subscription it had before is replaced. */
    async subscribe(
      device: {
        accountId: string;
        deviceId: string;
        browser: string;
        boxes: AlertBox[];
      } & PushTarget,
    ): Promise<void> {
      const now = clock.now();
      const before = await subscriptions.findOneAndUpdate(
        { kind: 'alert', accountId: device.accountId, deviceId: device.deviceId },
        {
          $set: {
            browser: device.browser,
            boxes: device.boxes,
            endpoint: device.endpoint,
            p256dh: device.p256dh,
            auth: device.auth,
            updatedAt: now,
          },
          // A device subscribed again starts its test pushes again, the days' too (D-526).
          $unset: { lastTestAt: '', lastTestOk: '', testDays: '' },
          $setOnInsert: { createdAt: now },
        },
        { ...opts, upsert: true, returnDocument: 'before' },
      );
      if (before !== null)
        await checkLost(before.boxes.filter((box) => !device.boxes.includes(box)));
    },

    /** "Alerts off on this device": its subscription goes. */
    async unsubscribe(accountId: string, deviceId: string): Promise<void> {
      const removed = await subscriptions.findOneAndDelete(
        { kind: 'alert', accountId, deviceId },
        opts,
      );
      if (removed !== null) await checkLost(removed.boxes);
    },

    /** A subscription the push service says is gone (404 or 410, SR-074). */
    async removeGone(id: ObjectId): Promise<void> {
      const removed = await subscriptions.findOneAndDelete({ _id: id }, opts);
      if (removed !== null) await checkLost(removed.boxes);
    },

    /** The devices of a box. A few at most: the owner's and the Head of Operations' devices. */
    forBox(box: AlertBox): Promise<PushSubscriptionRecord[]> {
      return subscriptions
        .find({ kind: 'alert', boxes: box }, { ...opts, sort: { _id: 1 } })
        .toArray();
    },

    /** The subscription of one device of an account, for its test push now (D-508). */
    find(accountId: string, deviceId: string): Promise<PushSubscriptionRecord | null> {
      return subscriptions.findOne({ kind: 'alert', accountId, deviceId }, opts);
    },

    /** Every alert device, for the daily test push. */
    all(): Promise<PushSubscriptionRecord[]> {
      return subscriptions.find({ kind: 'alert' }, { ...opts, sort: { _id: 1 } }).toArray();
    },

    /** A test push and whether it went; the daily one keeps its IST `day` too (D-526). */
    async recordTest(id: ObjectId, ok: boolean, day?: string): Promise<void> {
      await subscriptions.updateOne(
        { _id: id },
        {
          $set: { lastTestAt: clock.now(), lastTestOk: ok },
          ...(day === undefined
            ? {}
            : { $push: { testDays: { $each: [{ day, ok }], $slice: -TEST_DAYS_KEPT } } }),
        },
        opts,
      );
    },
  };
}

export type AlertDevices = ReturnType<typeof createAlertDevices>;
