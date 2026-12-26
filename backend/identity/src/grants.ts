import { dailyJob, type TimerHandler } from '@beautinique/backend-events';
import { defineCollection, timeOf } from '@beautinique/backend-mongo';
import type { Grant } from '@beautinique/backend-server-kit';
import { istDay, type Clock } from '@beautinique/shared-clock';
import {
  auditPermissions,
  gatewayPermissions,
  identityPermissions,
  logisticsPermissions,
  logsPermissions,
  mediaPermissions,
  notifyPermissions,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db } from 'mongodb';

import type { AccountFamily } from './accounts.ts';

export const ROLES = 'roles';
export const GRANTS = 'grants';

/** The role of the first staff account, the owner's (D-488): the whole system, for a year at a time. */
export const MASTER_ROLE = 'master';

/**
 * Master's permissions (D-491): every permission there is now, none of them a "decide" one
 * (docs/ARCHITECTURE.md §11 rule 6.5). A permission joins here with its route; sub-roles and the
 * other roles come with ST-5.
 */
export const MASTER_PERMISSIONS: readonly string[] = Object.freeze(
  [
    ...Object.values(identityPermissions),
    ...Object.values(logisticsPermissions),
    ...Object.values(auditPermissions),
    ...Object.values(gatewayPermissions),
    ...Object.values(logsPermissions),
    ...Object.values(mediaPermissions),
    ...Object.values(notifyPermissions),
  ].map((permission) => permission.name),
);

/** The roles the release step writes at every start (docs/ARCHITECTURE.md §10.4 rule 9). */
export const SYSTEM_ROLES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  [MASTER_ROLE]: MASTER_PERMISSIONS,
});

/** The role of a customer: what each may do for themselves, with no grant kept for it. */
export const CUSTOMER_ROLE = 'customer';

/**
 * What an account may do because of its family alone, only with what is its own (D-541 rules 1 and
 * 2): a customer's own sessions, inbox, push and waitlist. The orders' join with checkout.
 */
const OWN_PERMISSIONS: Readonly<
  Partial<Record<AccountFamily, { role: string; permissions: readonly string[] }>>
> = Object.freeze({
  customer: {
    role: CUSTOMER_ROLE,
    permissions: [
      identityPermissions.sessionRead,
      identityPermissions.sessionManage,
      notifyPermissions.inboxRead,
      notifyPermissions.pushManage,
      logisticsPermissions.waitlistManage,
    ].map((permission) => permission.name),
  },
});

/** The grants of an account's family, each of `self`: in force as long as the account is there. */
export function ownGrantsOf(family: AccountFamily): Grant[] {
  const own = OWN_PERMISSIONS[family];
  if (own === undefined) return [];
  return own.permissions.map((permission) => ({
    role: own.role,
    permission,
    scope: { type: 'self' },
  }));
}

/** A Master grant lasts a year; the laptop's `renew` moves it on (D-488). */
export const MASTER_GRANT_DAYS = 365;
/** The owner is told this many days before a Master grant ends (D-488). */
export const MASTER_ALERT_DAYS = 30;
const DAY_MS = 86_400_000;

export interface RoleRecord {
  /** The role's name. */
  _id: string;
  permissions: string[];
  /** Written by the release step from the code; Master's sub-roles (ST-5) are not. */
  system: boolean;
}

export interface GrantRecord {
  _id: ObjectId;
  accountId: string;
  role: string;
  scope: { type: 'global' };
  validFrom: Date;
  /** Every grant ends (SR-037). */
  validUntil: Date;
  /** The account that gave it, or `null` for the laptop's command. */
  grantedBy: string | null;
  createdAt: Date;
}

/** The roles (docs/ARCHITECTURE.md §11 rule 2): a set of permissions each, in the data. */
export const rolesCollection = defineCollection({
  name: ROLES,
  retention: 'ref',
  schema: {
    bsonType: 'object',
    required: ['permissions', 'system'],
    properties: {
      _id: { bsonType: 'string', pattern: '^[a-z][a-zA-Z0-9]*$' },
      permissions: { bsonType: 'array', items: { bsonType: 'string' } },
      system: { bsonType: 'bool' },
    },
  },
  indexes: [],
  expiry: { never: 'A role stays while the code or Master has it.' },
  accountDelete: { none: 'A role is a set of permissions, of no account.' },
});

