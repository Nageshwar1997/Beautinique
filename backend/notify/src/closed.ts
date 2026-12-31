import { createSealer, type SealingKey } from '@beautinique/backend-crypto';
import { createHold } from '@beautinique/backend-crypto/mongo';
import { onEvent, type EventHandler } from '@beautinique/backend-events';
import type { Clock } from '@beautinique/shared-clock';
import { accountErasedEvent, legalHoldEnd } from '@beautinique/shared-contracts';
import { ObjectId, type Db } from 'mongodb';

import { notifyCollections } from './collections.ts';
import type { QueuedEmails } from './email/queued.ts';
import { INBOX, INBOX_READS } from './inbox/records.ts';
import { PUSH_SUBSCRIPTIONS } from './push/subscriptions.ts';
import { accountClosedEmailTemplate } from './templates/account-closed.ts';

/**
 * What of an account the legal hold keeps, sealed (docs/ARCHITECTURE.md §10.3 rule 4), with the
 * fields that no copy has: what it was told, and which browsers it had. The address and the keys of
 * a browser's pushes prove nothing, and with them anyone could push to it.
 */
export const HELD_COLLECTIONS: ReadonlyMap<string, readonly string[]> = new Map([
  [INBOX, []],
  [PUSH_SUBSCRIPTIONS, ['endpoint', 'p256dh', 'auth']],
]);

/** What goes with the account and is in no copy, and why. */
export const NOT_HELD: ReadonlyMap<string, string> = new Map([
  [INBOX_READS, 'Only which items of a box a reader opened; the items themselves are of no one.'],
]);

/**
 * An account closed for good (D-554 rule 12): a sealed copy of its inbox and its browsers, then
 * everything of it deleted, and one email that says so, all in the event's transaction. Identity
 * knows the address for a few days more, and the ticker sends the email.
 */
export function accountClosedHandler({
  db,
  clock,
  holdKey,
  addEmail,
}: {
  db: Db;
  clock: Clock;
  /** The public key that the copies are sealed with: nothing here can open one (SR-097). */
  holdKey: SealingKey;
  addEmail: QueuedEmails['add'];
}): EventHandler {
  const hold = createHold({
    sealer: createSealer({ service: 'notify', key: holdKey }),
    collections: notifyCollections,
    clock,
  });
  return onEvent(accountErasedEvent, async ({ data, occurredAt }, { session }) => {
    const { accountId, app, why } = data;
    const _id = new ObjectId(accountId);
    const eraseAt = legalHoldEnd(new Date(occurredAt));
    for (const [collection, leaveOut] of HELD_COLLECTIONS) {
      await hold.holdFound(db, session, {
        collection,
        filter: { accountId },
        accountId: _id,
        leaveOut,
        eraseAt,
      });
    }
    for (const { accountDelete } of notifyCollections.specs.values()) {
      if ('run' in accountDelete) await accountDelete.run({ db, session, accountId: _id });
    }
    await addEmail(
      {
        line: 'other',
        template: accountClosedEmailTemplate.id,
        app,
        recipient: { kind: 'account', accountId },
        params: { app, why, at: occurredAt },
      },
      session,
    );
  });
}
