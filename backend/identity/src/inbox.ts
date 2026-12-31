import {
  createInbox,
  onEvent,
  type Alert,
  type EventsLogger,
  type Inbox,
  type Outbox,
} from '@beautinique/backend-events';
import type { Clock } from '@beautinique/shared-clock';
import { accountErasedEvent, sellerStatusChangedEvent } from '@beautinique/shared-contracts';
import { ObjectId, type Db, type MongoClient } from 'mongodb';

import type { Accounts } from './accounts.ts';
import { appendAudit } from './audit-trail.ts';
import { identityCollections } from './collections.ts';
import { ACCOUNT_OWNER_ROLE } from './grant-records.ts';
import type { Grants } from './grants.ts';
import type { Sessions } from './sessions.ts';

export interface IdentityInboxDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  accounts: Pick<Accounts, 'isKept'>;
  grants: Pick<Grants, 'giveOwner'>;
  sessions: Pick<Sessions, 'forgetAccounts'>;
  outbox: Outbox;
  logger: EventsLogger;
  alert: Alert;
}

/**
 * Identity's inbox. An approved application makes its account the Account Owner of the new store
 * (D-553 rule 7), once, however often the news comes: its session has the role from its next request.
 * And its own news of a closed account (D-554 rule 12), which the laptop's command writes with no way
 * to the session cache: a sign-in that was under way at that moment is deleted here too. The cache
 * hears of each after its commit.
 */
export function createIdentityInbox(deps: IdentityInboxDeps): Inbox {
  const { client, db, clock, accounts, grants, sessions, outbox, logger, alert } = deps;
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
        // Closed since: catalog closes the store by the same news.
        if (!(await accounts.isKept(accountId, session))) return;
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
      onEvent(accountErasedEvent, async ({ data }, { session }) => {
        const accountId = new ObjectId(data.accountId);
        for (const { accountDelete } of identityCollections.specs.values()) {
          if ('run' in accountDelete) await accountDelete.run({ db, session, accountId });
        }
      }),
    ],
  });
  return {
    subscriber: inbox.subscriber,
    takes: inbox.takes,
    async receive(request) {
      const status = await inbox.receive(request);
      if (status === 'delivered') {
        // Every event it takes is of one account, whose sessions are read again from here on.
        const { data } = JSON.parse(request.payload) as { data: { accountId: string } };
        await sessions.forgetAccounts([data.accountId]);
      }
      return status;
    },
  };
}