/** The grants (docs/ARCHITECTURE.md §11 rule 3): an account, a role, a scope and a time. */
export const grantsCollection = defineCollection({
  name: GRANTS,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: ['accountId', 'role', 'scope', 'validFrom', 'validUntil', 'grantedBy', 'createdAt'],
    properties: {
      accountId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      role: { bsonType: 'string' },
      scope: {
        bsonType: 'object',
        required: ['type'],
        properties: { type: { enum: ['global'] } },
      },
      validFrom: { bsonType: 'date' },
      validUntil: { bsonType: 'date' },
      grantedBy: { bsonType: ['string', 'null'] },
      createdAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'accountId', key: { accountId: 1 } },
    { name: 'role_validUntil', key: { role: 1, validUntil: 1 } },
  ],
  expiry: { job: 'A grant that has ended stays for audit; ST-5 sets how long.' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db.collection(GRANTS).deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

/** Writes the system roles as the code has them (the release step, at every start). */
export async function seedRoles(db: Db): Promise<void> {
  const roles = db.collection<RoleRecord>(ROLES);
  await Promise.all(
    Object.entries(SYSTEM_ROLES).map(([name, permissions]) =>
      roles.replaceOne(
        { _id: name },
        { permissions: [...permissions], system: true },
        { upsert: true },
      ),
    ),
  );
}

export interface Grants {
  /** The account's grants in force now, one for each permission of their roles (the actor's). */
  of(accountId: string): Promise<Grant[]>;
  /** A Master grant in force now, of any account: the laptop's `setup` runs only without one. */
  masterNow(): Promise<GrantRecord | undefined>;
  /** Gives the account the Master role for a year, from now. */
  giveMaster(accountId: string, session: ClientSession): Promise<GrantRecord>;
  /** Moves the Master grant in force a year on from its end: its new end, or `undefined`. */
  renewMaster(session: ClientSession): Promise<GrantRecord | undefined>;
  /** The Master grants in force that end within `MASTER_ALERT_DAYS`: the owner's alert. */
  mastersEndingSoon(): Promise<GrantRecord[]>;
}

export function createGrants(db: Db, clock: Clock): Grants {
  const grants = db.collection<GrantRecord>(GRANTS);
  const inForce = (now: Date) => ({ validFrom: { $lte: now }, validUntil: { $gt: now } });
  const masterNow = async () =>
    (await grants.findOne({ role: MASTER_ROLE, ...inForce(clock.now()) })) ?? undefined;

  return Object.freeze({
    async of(accountId: string) {
      const held = await grants.find({ accountId, ...inForce(clock.now()) }, timeOf()).toArray();
      return held.flatMap((grant) =>
        (SYSTEM_ROLES[grant.role] ?? []).map((permission) => ({
          role: grant.role,
          permission,
          scope: { type: grant.scope.type },
          validFrom: grant.validFrom.getTime(),
          validUntil: grant.validUntil.getTime(),
        })),
      );
    },
    masterNow,
    async giveMaster(accountId: string, session: ClientSession) {
      const now = clock.now();
      const record: GrantRecord = {
        _id: new ObjectId(),
        accountId,
        role: MASTER_ROLE,
        scope: { type: 'global' },
        validFrom: now,
        validUntil: new Date(now.getTime() + MASTER_GRANT_DAYS * DAY_MS),
        grantedBy: null,
        createdAt: now,
      };
      await grants.insertOne(record, { session });
      return record;
    },
    async renewMaster(session: ClientSession) {
      const now = clock.now();
      const current = await grants.findOne({ role: MASTER_ROLE, ...inForce(now) }, { session });
      if (current === null) return undefined;
      const validUntil = new Date(current.validUntil.getTime() + MASTER_GRANT_DAYS * DAY_MS);
      await grants.updateOne(
        { _id: current._id, validUntil: current.validUntil },
        { $set: { validUntil } },
        { session },
      );
      return { ...current, validUntil };
    },
    async mastersEndingSoon() {
      const now = clock.now();
      return grants
        .find({
          role: MASTER_ROLE,
          validFrom: { $lte: now },
          validUntil: { $gt: now, $lte: new Date(now.getTime() + MASTER_ALERT_DAYS * DAY_MS) },
        })
        .toArray();
    },
  });
}

/** The daily job's kind, and its IST time: the owner's alert of a Master grant that ends soon. */
export const MASTER_ENDING_JOB = Object.freeze({
  kind: 'identity.master.ending',
  at: Object.freeze({ hour: 9, minute: 0 }),
});

/**
 * Every day, each Master grant that ends within `MASTER_ALERT_DAYS` raises the owner's alert
 * (D-488): one alert of a grant, its id the key, until the laptop's `renew` moves it on. Only the
 * last whole IST day raises it: the days a long sleep missed are passed over, so one wake does
 * not raise the same alert once for each of them.
 */
export function masterEndingJob(
  grants: Grants,
  clock: Clock,
  onEnding: (grant: GrantRecord) => Promise<void>,
): TimerHandler {
  return dailyJob({
    ...MASTER_ENDING_JOB,
    run: async (day) => {
      // India has no daylight saving: a day before now is always the IST day before.
      if (day !== istDay(new Date(clock.now().getTime() - DAY_MS))) return;
      for (const grant of await grants.mastersEndingSoon()) await onEnding(grant);
    },
  });
}
