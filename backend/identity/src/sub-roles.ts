import { randomBytes } from 'node:crypto';

import type { Outbox } from '@beautinique/backend-events';
import { isDuplicateKey, timeOf, withTransaction } from '@beautinique/backend-mongo';
import { notFound, validationFailed } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  baseRoleOf,
  isSubRoleId,
  STAFF_ACCOUNT_ROLES,
  type AreaRole,
  type SubRoleId,
} from '@beautinique/shared-contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';

import { appendAudit, type ChangeContext } from './audit-trail.ts';
import {
  SUB_ROLE_NOT_ALLOWED_MESSAGE,
  subRoleChanged,
  subRoleExists,
  subRoleInUse,
} from './errors.ts';
import { ROLES, SUB_ROLE_GRANTS, type GrantRecord, type SubRoleRecord } from './grant-records.ts';
import { inForce, SUB_ROLE_CHOICES } from './grants.ts';
import { SUB_ROLE_INVITES, type InviteRecord } from './invite-records.ts';
import type { Sessions } from './sessions.ts';

/** The most sub-roles a list shows. */
export const SUB_ROLES_MAX = 200;

/** A name as two are compared: "Pincode Admin" and "pincode-admin" would be one to a reader. */
export const nameKeyOf = (name: string): string =>
  name
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{M}\p{N}]/gu, '');
/**
 * The names that a sub-role may not take, as `nameKeyOf` makes them: the apps show the system's own
 * roles by their ids in words ("State Admin" of `stateAdmin`).
 */
const TAKEN: ReadonlySet<string> = new Set(
  [...STAFF_ACCOUNT_ROLES, 'customer'].map((role) => role.toLowerCase()),
);

/** The sub-role of an account or an invite, as the lists show it. */
export interface SubRoleOf {
  id: SubRoleId;
  name: string;
  base: AreaRole;
  deleted: boolean;
}

export interface SubRoleView {
  id: SubRoleId;
  name: string;
  base: AreaRole;
  permissions: string[];
  people: number;
  peopleBefore: number;
  invites: number;
  updatedAt: string;
}

export interface SubRoleFields {
  name: string;
  permissions: readonly string[];
}

export interface SubRoles {
  /** The sub-roles by their names, with who has each, and what one under each role may do. */
  list(): Promise<{ subRoles: SubRoleView[]; choices: Record<AreaRole, string[]> }>;
  create(input: SubRoleFields & { base: AreaRole }, context: ChangeContext): Promise<SubRoleView>;
  /** Changes one for everyone who has it, from their next request. */
  change(
    id: SubRoleId,
    input: SubRoleFields & { seen: string },
    context: ChangeContext,
  ): Promise<SubRoleView>;
  /** Deletes one that nobody has in a place now and no invite is to. */
  remove(id: SubRoleId, context: ChangeContext): Promise<void>;
  /** The sub-roles that are there under these roles, by their names: what may be given (D-547). */
  under(bases: readonly AreaRole[]): Promise<Pick<SubRoleView, 'id' | 'name' | 'base'>[]>;
  /** The sub-roles among these roles, the deleted ones too; `null` for a role of the system. */
  among(roles: Iterable<string>): Promise<(role: string) => SubRoleOf | null>;
  /**
   * Keeps a sub-role there while a transaction gives it or offers it: a deletion at the same moment
   * waits for the transaction, or was first, and then this is `false`.
   */
  hold(id: SubRoleId, session: ClientSession): Promise<boolean>;
}

export interface SubRolesDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  sessions: Pick<Sessions, 'forgetAccounts'>;
  outbox: Outbox;
}

// What Master chose, in the choices' own order and each once. Anything else is refused, not left
// out: a permission that a sub-role may not have never looks as if it was given (SR-037).
function chosenOf(base: AreaRole, permissions: readonly string[]): string[] {
  const asked = new Set(permissions);
  const chosen = SUB_ROLE_CHOICES[base].filter((name) => asked.has(name));
  if (chosen.length !== asked.size) {
    throw validationFailed([{ path: 'permissions', message: SUB_ROLE_NOT_ALLOWED_MESSAGE }]);
  }
  return chosen;
}

