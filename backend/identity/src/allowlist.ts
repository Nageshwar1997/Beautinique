import type { Outbox } from '@beautinique/backend-events';
import { defineCollection, withTransaction } from '@beautinique/backend-mongo';
import { conflict } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  ALLOWLIST_KINDS,
  auditChanges,
  identityAuditActions,
  type AllowlistKind,
  type AuditActor,
} from '@beautinique/shared-contracts';
import { MongoServerError, ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';

import { allowlistKeysOf, rulesAllow } from './allowlist-match.ts';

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
export interface ChangeContext {
  /** `null` for the laptop's command. */
  actor: AuditActor | null;
  requestId: string;
  ip: string | null;
  browser: string | null;
}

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
  /** Takes an entry off, with its audit event: the entry, or `undefined` when there is no such one. */
  remove(entryId: string, context: ChangeContext): Promise<AllowlistEntry | undefined>;
  /** Whether the email may have an account (D-133, D-405): its own entry, or its base's `aliases`. */
  isAllowed(emailNorm: string): Promise<boolean>;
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

  // The entry's audit event, in the transaction of its change (docs/ARCHITECTURE.md §3 rule 1).
  async function audit(
    session: ClientSession,
    name: 'allowlist.added' | 'allowlist.removed',
    entry: AllowlistEntry,
    context: ChangeContext,
  ): Promise<void> {
    const action = identityAuditActions.actions.get(`identity.${name}`);
    // Stryker disable next-line ConditionalExpression: the two names are on the list of the contract
    if (action === undefined) throw new RangeError(`identity.${name} is not an audited action.`);
    const fields = { emailNorm: entry.emailNorm, kind: entry.kind, note: entry.note };
    const id = entry._id.toHexString();
    await outbox.append(db, session, identityAuditActions.event, {
      aggregate: { type: TARGET, id, version: name === 'allowlist.added' ? 1 : 2 },
      actor:
        context.actor === null
          ? { type: 'system', id: 'laptop' }
          : { type: 'account', id: context.actor.accountId },
      correlationId: context.requestId,
      causationId: context.requestId,
      data: {
        action: action.id,
        actor: context.actor,
        target: { type: TARGET, id },
        scope: context.actor === null ? null : { type: 'global' },
        changes:
          name === 'allowlist.added'
            ? auditChanges(action, null, fields)
            : auditChanges(action, fields, null),
        reason: null,
        result: 'succeeded',
        ip: context.ip,
        browser: context.browser,
        requestId: context.requestId,
      },
    });
  }

  return Object.freeze({
    async list() {
      return entries.find({}).sort({ addedAt: -1, _id: -1 }).limit(ALLOWLIST_MAX).toArray();
    },
    async add(entry: NewEntry, context: ChangeContext) {
      const record: AllowlistEntry = {
        _id: new ObjectId(),
        ...entry,
        addedBy: context.actor?.accountId ?? null,
        addedAt: clock.now(),
      };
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
        if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) throw conflict();
        throw error;
      }
      return record;
    },
    async remove(entryId: string, context: ChangeContext) {
      if (!ObjectId.isValid(entryId) || entryId.length !== 24) return undefined;
      const _id = new ObjectId(entryId);
      return withTransaction(
        client,
        async (session) => {
          const removed = await entries.findOneAndDelete({ _id }, { session });
          if (removed === null) return undefined;
          await audit(session, 'allowlist.removed', removed, context);
          return removed;
        },
        { clock },
      );
    },
    async isAllowed(emailNorm: string) {
      const rules = await entries
        .find({ emailNorm: { $in: allowlistKeysOf(emailNorm) } })
        .project<{ emailNorm: string; kind: AllowlistKind }>({ _id: 0, emailNorm: 1, kind: 1 })
        .toArray();
      return rulesAllow(rules, emailNorm);
    },
  });
}
