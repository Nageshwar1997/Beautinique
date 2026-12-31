import { defineCollection, timeOf } from '@beautinique/backend-mongo';
import { conflict } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { PERSON_NAME, STAFF_APPS, type App } from '@beautinique/shared-contracts';
import { MongoServerError, ObjectId, type ClientSession, type Db } from 'mongodb';

import { entryAllows, type AllowlistRule } from './allowlist-match.ts';
import { mailboxKeyOf, partsOf } from './email.ts';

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
  /**
   * The person's name, for the lists of the staff (D-545 rule 6) and of the sellers (D-551 rule 5);
   * none on an older account.
   */
  name?: string;
  status: AccountStatus;
  createdAt: Date;
  /** How often it had to stay as it was for a role that was given to it (`isKept`). */
  kept?: number;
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
      name: { bsonType: 'string', minLength: PERSON_NAME.min, maxLength: PERSON_NAME.max },
      status: { enum: [...ACCOUNT_STATUSES] },
      createdAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'emailNorm_family_unique', key: { emailNorm: 1, family: 1 }, unique: true },
    { name: 'personId', key: { personId: 1 } },
    // The lists of the staff and of the sellers, the newest first (D-545, D-551).
    { name: 'family__id', key: { family: 1, _id: -1 } },
  ],
  expiry: { job: 'Its closing (./closing.ts) removes the account; it never expires.' },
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
  name?: string;
}

/** Which accounts of a family a page of a list has. */
export interface AccountsQuery {
  family: AccountFamily;
  /** A part of a name or of an email, in any case. */
  find?: string | undefined;
  /** Only these accounts: those of a role. */
  among?: readonly string[] | undefined;
  /** Those before this one: the last of the page before. */
  before?: string | undefined;
  limit: number;
}

export interface Accounts {
  /** A new active account; one that the email and family already have is a 409. */
  create(account: NewAccount, session?: ClientSession): Promise<AccountRecord>;
  byEmail(emailNorm: string, family: AccountFamily): Promise<AccountRecord | undefined>;
  byId(accountId: string): Promise<AccountRecord | undefined>;
  /** These accounts, by their ids: one that is not there is left out. */
  byIds(accountIds: readonly string[]): Promise<ReadonlyMap<string, AccountRecord>>;
  /** The accounts of a person in a family, by their ids: one for each of their emails (D-017). */
  idsOfPerson(personId: string, family: AccountFamily): Promise<string[]>;
  /** The names of these accounts, by their ids; `null` for one from before names were asked for. */
  namesOf(accountIds: readonly string[]): Promise<ReadonlyMap<string, string | null>>;
  /** Where the account's emails go (notify's resolver): `undefined` when there is no such account. */
  emailOf(accountId: string): Promise<string | undefined>;
  /** The accounts, of every family, whose email the allowlist entry lets in (SR-018). */
  letInBy(
    rule: AllowlistRule,
    session?: ClientSession,
  ): Promise<{ accountId: string; emailNorm: string }[]>;
  /** The accounts of a page, the newest first. */
  page(query: AccountsQuery): Promise<AccountRecord[]>;
  /**
   * Whether the account is there, and stays until the transaction commits: of its closing at the
   * same moment, one waits for the other.
   */
  isKept(accountId: string, session: ClientSession): Promise<boolean>;
  /** The person of an email's inbox (SR-092): that of an account it has already, or a new one. */
  personOf(emailNorm: string, session: ClientSession): Promise<ObjectId>;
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
  // The accounts of an entry's emails: an alias starts with its base's mailbox and a `+`, so the
  // index finds that start, and the rule the rest.
  const byRule = (rule: AllowlistRule) =>
    rule.kind === 'exact'
      ? { emailNorm: rule.emailNorm }
      : {
          $or: [
            { emailNorm: rule.emailNorm },
            { emailNorm: { $regex: `^${literal(partsOf(rule.emailNorm).local)}\\+` } },
          ],
        };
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
    async byIds(accountIds: readonly string[]) {
      const found = await accounts
        .find({ _id: { $in: accountIds.map((id) => new ObjectId(id)) } }, timeOf())
        .toArray();
      return new Map(found.map((account) => [account._id.toHexString(), account]));
    },
    async idsOfPerson(personId: string, family: AccountFamily) {
      if (!ObjectId.isValid(personId) || personId.length !== 24) return [];
      const found = await accounts
        .find({ personId: new ObjectId(personId), family }, timeOf())
        .project<Pick<AccountRecord, '_id'>>({ _id: 1 })
        .toArray();
      return found.map(({ _id }) => _id.toHexString());
    },
    async namesOf(accountIds: readonly string[]) {
      const found = await accounts
        .find({ _id: { $in: accountIds.map((id) => new ObjectId(id)) } }, timeOf())
        .project<Pick<AccountRecord, '_id' | 'name'>>({ name: 1 })
        .toArray();
      return new Map(found.map(({ _id, name }) => [_id.toHexString(), name ?? null]));
    },
    async emailOf(accountId: string) {
      return (await byId(accountId))?.emailNorm;
    },
    async letInBy(rule: AllowlistRule, session?: ClientSession) {
      const found = await accounts
        .find(byRule(rule), session === undefined ? {} : { session })
        .project<{ _id: ObjectId; emailNorm: string }>({ emailNorm: 1 })
        .toArray();
      return found
        .filter((account) => entryAllows(rule, account.emailNorm))
        .map((account) => ({ accountId: account._id.toHexString(), emailNorm: account.emailNorm }));
    },
    async page({ family, find, among, before, limit }: AccountsQuery) {
      const like = find === undefined ? undefined : { $regex: literal(find), $options: 'i' };
      return accounts
        .find(
          {
            family,
            ...(before === undefined ? {} : { _id: { $lt: new ObjectId(before) } }),
            ...(among === undefined
              ? {}
              : { $and: [{ _id: { $in: among.map((id) => new ObjectId(id)) } }] }),
            ...(like === undefined ? {} : { $or: [{ emailNorm: like }, { name: like }] }),
          },
          timeOf(),
        )
        .sort({ _id: -1 })
        .limit(limit)
        .toArray();
    },
    async isKept(accountId: string, session: ClientSession) {
      const kept = await accounts.updateOne(
        { _id: new ObjectId(accountId) },
        { $inc: { kept: 1 } },
        { session },
      );
      return kept.matchedCount === 1;
    },
    async personOf(emailNorm: string, session: ClientSession) {
      const inbox: AllowlistRule = { emailNorm: mailboxKeyOf(emailNorm), kind: 'aliases' };
      const found = await accounts.find(byRule(inbox), { session }).sort({ _id: 1 }).toArray();
      const same = found.find((account) => entryAllows(inbox, account.emailNorm));
      return same?.personId ?? new ObjectId();
    },
  });
}
