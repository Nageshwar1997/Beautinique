import {
  createInbox,
  onEvent,
  type Alert,
  type EventsLogger,
  type Inbox,
  type Outbox,
} from '@beautinique/backend-events';
import type { Clock } from '@beautinique/shared-clock';
import { sellerStatusChangedEvent } from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';

import { appendAudit } from './audit-trail.ts';
import { ACCOUNT_OWNER_ROLE } from './grant-records.ts';
import type { Grants } from './grants.ts';
import type { Sessions } from './sessions.ts';

export interface SellerOwnerDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  grants: Pick<Grants, 'giveOwner'>;
  sessions: Pick<Sessions, 'forgetAccounts'>;
  outbox: Outbox;
  logger: EventsLogger;
  alert: Alert;
}

/**
 * Identity's inbox of the other services' events: an approved application makes its account the
 * Account Owner of the new store (D-553 rule 7), once, however often the news comes. Its session has
 * the role from its next request: the cache hears of it after the commit.
 */
export function createSellerOwnerInbox(deps: SellerOwnerDeps): Inbox {
  const { client, db, clock, grants, sessions, outbox, logger, alert } = deps;
  const inbox = createInbox({
    subscriber: 'identity',
    client,
    db,
    clock,
    logger,
    alert,
    handlers: [
      onEvent(sellerStatusChangedEvent, async ({ correlationId, data }, { session }) => {
        const { accountId, sellerId, status } = data;
        if (status !== 'approved' || sellerId === null) return;
        if (!(await grants.giveOwner(accountId, sellerId, session))) return;
        await appendAudit(outbox, db, session, {
          name: 'grant.given',
          target: { type: 'account', id: accountId },
          version: 0,
          before: null,
          after: { role: ACCOUNT_OWNER_ROLE, place: `seller:${sellerId}` },
          // Who approved the seller is in catalog's own entry, under the same request.
          context: { actor: null, requestId: correlationId, ip: null, browser: null },
          system: 'identity',
        });
      }),
    ],
  });
  return {
    subscriber: inbox.subscriber,
    takes: inbox.takes,
    async receive(request) {
      const status = await inbox.receive(request);
      if (status === 'delivered') {
        const { data } = sellerStatusChangedEvent.schema.parse(JSON.parse(request.payload));
        if (data.status === 'approved') await sessions.forgetAccounts([data.accountId]);
      }
      return status;
    },
  };
}
