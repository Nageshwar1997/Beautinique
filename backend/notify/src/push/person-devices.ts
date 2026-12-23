// The browsers a person gets their own news on (TASK 07 §3.3, SR-074, D-541 rule 2): a subscription is
// of an account and of the session it was turned on in. It ends with that session: the sign-out
// takes it away, and before every push identity is asked which sessions are still live, so a browser
// never gets the news of someone who signed out of it, whatever ended the session.
import { isDuplicateKey, QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import type { Db, ObjectId } from 'mongodb';

import { PUSH_SUBSCRIPTIONS } from './subscriptions.ts';
import type { PushTarget } from './transport.ts';

/** A customer's session lasts 90 days at most (D-181): its subscription is never of use after that. */
export const PERSON_PUSH_DAYS = 90;
const DAY_MS = 24 * 60 * 60_000;
/** The most browsers of one account that a push goes to, the newest first. */
export const PERSON_BROWSERS_MAX = 50;

/** A browser of a person, for the news of their own account. */
export interface PersonPushRecord extends PushTarget {
  _id: ObjectId;
  kind: 'session';
  accountId: string;
  deviceId: string;
  sessionId: string;
  createdAt: Date;
  updatedAt: Date;
  /** The TTL's: `PERSON_PUSH_DAYS` from when it was turned on. */
  expireAt: Date;
}

/** Whose browser asks: the session's own ids, never ones the client sends. */
export interface PersonDevice {
  accountId: string;
  deviceId: string;
  sessionId: string;
}

export interface PersonDevicesOptions {
  db: Db;
  clock: Clock;
  /** Which of these sessions are still live: identity's answer, asked before each push. */
  liveSessions: (sessionIds: readonly string[]) => Promise<readonly string[]>;
}

export function createPersonDevices({ db, clock, liveSessions }: PersonDevicesOptions) {
  const subscriptions = db.collection<PersonPushRecord>(PUSH_SUBSCRIPTIONS);
  const opts = { maxTimeMS: QUERY_MAX_TIME_MS };

  return {
    /** Whether this session's browser gets the news. */
    async isOn({ accountId, sessionId }: PersonDevice): Promise<boolean> {
      const found = await subscriptions.findOne(
        { kind: 'session', sessionId, accountId },
        { ...opts, projection: { _id: 1 } },
      );
      return found !== null;
    },

    /**
     * This browser gets the news of this account from now on. A browser is of one person at a time:
     * whoever had it before no longer does (SR-074).
     */
    async subscribe(device: PersonDevice, target: PushTarget): Promise<void> {
      const { accountId, deviceId, sessionId } = device;
      const now = clock.now();
      const write = async () => {
        await subscriptions.deleteMany(
          {
            kind: 'session',
            endpoint: target.endpoint,
            $or: [{ accountId: { $ne: accountId } }, { deviceId: { $ne: deviceId } }],
          },
          opts,
        );
        await subscriptions.updateOne(
          { kind: 'session', accountId, deviceId },
          {
            $set: {
              sessionId,
              endpoint: target.endpoint,
              p256dh: target.p256dh,
              auth: target.auth,
              updatedAt: now,
              expireAt: new Date(now.getTime() + PERSON_PUSH_DAYS * DAY_MS),
            },
            $setOnInsert: { createdAt: now },
          },
          { ...opts, upsert: true },
        );
      };
      try {
        await write();
      } catch (thrown) {
        // The same browser asked twice at once, and the other one wrote it first.
        if (!isDuplicateKey(thrown)) throw thrown;
        await write();
      }
    },

    async unsubscribe({ accountId, deviceId }: PersonDevice): Promise<void> {
      await subscriptions.deleteOne({ kind: 'session', accountId, deviceId }, opts);
    },

    /** The session signed out: its browser gets nothing more. */
    async forget(sessionId: string): Promise<void> {
      await subscriptions.deleteMany({ kind: 'session', sessionId }, opts);
    },

    /** A subscription the push service says is gone (404 or 410, SR-074). */
    async removeGone(id: ObjectId): Promise<void> {
      await subscriptions.deleteOne({ _id: id, kind: 'session' }, opts);
    },

    /** An account's browsers whose sessions are live; the others' subscriptions go now. */
    async liveOf(accountId: string): Promise<PersonPushRecord[]> {
      const found = await subscriptions
        .find(
          { kind: 'session', accountId },
          { ...opts, sort: { _id: -1 }, limit: PERSON_BROWSERS_MAX },
        )
        .toArray();
      if (found.length === 0) return [];
      const live = new Set(await liveSessions(found.map((record) => record.sessionId)));
      const over = found.filter((record) => !live.has(record.sessionId));
      if (over.length > 0) {
        await subscriptions.deleteMany({ _id: { $in: over.map((record) => record._id) } }, opts);
      }
      return found.filter((record) => live.has(record.sessionId));
    },
  };
}

export type PersonDevices = ReturnType<typeof createPersonDevices>;
