import type { Outbox } from '@beautinique/backend-events';
import { withTransaction } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { ObjectId, type Db, type MongoClient } from 'mongodb';

import { appendAudit, type ChangeContext } from './audit-trail.ts';
import type { NotifyClient } from './authenticator-flows.ts';
import { endSignInsOf, SESSIONS, type SessionRecord, type Sessions } from './sessions.ts';

export interface EndAllDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  sessions: Sessions;
  outbox: Outbox;
  notify?: NotifyClient;
}

export interface EndAll {
  /**
   * Ends every live session of every family but the caller's own (SR-009, D-521), and every sign-in
   * under way: in one transaction with its audit event and the sessions' count; then the cache, and
   * the owner's alert. A session opened after the call stays. Answers how many sessions ended.
   */
  endAllBut(keepSessionId: string, context: ChangeContext): Promise<number>;
}

/** "End all sessions" of Master's page (SR-009, SR-084, D-521). */
export function createEndAll(deps: EndAllDeps): EndAll {
  const { client, db, clock, sessions, outbox, notify } = deps;
  const records = db.collection<SessionRecord>(SESSIONS);
  return Object.freeze({
    async endAllBut(keepSessionId: string, context: ChangeContext) {
      const keep =
        ObjectId.isValid(keepSessionId) && keepSessionId.length === 24
          ? new ObjectId(keepSessionId)
          : null;
      const accounts = await withTransaction(
        client,
        async (session) => {
          await endSignInsOf(db, 'all', session);
          const now = clock.now();
          // A rare act of the owner: it reads every live session once, so it needs no index of
          // its own. One opened after it began is not in this read, and stays.
          const live = await records
            .find(
              {
                endedAt: null,
                expiresAt: { $gt: now },
                createdAt: { $lte: now },
                ...(keep === null ? {} : { _id: { $ne: keep } }),
              },
              { session, projection: { _id: 1, accountId: 1 } },
            )
            .toArray();
          if (live.length > 0) {
            await records.updateMany(
              { _id: { $in: live.map((record) => record._id) }, endedAt: null },
              { $set: { endedAt: now, endReason: 'endAll' } },
              { session },
            );
          }
          await appendAudit(outbox, db, session, {
            name: 'sessions.endedAll',
            target: { type: 'sessions', id: 'all' },
            version: 0,
            before: null,
            after: { count: live.length },
            context,
          });
          return live.map((record) => record.accountId);
        },
        { clock },
      );
      // The sessions ended in the transaction; the cache hears of it once it has committed (D-492).
      await sessions.forgetAccounts([...new Set(accounts)]);
      await notify?.raiseAlert(
        {
          kind: 'identity.sessions.endedAll',
          service: 'identity',
          key: context.requestId,
          details: { count: accounts.length },
        },
        { actor: undefined, requestId: context.requestId },
      );
      return accounts.length;
    },
  });
}