function nameKeyOrRefuse(name: string): string {
  const key = nameKeyOf(name);
  if (TAKEN.has(key)) throw subRoleExists();
  return key;
}

const refuseTakenName = (error: unknown): never => {
  if (isDuplicateKey(error)) throw subRoleExists();
  throw error;
};

/** The permissions in an audit entry: their names, and none in words. */
const permissionsText = (permissions: readonly string[]): string =>
  permissions.length === 0 ? 'none' : permissions.join(', ');

const LIVE = { deletedAt: { $exists: false } } as const;

/**
 * The sub-roles that Master makes (TASK 08 §3.18, D-017, D-546): each under a role of an area, whose
 * app and level it has, with a part of what that role does. What one does is read from the database
 * with each session's actor (./grants.ts), so a change is everyone's from their next request.
 */
export function createSubRoles({ client, db, clock, sessions, outbox }: SubRolesDeps): SubRoles {
  const roles = db.collection<SubRoleRecord>(ROLES);
  const grants = db.collection<GrantRecord>(SUB_ROLE_GRANTS);
  const invites = db.collection<InviteRecord>(SUB_ROLE_INVITES);

  // Who has each of these, or had it, and the invites that wait: one count for all of them.
  async function viewsOf(records: readonly SubRoleRecord[]): Promise<SubRoleView[]> {
    const now = clock.now();
    const those = { $match: { role: { $in: records.map((record) => record._id) } } };
    const [held, waiting] = await Promise.all([
      grants
        .aggregate<{ _id: string; now: number; ever: number }>(
          [
            those,
            {
              $group: {
                _id: { role: '$role', accountId: '$accountId' },
                now: {
                  $max: { $and: [{ $lte: ['$validFrom', now] }, { $gt: ['$validUntil', now] }] },
                },
              },
            },
            {
              $group: {
                _id: '$_id.role',
                now: { $sum: { $cond: ['$now', 1, 0] } },
                ever: { $sum: 1 },
              },
            },
          ],
          timeOf(),
        )
        .toArray(),
      invites
        .aggregate<{ _id: string; count: number }>(
          [those, { $group: { _id: '$role', count: { $sum: 1 } } }],
          timeOf(),
        )
        .toArray(),
    ]);
    const heldOf = new Map(held.map((one) => [one._id, one]));
    const waitingOf = new Map(waiting.map((one) => [one._id, one.count]));
    return records.map(({ _id, name, permissions, updatedAt }) => {
      const { now: people, ever } = heldOf.get(_id) ?? { now: 0, ever: 0 };
      const base = baseRoleOf(_id);
      return {
        id: _id,
        name,
        base,
        permissions: SUB_ROLE_CHOICES[base].filter((one) => permissions.includes(one)),
        people,
        peopleBefore: ever - people,
        invites: waitingOf.get(_id) ?? 0,
        updatedAt: updatedAt.toISOString(),
      };
    });
  }
  const viewOf = async (record: SubRoleRecord): Promise<SubRoleView> =>
    (await viewsOf([record]))[0] as SubRoleView;

  const fieldsOf = ({ _id, name, permissions }: SubRoleRecord) => ({
    name,
    base: baseRoleOf(_id),
    permissions: permissionsText(permissions),
  });
  const targetOf = (id: SubRoleId) => ({ target: { type: 'role', id }, version: 0 });

  const byName = () =>
    roles
      // Only one that is there has it, and no role of the system does.
      .find({ nameKey: { $exists: true } }, timeOf())
      .sort({ nameKey: 1 })
      .limit(SUB_ROLES_MAX)
      .toArray();

  return Object.freeze({
    async list() {
      const found = await byName();
      const { stateAdmin, superAdmin, admin } = SUB_ROLE_CHOICES;
      return {
        subRoles: await viewsOf(found),
        choices: {
          stateAdmin: [...stateAdmin],
          superAdmin: [...superAdmin],
          admin: [...admin],
        },
      };
    },

    async create(
      { name, base, permissions }: SubRoleFields & { base: AreaRole },
      context: ChangeContext,
    ) {
      const chosen = chosenOf(base, permissions);
      const nameKey = nameKeyOrRefuse(name);
      const now = clock.now();
      const record: SubRoleRecord = {
        _id: `${base}${randomBytes(12).toString('hex')}` as SubRoleId,
        permissions: chosen,
        system: false,
        name,
        nameKey,
        createdAt: now,
        updatedAt: now,
      };
      await withTransaction(
        client,
        async (session) => {
          await roles.insertOne(record, { session });
          await appendAudit(outbox, db, session, {
            ...targetOf(record._id),
            name: 'subRole.created',
            before: null,
            after: fieldsOf(record),
            context,
          });
        },
        { clock },
      ).catch(refuseTakenName);
      return viewOf(record);
    },

    async change(
      id: SubRoleId,
      { name, permissions, seen }: SubRoleFields & { seen: string },
      context: ChangeContext,
    ) {
      const chosen = chosenOf(baseRoleOf(id), permissions);
      const nameKey = nameKeyOrRefuse(name);
      const { changed, holders } = await withTransaction(
        client,
        async (session) => {
          const before = await roles.findOne({ _id: id, ...LIVE }, timeOf(session));
          if (before === null) throw notFound();
          // Read before the save: a change is never kept without knowing whose sessions it is for. A
          // role given at the same moment writes to this record too (`hold`), so none is missed.
          const holders = await grants.distinct(
            'accountId',
            { role: id, ...inForce(clock.now()) },
            timeOf(session),
          );
          const after: SubRoleRecord = {
            ...before,
            name,
            nameKey,
            permissions: chosen,
            updatedAt: clock.now(),
          };
          const was = fieldsOf(before);
          const is = fieldsOf(after);
          // The same again is done already, though its form is behind: an answer may have been lost.
          if (was.name === is.name && was.permissions === is.permissions) {
            return { changed: before, holders };
          }
          if (before.updatedAt.getTime() !== Date.parse(seen)) throw subRoleChanged();
          await roles.updateOne(
            { _id: id },
            { $set: { name, nameKey, permissions: chosen, updatedAt: after.updatedAt } },
            { session },
          );
          await appendAudit(outbox, db, session, {
            ...targetOf(id),
            name: 'subRole.changed',
            before: was,
            after: is,
            // An entry of new permissions says of which role they are.
            ...(was.name === is.name ? { of: { name } } : {}),
            context,
          });
          return { changed: after, holders };
        },
        { clock },
      ).catch(refuseTakenName);
      await sessions.forgetAccounts(holders);
      return viewOf(changed);
    },

    async remove(id: SubRoleId, context: ChangeContext) {
      await withTransaction(
        client,
        async (session) => {
          const before = await roles.findOne({ _id: id, ...LIVE }, timeOf(session));
          if (before === null) throw notFound();
          const now = clock.now();
          const has = await grants.findOne({ role: id, ...inForce(now) }, timeOf(session));
          const waits = await invites.findOne({ role: id }, timeOf(session));
          if (has !== null || waits !== null) throw subRoleInUse();
          // Its name is free again; a role that was given meanwhile has written here too (`hold`).
          await roles.updateOne(
            { _id: id },
            { $set: { deletedAt: now, updatedAt: now }, $unset: { nameKey: 1 } },
            { session },
          );
          await appendAudit(outbox, db, session, {
            ...targetOf(id),
            name: 'subRole.deleted',
            before: fieldsOf(before),
            after: null,
            context,
          });
        },
        { clock },
      );
    },

    async under(bases: readonly AreaRole[]) {
      return (await byName())
        .map(({ _id: id, name }) => ({ id, name, base: baseRoleOf(id) }))
        .filter(({ base }) => bases.includes(base));
    },

    async among(held: Iterable<string>) {
      const ids = [...new Set([...held].filter(isSubRoleId))];
      const known = new Map<string, SubRoleOf>();
      if (ids.length > 0) {
        for await (const found of roles.find({ _id: { $in: ids } }, timeOf())) {
          const { _id: id, name, deletedAt } = found;
          known.set(id, { id, name, base: baseRoleOf(id), deleted: deletedAt !== undefined });
        }
      }
      return (role: string) => known.get(role) ?? null;
    },

    async hold(id: SubRoleId, session: ClientSession) {
      const kept = await roles.updateOne({ _id: id, ...LIVE }, { $inc: { held: 1 } }, { session });
      return kept.matchedCount === 1;
    },
  });
}
