import type { Outbox } from '@beautinique/backend-events';
import { defineCollection, withTransaction } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { ALLOWLIST_KINDS, type AllowlistKind } from '@beautinique/shared-contracts';
import { MongoServerError, ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';

import { allowlistKeysOf, entryAllows, rulesAllow } from './allowlist-match.ts';
import { appendAudit, type ChangeContext } from './audit-trail.ts';
import { allowlistSelf, alreadyAllowlisted } from './errors.ts';

export type { ChangeContext } from './audit-trail.ts';

export const ALLOWLIST = 'allowlist';
/** The most entries a list shows: the owner's emails and the testers', a few dozen (D-133). */
export const ALLOWLIST_MAX = 1_000;

export interface AllowlistEntry {
  _id: ObjectId;
  emailNorm: string;
  kind: AllowlistKind;
  note: string | null;
  /** The account that added it, or `null` for the laptop's command. */
  addedBy: string | null;
  addedAt: Date;
  /** How often it was what still let the signed-in account in when another entry went (D-521). */
  kept?: number;
}

/** The allowlist of the live site (D-133, SR-018): the emails that may have an account. */
export const allowlistCollection = defineCollection({
  name: ALLOWLIST,
  retention: 'ref',
  schema: {
    bsonType: 'object',
    required: ['emailNorm', 'kind', 'note', 'addedBy', 'addedAt'],
    properties: {
      emailNorm: { bsonType: 'string', minLength: 3, maxLength: 254 },
      kind: { enum: [...ALLOWLIST_KINDS] },
      note: { bsonType: ['string', 'null'], maxLength: 120 },
      addedBy: { bsonType: ['string', 'null'] },
      addedAt: { bsonType: 'date' },
      kept: { bsonType: 'int', minimum: 1 },
    },
  },
  indexes: [
    { name: 'emailNorm_unique', key: { emailNorm: 1 }, unique: true },
    { name: 'addedAt__id', key: { addedAt: -1, _id: -1 } },
  ],
  expiry: { never: 'An entry stays until the owner takes it off.' },
  accountDelete: {
    none: 'An entry is an email the owner let in, not an account: it goes only when the owner takes it off.',
  },
});

/** Who changed the allowlist, from where: what its audit entry says (D-486 rule 4). */

export interface NewEntry {
  emailNorm: string;
  kind: AllowlistKind;
  note: string | null;
}

export interface Allowlist {
  /** Every entry, the newest first. */
  list(): Promise<AllowlistEntry[]>;
  /** Adds an entry and its audit event in one transaction; an email already there is a 409. */
  add(entry: NewEntry, context: ChangeContext): Promise<AllowlistEntry>;
  /**
   * Adds an entry and its audit event in a transaction the caller runs (the laptop's Master
   * command, D-488); an email already there stays as it is: `undefined`.
   */
  addWithin(
    session: ClientSession,
    entry: NewEntry,
    context: ChangeContext,
  ): Promise<AllowlistEntry | undefined>;
  /**
   * Takes an entry off, with its audit event: the entry, or `undefined` when there is no such one.
   * With `keepIn`, an entry that lets that email in, and is the only one, is a 409, and nothing
   * changes: the signed-in account never locks itself out (D-521).
   */
  remove(
    entryId: string,
    context: ChangeContext,
    keepIn?: string,
  ): Promise<AllowlistEntry | undefined>;
  /** Whether the email may have an account (D-133, D-405): its own entry, or its base's `aliases`. */
  isAllowed(emailNorm: string): Promise<boolean>;
  /** The ids of the entries that let the email in now (D-521). */
  lettingIn(emailNorm: string): Promise<string[]>;
}

export interface AllowlistOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
}

const DUPLICATE_KEY = 11000;
const TARGET = 'allowlist_entry';

export function createAllowlist({ client, db, clock, outbox }: AllowlistOptions): Allowlist {
  const entries = db.collection<AllowlistEntry>(ALLOWLIST);

  // The entries that could let the email in: its own, and its base's (by the unique index).
  const rulesFor = (emailNorm: string, session?: ClientSession) =>
    entries
      .find(
        { emailNorm: { $in: allowlistKeysOf(emailNorm) } },
        session === undefined ? {} : { session },
      )
      .project<{ _id: ObjectId; emailNorm: string; kind: AllowlistKind }>({
        emailNorm: 1,
        kind: 1,
      })
      .toArray();

  // The entry's audit event, in the transaction of its change (docs/ARCHITECTURE.md §3 rule 1).
  async function audit(
    session: ClientSession,
    name: 'allowlist.added' | 'allowlist.removed',
    entry: AllowlistEntry,
    context: ChangeContext,
  ): Promise<void> {
    const fields = { emailNorm: entry.emailNorm, kind: entry.kind, note: entry.note };
    const added = name === 'allowlist.added';
    await appendAudit(outbox, db, session, {
      name,
      target: { type: TARGET, id: entry._id.toHexString() },
      version: added ? 1 : 2,
      before: added ? null : fields,
      after: added ? fields : null,
      context,
    });
  }

  const recordOf = (entry: NewEntry, context: ChangeContext): AllowlistEntry => ({
    _id: new ObjectId(),
    ...entry,
    addedBy: context.actor?.accountId ?? null,
    addedAt: clock.now(),
  });

  return Object.freeze({
    async list() {
      return entries.find({}).sort({ addedAt: -1, _id: -1 }).limit(ALLOWLIST_MAX).toArray();
    },
    async add(entry: NewEntry, context: ChangeContext) {
      const record = recordOf(entry, context);
      try {
        await withTransaction(
          client,
          async (session) => {
            await entries.insertOne(record, { session });
            await audit(session, 'allowlist.added', record, context);
          },
          { clock },
        );
      } catch (error) {
        if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) {
          throw alreadyAllowlisted();
        }
        throw error;
      }
      return record;
    },
    async addWithin(session: ClientSession, entry: NewEntry, context: ChangeContext) {
      if ((await entries.countDocuments({ emailNorm: entry.emailNorm }, { session })) > 0) {
        return undefined;
      }
      const record = recordOf(entry, context);
      await entries.insertOne(record, { session });
      await audit(session, 'allowlist.added', record, context);
      return record;
    },
    async remove(entryId: string, context: ChangeContext, keepIn?: string) {
      if (!ObjectId.isValid(entryId) || entryId.length !== 24) return undefined;
      const _id = new ObjectId(entryId);
      return withTransaction(
        client,
        async (session) => {
          const removed = await entries.findOneAndDelete({ _id }, { session });
          if (removed === null) return undefined;
          // An entry that let the email in: read in the same transaction, another entry still lets
          // it in, or nothing changes (the error ends the transaction). Those that stay are written
          // too: of two removals at once, each of which would leave the other's entry, one then
          // waits for the other and reads again.
          if (keepIn !== undefined && entryAllows(removed, keepIn)) {
            const staying = (await rulesFor(keepIn, session)).filter((rule) =>
              entryAllows(rule, keepIn),
            );
            if (staying.length === 0) throw allowlistSelf();
            await entries.updateMany(
              { _id: { $in: staying.map((rule) => rule._id) } },
              { $inc: { kept: 1 } },
              { session },
            );
          }
          await audit(session, 'allowlist.removed', removed, context);
          return removed;
        },
        { clock },
      );
    },
    async isAllowed(emailNorm: string) {
      return rulesAllow(await rulesFor(emailNorm), emailNorm);
    },
    async lettingIn(emailNorm: string) {
      return (await rulesFor(emailNorm))
        .filter((rule) => entryAllows(rule, emailNorm))
        .map((rule) => rule._id.toHexString());
    },
  });
}
