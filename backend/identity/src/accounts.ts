import { defineCollection, timeOf } from '@beautinique/backend-mongo';
import { conflict } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { STAFF_APPS, type App } from '@beautinique/shared-contracts';
import { MongoServerError, ObjectId, type ClientSession, type Db } from 'mongodb';

import { entryAllows, type AllowlistRule } from './allowlist-match.ts';
import { partsOf } from './email.ts';

export const ACCOUNTS = 'accounts';

/** Each family of apps has its own account; one email may have one of each (D-304). */
export const ACCOUNT_FAMILIES = ['customer', 'seller', 'partner', 'creator', 'staff'] as const;
export type AccountFamily = (typeof ACCOUNT_FAMILIES)[number];

export const ACCOUNT_STATUSES = ['active', 'disabled'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export interface AccountRecord {
  _id: ObjectId;
  family: AccountFamily;
  /** The email's one form (SR-092): what the account is found by, and where its emails go. */
  emailNorm: string;
  personId: ObjectId;
  status: AccountStatus;
  createdAt: Date;
}

const STAFF: ReadonlySet<App> = new Set(STAFF_APPS);

/** The family of an app's accounts (D-304): the staff's apps share one. */
export function familyOf(app: App): AccountFamily {
  if (STAFF.has(app)) return 'staff';
  if (app === 'delivery') return 'partner';
  return app as Exclude<App, (typeof STAFF_APPS)[number] | 'delivery'>;
}

/** The accounts (D-304): one per email and family. */
export const accountsCollection = defineCollection({
  name: ACCOUNTS,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: ['family', 'emailNorm', 'personId', 'status', 'createdAt'],
    properties: {
      family: { enum: [...ACCOUNT_FAMILIES] },
      emailNorm: { bsonType: 'string', minLength: 3, maxLength: 254 },
      personId: { bsonType: 'objectId' },
      status: { enum: [...ACCOUNT_STATUSES] },
      createdAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'emailNorm_family_unique', key: { emailNorm: 1, family: 1 }, unique: true },
    { name: 'personId', key: { personId: 1 } },
  ],
  expiry: { job: 'The account delete (TASK 08 ST-9) removes the account; it never expires.' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db.collection(ACCOUNTS).deleteOne({ _id: accountId }, { session });
    },
  },
});

export interface NewAccount {
  family: AccountFamily;
  emailNorm: string;
  personId: ObjectId;
}

export interface Accounts {
  /** A new active account; one that the email and family already have is a 409. */
  create(account: NewAccount, session?: ClientSession): Promise<AccountRecord>;
  byEmail(emailNorm: string, family: AccountFamily): Promise<AccountRecord | undefined>;
  byId(accountId: string): Promise<AccountRecord | undefined>;
  /** Where the account's emails go (notify's resolver): `undefined` when there is no such account. */
  emailOf(accountId: string): Promise<string | undefined>;
  /** The accounts, of every family, whose email the allowlist entry lets in (SR-018). */
  letInBy(
    rule: AllowlistRule,
    session?: ClientSession,
  ): Promise<{ accountId: string; emailNorm: string }[]>;
}

// A text as it reads, in a regular expression.
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const DUPLICATE_KEY = 11000;

export function createAccounts(db: Db, clock: Clock): Accounts {
  const accounts = db.collection<AccountRecord>(ACCOUNTS);
  const byId = async (accountId: string) =>
    ObjectId.isValid(accountId) && accountId.length === 24
      ? ((await accounts.findOne({ _id: new ObjectId(accountId) }, timeOf())) ?? undefined)
      : undefined;
  return Object.freeze({
    async create(account: NewAccount, session?: ClientSession) {
      const record: AccountRecord = {
        _id: new ObjectId(),
        ...account,
        status: 'active',
        createdAt: clock.now(),
      };
      try {
        await accounts.insertOne(record, session === undefined ? {} : { session });
      } catch (error) {
        if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) throw conflict();
        throw error;
      }
      return record;
    },
    async byEmail(emailNorm: string, family: AccountFamily) {
      return (await accounts.findOne({ emailNorm, family }, timeOf())) ?? undefined;
    },
    byId,
    async emailOf(accountId: string) {
      return (await byId(accountId))?.emailNorm;
    },
    async letInBy(rule: AllowlistRule, session?: ClientSession) {
      // An alias starts with its base's mailbox and a `+`: the index finds that start, the rule the rest.
      const filter =
        rule.kind === 'exact'
          ? { emailNorm: rule.emailNorm }
          : {
              $or: [
                { emailNorm: rule.emailNorm },
                { emailNorm: { $regex: `^${literal(partsOf(rule.emailNorm).local)}\\+` } },
              ],
            };
      const found = await accounts
        .find(filter, session === undefined ? {} : { session })
        .project<{ _id: ObjectId; emailNorm: string }>({ emailNorm: 1 })
        .toArray();
      return found
        .filter((account) => entryAllows(rule, account.emailNorm))
        .map((account) => ({ accountId: account._id.toHexString(), emailNorm: account.emailNorm }));
    },
  });
}
