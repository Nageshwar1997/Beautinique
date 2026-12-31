import { defineCollection, timeOf } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { ObjectId, type ClientSession, type Db } from 'mongodb';

import { ACCOUNT_FAMILIES, type AccountFamily, type AccountRecord } from './accounts.ts';

export const CLOSED_ACCOUNTS = 'closed_accounts';
export const CLOSED_EMAILS = 'closed_emails';

/** How long the last email of a closed account can still find its way: notify tries no longer. */
export const CLOSED_EMAIL_DAYS = 7;
const DAY_MS = 86_400_000;

/** An account that is gone: only its id, so nothing here says whose it was. */
export interface ClosedAccountRecord {
  _id: ObjectId;
  family: AccountFamily;
  closedAt: Date;
}

/**
 * The accounts that were closed (docs/ARCHITECTURE.md §10.3 rule 10): their ids alone, so that a
 * restore of an older backup can delete them again.
 */
export const closedAccountsCollection = defineCollection({
  name: CLOSED_ACCOUNTS,
  retention: 'ref',
  schema: {
    bsonType: 'object',
    required: ['_id', 'family', 'closedAt'],
    properties: {
      _id: { bsonType: 'objectId' },
      family: { enum: [...ACCOUNT_FAMILIES] },
      closedAt: { bsonType: 'date' },
    },
  },
  indexes: [],
  expiry: {
    never:
      'An id with nothing about a person: after a restore, the deletes are run again from this list.',
  },
  accountDelete: { none: 'It is the list of the deletes themselves: an id and a date.' },
});

/** Where the last email of a closed account goes: the news that it is closed (D-554 rule 13). */
export interface ClosedEmailRecord {
  /** The account's id. */
  _id: ObjectId;
  emailNorm: string;
  eraseAt: Date;
}

export const closedEmailsCollection = defineCollection({
  name: CLOSED_EMAILS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['_id', 'emailNorm', 'eraseAt'],
    properties: {
      _id: { bsonType: 'objectId' },
      emailNorm: { bsonType: 'string', minLength: 3, maxLength: 254 },
      eraseAt: { bsonType: 'date' },
    },
  },
  indexes: [{ name: 'eraseAt_ttl', key: { eraseAt: 1 }, expireAfterSeconds: 0 }],
  expiry: { ttlIndex: 'eraseAt_ttl' },
  accountDelete: {
    none: 'It is made by the delete, for the one email that tells of it, and goes by itself in 7 days.',
  },
});

/** Notes that an account is gone and where its last email goes, in the transaction that deletes it. */
export async function noteClosed(
  db: Db,
  clock: Clock,
  { _id, family, emailNorm }: Pick<AccountRecord, '_id' | 'family' | 'emailNorm'>,
  session: ClientSession,
): Promise<void> {
  const now = clock.now();
  await db
    .collection<ClosedAccountRecord>(CLOSED_ACCOUNTS)
    .insertOne({ _id, family, closedAt: now }, { session });
  await db
    .collection<ClosedEmailRecord>(CLOSED_EMAILS)
    .insertOne(
      { _id, emailNorm, eraseAt: new Date(now.getTime() + CLOSED_EMAIL_DAYS * DAY_MS) },
      { session },
    );
}

/** Where the last email of a closed account goes, for its 7 days; `undefined` for any other. */
export async function closedEmailOf(
  db: Db,
  clock: Clock,
  accountId: string,
): Promise<string | undefined> {
  // The TTL index removes one a little later than its time.
  const found = await db
    .collection<ClosedEmailRecord>(CLOSED_EMAILS)
    .findOne(
      { _id: ObjectId.createFromHexString(accountId), eraseAt: { $gt: clock.now() } },
      timeOf(),
    );
  return found?.emailNorm;
}
