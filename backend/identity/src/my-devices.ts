import type { Outbox } from '@beautinique/backend-events';
import { timeOf, withTransaction } from '@beautinique/backend-mongo';
import { NO_BROWSER } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import type { App } from '@beautinique/shared-contracts';
import { ObjectId, type Db, type MongoClient } from 'mongodb';

import { appendAudit, type ChangeContext } from './audit-trail.ts';
import { endSignInsOf, SESSIONS, type SessionRecord, type Sessions } from './sessions.ts';

/** One live session of an account, as "My devices" shows it. */
export interface DeviceSession {
  id: string;
  app: App;
  browser: string;
  /** The session that asks: "This device" (D-535 rule 2). */
  current: boolean;
  signedInAt: Date;
  lastActiveAt: Date;
  /** The session's last moment. */
  endsAt: Date;
}

/** Whose sessions: the signed-in account, and the session that asks. */
export interface DeviceOwner {
  accountId: string;
  sessionId: string;
}

export interface MyDevicesDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  sessions: Sessions;
  outbox: Outbox;
}

export interface MyDevices {
  /** The account's live sessions in every app: the one that asks first, then the last used. */
  list(owner: DeviceOwner): Promise<DeviceSession[]>;
  /**
   * Signs out another session of the account, with its audit event. `false` when the account has
   * no such other session; one that has ended already is `true`, and changes nothing.
   */
  end(owner: DeviceOwner, sessionId: string, context: ChangeContext): Promise<boolean>;
  /**
   * Signs out every session of the account but the one that asks, and ends its sign-ins under way:
   * how many sessions ended.
   */
  endOthers(owner: DeviceOwner, context: ChangeContext): Promise<number>;
}

const idOf = (id: string): ObjectId | undefined =>
  ObjectId.isValid(id) && id.length === 24 ? new ObjectId(id) : undefined;

/**
 * "My devices" (D-533, D-535, SR-028): the live sessions of one account, whatever the app, and
 * signing out the others. The ended ones say why, so the device that lost its session tells its
 * user at the next refresh (`endedElsewhere`).
 */
export function createMyDevices(deps: MyDevicesDeps): MyDevices {
  const { client, db, clock, sessions, outbox } = deps;
  const records = db.collection<SessionRecord>(SESSIONS);
  const liveOf = (accountId: string, now: Date) => ({
    accountId,
    endedAt: null,
    expiresAt: { $gt: now },
  });

  return Object.freeze({
    async list({ accountId, sessionId }: DeviceOwner) {
      // By the account's index: one person's own sessions, one for each browser and app.
      const live = await records
        .find(liveOf(accountId, clock.now()), {
          projection: { app: 1, browser: 1, createdAt: 1, lastActiveAt: 1, maxUntil: 1 },
          ...timeOf(),
        })
        .toArray();
      return live
        .map((record) => ({
          id: record._id.toHexString(),
          app: record.app,
          browser: record.browser ?? NO_BROWSER,
          current: record._id.toHexString() === sessionId,
          signedInAt: record.createdAt,
          lastActiveAt: record.lastActiveAt,
          endsAt: record.maxUntil,
        }))
        .sort(
          (a, b) =>
            Number(b.current) - Number(a.current) ||
            b.lastActiveAt.getTime() - a.lastActiveAt.getTime(),
        );
    },

    async end({ accountId, sessionId }: DeviceOwner, targetId: string, context: ChangeContext) {
      const _id = idOf(targetId);
      // Its own session is ended by its sign-out, which clears its cookies too.
      if (_id === undefined || targetId === sessionId) return false;
      const found = await withTransaction(
        client,
        async (session) => {
          const now = clock.now();
          const ended = await records.findOneAndUpdate(
            { _id, ...liveOf(accountId, now) },
            { $set: { endedAt: now, endReason: 'otherDevice' } },
            { session, projection: { app: 1, browser: 1 } },
          );
          if (ended === null) {
            const over = await records.findOne(
              { _id, accountId },
              { session, projection: { _id: 1 } },
            );
            return over !== null;
          }
          await appendAudit(outbox, db, session, {
            name: 'session.ended',
            target: { type: 'session', id: targetId },
            version: 0,
            before: { app: ended.app, browser: ended.browser ?? NO_BROWSER },
            after: null,
            context,
          });
          return true;
        },
        { clock },
      );
      // The cache hears of it once it has committed (D-492).
      if (found) await sessions.forgetSessions([targetId]);
      return found;
    },

    async endOthers({ accountId, sessionId }: DeviceOwner, context: ChangeContext) {
      const keep = idOf(sessionId);
      const count = await withTransaction(
        client,
        async (session) => {
          await endSignInsOf(db, [accountId], session);
          const now = clock.now();
          const ended = await records.updateMany(
            { ...liveOf(accountId, now), ...(keep === undefined ? {} : { _id: { $ne: keep } }) },
            { $set: { endedAt: now, endReason: 'otherDevice' } },
            { session },
          );
          // With no other session there is nothing to tell audit of.
          if (ended.modifiedCount > 0) {
            await appendAudit(outbox, db, session, {
              name: 'sessions.endedOthers',
              target: { type: 'account', id: accountId },
              version: 0,
              before: null,
              after: { count: ended.modifiedCount },
              context,
            });
          }
          return ended.modifiedCount;
        },
        { clock },
      );
      if (count > 0) await sessions.forgetAccounts([accountId]);
      return count;
    },
  });
}
