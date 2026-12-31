import { createHash } from 'node:crypto';

import { dailyJob, type TimerHandler } from '@beautinique/backend-events';
import { timeOf } from '@beautinique/backend-mongo';
import { forbidden, type Grant } from '@beautinique/backend-server-kit';
import { istDay, istDayStart, nextIstDay, type Clock } from '@beautinique/shared-clock';
import {
  APPOINTED_ROLES,
  AREA_ROLE_LEVELS,
  AREA_ROLES,
  auditPermissions,
  baseRoleOf,
  catalogPermissions,
  gatewayPermissions,
  GRANT_ENDING_DAYS,
  identityPermissions,
  isNationalRole,
  isStoreRole,
  isSubRoleId,
  logisticsPermissions,
  logsPermissions,
  mediaPermissions,
  notifyPermissions,
  STAFF_ROLE_APPS,
  type App,
  type AppointedRole,
  type AreaLevel,
  type AreaRole,
  type PermissionDefinition,
  type StaffAccountRole,
  type StoreRole,
  type SubRoleId,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Collection, type Db, type Filter } from 'mongodb';

import type { AccountFamily } from './accounts.ts';
import {
  ACCOUNT_OWNER_ROLE,
  GRANTS,
  NATIONAL_GRANTS,
  ROLES,
  SELLER_GRANTS,
  STORE_GRANTS,
  SUB_ROLE_GRANTS,
  type AreaGrantRecord,
  type AreaScope,
  type GivenGrantRecord,
  type GivenRole,
  type GivenScope,
  type GrantRecord,
  type RoleRecord,
  type SellerGrantRecord,
  type StoreGrantRecord,
  type SubRoleRecord,
} from './grant-records.ts';

/** The role of the first staff account, the owner's (D-488): the whole system, for a year at a time. */
export const MASTER_ROLE = 'master';

/**
 * What only a seller's people do (SR-034, D-554): the staff of a store are its owner's, never Master's,
 * and an authenticator by choice is for an account whose role asks for none.
 */
const OF_SELLERS_ALONE: ReadonlySet<PermissionDefinition> = new Set([
  identityPermissions.storeStaffRead,
  identityPermissions.storeStaffManage,
  identityPermissions.authenticatorAdd,
]);

/**
 * Master's permissions (D-491): every permission there is now but the "decide" ones
 * (docs/ARCHITECTURE.md §11 rule 6.5): an application, its documents and an appeal are Seller Ops' to
 * open and to answer (D-553 rules 3 and 4); and what a seller does in their own store. A permission
 * joins here with its route.
 */
const EVERY_PERMISSION: readonly PermissionDefinition[] = [
  ...Object.values(identityPermissions).filter((one) => !OF_SELLERS_ALONE.has(one)),
  ...Object.values(logisticsPermissions),
  ...Object.values(auditPermissions),
  catalogPermissions.applicationManage,
  catalogPermissions.sellerRead,
  catalogPermissions.settingsChange,
  ...Object.values(gatewayPermissions),
  ...Object.values(logsPermissions),
  ...Object.values(mediaPermissions),
  ...Object.values(notifyPermissions),
];
export const MASTER_PERMISSIONS: readonly string[] = Object.freeze(
  EVERY_PERMISSION.map((permission) => permission.name),
);

/** What each staff account does with what is its own: its sessions, its authenticator, its inbox. */
const OF_ITS_OWN: readonly PermissionDefinition[] = [
  identityPermissions.sessionRead,
  identityPermissions.sessionManage,
  identityPermissions.authenticatorUse,
  notifyPermissions.inboxRead,
  notifyPermissions.pushManage,
];

/**
 * A Super Admin's district (D-015, D-529): its hubs are read there, and kept by the Admins, whom the
 * Super Admin appoints and sees (D-547).
 */
const OF_A_DISTRICT: readonly PermissionDefinition[] = [
  logisticsPermissions.areaRead,
  logisticsPermissions.districtSwitch,
  logisticsPermissions.subDistrictSwitch,
  logisticsPermissions.warehouseManage,
  logisticsPermissions.pincodeLook,
  logisticsPermissions.pincodePrimary,
  logisticsPermissions.pincodeOverride,
  identityPermissions.staffRead,
  identityPermissions.staffAppoint,
];

/** Seller Ops (D-553 rule 3): the applications of all of India, their documents and the answer. */
const OF_SELLER_OPS: readonly PermissionDefinition[] = [
  catalogPermissions.sellerRead,
  catalogPermissions.documentOpen,
  catalogPermissions.sellerDecide,
];

const namesOf = (permissions: readonly PermissionDefinition[]): readonly string[] =>
  Object.freeze(permissions.map((permission) => permission.name));

/**
 * The roles the release step writes at every start (docs/ARCHITECTURE.md §10.4 rule 9). Those of an
 * area (D-426, D-545) are each for the one place of its grant: a State Admin does what the Super
 * Admins of the state do and keeps its legal checklist, while the state's own switch is Master's.
 * Seller Ops' two are for all of India (D-553): the Lead also answers the appeals. A permission joins
 * with its route, as Master's do.
 */
export const SYSTEM_ROLES: Readonly<Record<StaffAccountRole, readonly string[]>> = Object.freeze({
  [MASTER_ROLE]: MASTER_PERMISSIONS,
  stateAdmin: namesOf([...OF_ITS_OWN, ...OF_A_DISTRICT, logisticsPermissions.legalManage]),
  superAdmin: namesOf([...OF_ITS_OWN, ...OF_A_DISTRICT]),
  admin: namesOf([
    ...OF_ITS_OWN,
    logisticsPermissions.areaRead,
    logisticsPermissions.subDistrictSwitch,
    logisticsPermissions.hubManage,
    logisticsPermissions.pincodeLook,
    logisticsPermissions.pincodePrimary,
  ]),
  sellerOpsLead: namesOf([...OF_ITS_OWN, ...OF_SELLER_OPS, catalogPermissions.appealAnswer]),
  sellerOpsExecutive: namesOf([...OF_ITS_OWN, ...OF_SELLER_OPS]),
});

const isStaffRole = (role: string): role is StaffAccountRole => Object.hasOwn(SYSTEM_ROLES, role);

/**
 * What every sub-role has, whatever Master chose (D-546 rules 1 and 5): what each staff account does
 * with its own, and the pages of its area.
 */
const OF_EVERY_SUB_ROLE = namesOf([...OF_ITS_OWN, logisticsPermissions.areaRead]);

const SUB_ROLE_MAY: ReadonlySet<string> = new Set(
  EVERY_PERMISSION.filter((permission) => permission.subRoleAllowed).map(({ name }) => name),
);
const choicesOf = (ofBase: readonly string[]): readonly string[] =>
  Object.freeze(
    ofBase.filter((name) => SUB_ROLE_MAY.has(name) && !OF_EVERY_SUB_ROLE.includes(name)),
  );

/**
 * What Master chooses from for a sub-role under each role (D-017, D-546): of what that role does,
 * only what a sub-role may do at all (SR-037). A new permission joins with its role.
 */
export const SUB_ROLE_CHOICES: Readonly<Record<AreaRole, readonly string[]>> = Object.freeze({
  stateAdmin: choicesOf(SYSTEM_ROLES.stateAdmin),
  superAdmin: choicesOf(SYSTEM_ROLES.superAdmin),
  admin: choicesOf(SYSTEM_ROLES.admin),
});

/**
 * What a sub-role does now. What the database says is chosen counts only while the code has it among
 * the choices: a permission that a sub-role may not have opens nothing, however it got there.
 */
export function permissionsOfSubRole(role: SubRoleId, chosen: readonly string[]): string[] {
  const asked = new Set(chosen);
  return [
    ...OF_EVERY_SUB_ROLE,
    ...SUB_ROLE_CHOICES[baseRoleOf(role)].filter((name) => asked.has(name)),
  ];
}

/** The role of the system that a role is, or is under: it says which apps open, and which level. */
const systemRoleOf = (role: string): StaffAccountRole | undefined =>
  isSubRoleId(role) ? baseRoleOf(role) : isStaffRole(role) ? role : undefined;

// The permissions for what is the account's own: a grant of a place never reaches them, so each is
// given as `self` (docs/ARCHITECTURE.md §11 rule 4).
const OWN_NAMES: ReadonlySet<string> = new Set(
  EVERY_PERMISSION.filter((permission) => permission.scope === 'self').map(({ name }) => name),
);

/**
 * The roles that each role may give (SR-037, D-545 rule 2): never its own, and none above it. A
 * sub-role is given as the role it is under is (D-546 rule 2), and gives none itself. Seller Ops' two
 * are Master's to give for now; their Lead gives the Executive's with the later work (D-553 rule 2).
 */
const APPOINTS: Readonly<Record<StaffAccountRole, ReadonlySet<AppointedRole>>> = {
  master: new Set(APPOINTED_ROLES),
  stateAdmin: new Set(['superAdmin']),
  superAdmin: new Set(['admin']),
  admin: new Set(),
  sellerOpsLead: new Set(),
  sellerOpsExecutive: new Set(),
};

/** The roles that a role gives, the highest first; a sub-role gives none (SR-037). */
export const rolesGivenBy = (role: string): AppointedRole[] =>
  isStaffRole(role) ? APPOINTED_ROLES.filter((one) => APPOINTS[role].has(one)) : [];

/** Where a role is given: in the place of its level by its code, or for all of India. */
export function scopeOf(role: GivenRole, code: number | null): GivenScope {
  if (isNationalRole(role)) return { type: 'national' };
  if (code === null) throw new RangeError('A role of an area is given in a place.');
  return { type: AREA_ROLE_LEVELS[baseRoleOf(role)], id: String(code) };
}

/**
 * The grant that lets an account give, change or take away the role in a place, of those that reach
 * the place (`authorize` has already answered 404 for a place outside them all). A 403 when none of
 * them is of a role that appoints this one.
 */
export function appointingGrant(reaching: readonly Grant[], role: GivenRole): Grant {
  const base = baseRoleOf(role);
  const grant = reaching.find((one) => rolesGivenBy(one.role).includes(base));
  if (grant === undefined) throw forbidden();
  return grant;
}

/** The place and those above it, by code: what `authorize` takes. None for all of India. */
export type AreaOf = Partial<Record<AreaLevel, string>>;

/** Whether the scope is one of the area's places: all of India is none of them. */
const isIn = (area: AreaOf, scope: { type: string; id?: string }): boolean =>
  Object.entries(area).some(([level, id]) => level === scope.type && id === scope.id);

/** A role with its place, and who gave or offered it. */
export interface RoleFrom {
  accountId: string;
  role: GivenRole;
  area: AreaOf;
}

/**
 * Whether one of these grants of an account lets it give the role in the place (D-547 rule 4), as
 * `authorize` and `appointingGrant` decide it for one who is signed in: for an invite, whose sender
 * is not there when it is accepted.
 */
export const givingGrant = (
  held: readonly GrantRecord[],
  { role, area }: Pick<RoleFrom, 'role' | 'area'>,
): GrantRecord | undefined =>
  held.find(
    ({ role: its, scope }) =>
      rolesGivenBy(its).includes(baseRoleOf(role)) &&
      (scope.type === 'global' || isIn(area, scope)),
  );

/** The role of a seller, before any approval of the store (D-551 rule 3): their own account and application. */
export const SELLER_ROLE = 'seller';

/**
 * What the Account Owner does in their own store (D-553 rule 7), beside what every seller's account
 * does with its own: reading the store's record, sending the GSTIN of one more state, who customers
 * reach, and the store's people (D-554). The rest of the store joins with its work, here and in the role whose it is:
 * an owner does all that their people do.
 */
const ACCOUNT_OWNER_PERMISSIONS = namesOf([
  catalogPermissions.storeRead,
  catalogPermissions.storeStateAdd,
  catalogPermissions.storeContactsChange,
  identityPermissions.storeStaffRead,
  identityPermissions.storeStaffManage,
]);

/**
 * What each role that an owner gives does in the store now (D-554 rule 4): its record is read, and the
 * work of the role joins with its module.
 */
const STORE_ROLE_PERMISSIONS: Readonly<Record<StoreRole, readonly string[]>> = Object.freeze({
  catalogManager: namesOf([catalogPermissions.storeRead]),
  dispatchInventory: namesOf([catalogPermissions.storeRead]),
  sellerFinance: namesOf([catalogPermissions.storeRead]),
  complianceQuality: namesOf([catalogPermissions.storeRead]),
  sellerGrievanceOfficer: namesOf([catalogPermissions.storeRead]),
});

/**
 * What a store's people do with what is their own: never an application to sell, which is of one who
 * signed up for it (D-554 rule 3).
 */
const OF_STORE_STAFF_OWN = namesOf([
  identityPermissions.sessionRead,
  identityPermissions.sessionManage,
  identityPermissions.authenticatorUse,
  identityPermissions.authenticatorAdd,
  notifyPermissions.inboxRead,
]);

/** What the owner of a store does in it, beside what every seller's account does with its own. */
export const accountOwnerGrants = (sellerId: string): Grant[] =>
  ACCOUNT_OWNER_PERMISSIONS.map((permission) => ({
    role: ACCOUNT_OWNER_ROLE,
    permission,
    scope: { type: 'seller', id: sellerId },
  }));

/** What one of a store's people does: with what is their own, and in that one store. */
export const storeStaffGrants = (role: StoreRole, sellerId: string): Grant[] => [
  ...OF_STORE_STAFF_OWN.map((permission): Grant => ({ role, permission, scope: { type: 'self' } })),
  ...STORE_ROLE_PERMISSIONS[role].map((permission): Grant => ({
    role,
    permission,
    scope: { type: 'seller', id: sellerId },
  })),
];

/**
 * Whether one of the account's roles in force opens the app (D-545 rule 5): a staff role its own
 * apps, and a seller's, or one in a store, the Seller app.
 */
export const opensApp = (grants: readonly Grant[], app: App): boolean =>
  grants.some((grant) => {
    if (grant.role === SELLER_ROLE || isStoreRole(grant.role)) return app === 'seller';
    const role = systemRoleOf(grant.role);
    return role !== undefined && (STAFF_ROLE_APPS[role] as readonly App[]).includes(app);
  });

/**
 * The app that a staff account signs in to, which its emails name (SR-012): the first of its role, which
 * is the same in every grant it ever had. An account with no role yet is Master's in the making.
 */
export function appOfGrants(grants: readonly Pick<GrantRecord, 'role'>[]): App {
  const role = grants.map((grant) => systemRoleOf(grant.role)).find((one) => one !== undefined);
  return STAFF_ROLE_APPS[role ?? MASTER_ROLE][0];
}

/** When a role ends: the IST midnight after its last day (docs/ARCHITECTURE.md §4 rule 5). */
export const endOf = (lastDay: string): Date => istDayStart(nextIstDay(lastDay));
/** The IST day a role still has whole, or its last hours of: the day before its end's midnight. */
export const lastDayOf = (end: Date): string => istDay(new Date(end.getTime() - 1));

/** The role of a customer: what each may do for themselves, with no grant kept for it. */
export const CUSTOMER_ROLE = 'customer';

/**
 * What an account may do because of its family alone, only with what is its own (D-541 rules 1 and
 * 2): a customer's own sessions, inbox, push and waitlist; a seller's own sessions and authenticator
 * (D-551 rule 3), application, what they agree to for it (D-552), and inbox (D-553 rule 9). A
 * customer's orders join with checkout.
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
  seller: {
    role: SELLER_ROLE,
    permissions: [
      identityPermissions.sessionRead,
      identityPermissions.sessionManage,
      identityPermissions.authenticatorUse,
      identityPermissions.consentGive,
      catalogPermissions.applicationManage,
      notifyPermissions.inboxRead,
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

/** A role to give: of an area, a sub-role under one, or one for all of India. */
export interface NewGrant {
  accountId: string;
  role: GivenRole;
  /** The place's LGD code; `null` for all of India. */
  code: number | null;
  /** When it ends (`endOf`). */
  validUntil: Date;
  grantedBy: string;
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
  /**
   * Gives a role in a place, or for all of India, from now: a new record, or the one of before that
   * has ended. `undefined` when the account has it there already.
   */
  give(grant: NewGrant, session: ClientSession): Promise<GivenGrantRecord | undefined>;
  /** Makes the account the owner of an approved seller's store; `false` when it is already. */
  giveOwner(accountId: string, sellerId: string, session: ClientSession): Promise<boolean>;
  /**
   * The grants of an account of the sellers' family, one for each permission: of a seller, what is
   * their own and the role in their store; of a store's staff, the role in force, and none after it.
   */
  ofSeller(accountId: string): Promise<Grant[]>;
  /**
   * Whether the account is still the owner of the store, in the transaction of an invite that they
   * sent. Their role is written too: a store that closes at the same moment waits, or was first.
   */
  ownsStore(accountId: string, sellerId: string, session: ClientSession): Promise<boolean>;
  /** The owner of each of these stores, by the seller's id. */
  ownersOf(sellerIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
  /** A role that the account was given and has now, by its id. */
  givenGrant(accountId: string, grantId: string): Promise<GivenGrantRecord | undefined>;
  /** Moves the end of a grant in force; `false` when it was changed since it was read. */
  moveEnd(grant: GivenGrantRecord, validUntil: Date, session: ClientSession): Promise<boolean>;
  /**
   * Whether a grant of the account is still in force, after one was taken away in the same
   * transaction. Those that stay are written too: of two taken away at once, each of which would
   * leave the other, one then waits for the other and looks again.
   */
  anyLeft(taken: GivenGrantRecord, session: ClientSession): Promise<boolean>;
  /** Every grant of the accounts, those that have ended too: their role, and the places now. */
  ofAccounts(accountIds: readonly string[]): Promise<GrantRecord[]>;
  /** The accounts that have, or had, the role: an account has one role for good (D-017). */
  accountsOf(role: StaffAccountRole | SubRoleId): Promise<string[]>;
  /** Every grant of a role of an area in these places, those that have ended too. */
  inPlaces(scopes: readonly AreaScope[]): Promise<AreaGrantRecord[]>;
  /**
   * Whether an account may still give the role in the place, in the transaction that makes it real.
   * The grant that lets it is written too: one taken away at the same moment waits for this
   * transaction, or was first, and then this is `false` (D-547 rule 4).
   */
  stillGives(given: RoleFrom, session: ClientSession): Promise<boolean>;
  /** Whether a grant is in force now. */
  isNow(grant: GrantRecord): boolean;
  /** The grants that others gave, end within `GRANT_ENDING_DAYS` and nobody was told of yet. */
  endingSoon(): Promise<GivenGrantRecord[]>;
  /** The news of a grant's end went out. */
  reminded(grant: GivenGrantRecord): Promise<void>;
}

/** The grants in force at a moment. */
export const inForce = (now: Date) => ({ validFrom: { $lte: now }, validUntil: { $gt: now } });

export function createGrants(db: Db, clock: Clock): Grants {
  const grants = db.collection<GrantRecord>(GRANTS);
  const subRoleGrants = db.collection<GrantRecord>(SUB_ROLE_GRANTS);
  const nationalGrants = db.collection<GrantRecord>(NATIONAL_GRANTS);
  const sellerGrants = db.collection<SellerGrantRecord>(SELLER_GRANTS);
  const storeGrants = db.collection<StoreGrantRecord>(STORE_GRANTS);
  const roles = db.collection<SubRoleRecord>(ROLES);
  // An account has one role for good (D-017), so all its grants are in one of the three.
  const storeOf = (role: string) =>
    isSubRoleId(role) ? subRoleGrants : isNationalRole(role) ? nationalGrants : grants;
  const inAll = async <T>(
    read: (from: Collection<GrantRecord>) => Promise<readonly T[]>,
  ): Promise<T[]> =>
    (await Promise.all([read(grants), read(subRoleGrants), read(nationalGrants)])).flat();

  // The grants in a place, of the roles that this version knows.
  async function placed(filter: Filter<GrantRecord>): Promise<AreaGrantRecord[]> {
    const [ofAreas, ofSubRoles] = await Promise.all([
      grants.find({ ...filter, role: { $in: [...AREA_ROLES] } }, timeOf()).toArray(),
      subRoleGrants.find(filter, timeOf()).toArray(),
    ]);
    return [...ofAreas, ...ofSubRoles] as AreaGrantRecord[];
  }
  // The same with those for all of India: every grant that someone gave.
  async function given(filter: Filter<GrantRecord>): Promise<GivenGrantRecord[]> {
    const [inPlaces, national] = await Promise.all([
      placed(filter),
      nationalGrants.find(filter, timeOf()).toArray(),
    ]);
    return [...inPlaces, ...(national as GivenGrantRecord[])];
  }

  // What each of these roles does now: a sub-role by the database, one of the system by the code.
  async function permissionsOf(held: readonly string[]) {
    const ids = [...new Set(held.filter(isSubRoleId))];
    const chosen = new Map(
      (ids.length === 0
        ? []
        : await roles.find({ _id: { $in: ids }, deletedAt: { $exists: false } }, timeOf()).toArray()
      ).map((role) => [role._id as string, permissionsOfSubRole(role._id, role.permissions)]),
    );
    // A role that a later version gave, after a rollback to this one, opens nothing here.
    return (role: string) => (isStaffRole(role) ? SYSTEM_ROLES[role] : (chosen.get(role) ?? []));
  }
  const masterNow = async () =>
    (await grants.findOne({ role: MASTER_ROLE, ...inForce(clock.now()) })) ?? undefined;
  const isNow = (grant: GrantRecord): boolean => {
    const now = clock.now();
    return grant.validFrom <= now && grant.validUntil > now;
  };

  return Object.freeze({
    async of(accountId: string) {
      const now = inForce(clock.now());
      const held = await inAll((from) => from.find({ accountId, ...now }, timeOf()).toArray());
      const doneBy = await permissionsOf(held.map((grant) => grant.role));
      return held.flatMap((grant) =>
        doneBy(grant.role).map((permission) => ({
          role: grant.role,
          permission,
          scope:
            grant.scope.type !== 'global' && OWN_NAMES.has(permission)
              ? { type: 'self' as const }
              : { ...grant.scope },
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
    async give({ accountId, role, code, validUntil, grantedBy }: NewGrant, session: ClientSession) {
      const now = clock.now();
      const store = storeOf(role);
      const scope = scopeOf(role, code);
      // By the scope's own fields: one for all of India has no id to ask for.
      const place = Object.fromEntries(
        Object.entries(scope).map(([field, value]) => [`scope.${field}`, value]),
      );
      const before = await store.findOne({ accountId, role, ...place }, { session });
      if (before === null) {
        const record: GivenGrantRecord = {
          _id: new ObjectId(),
          accountId,
          role,
          scope,
          validFrom: now,
          validUntil,
          grantedBy,
          createdAt: now,
        };
        await store.insertOne(record, { session });
        return record;
      }
      if (isNow(before)) return undefined;
      const again = await store.findOneAndUpdate(
        { _id: before._id },
        { $set: { validFrom: now, validUntil, grantedBy }, $unset: { remindedAt: 1 } },
        { session, returnDocument: 'after' },
      );
      return again as GivenGrantRecord;
    },
    async giveOwner(accountId: string, sellerId: string, session: ClientSession) {
      const now = clock.now();
      const made = await sellerGrants.updateOne(
        { accountId, role: ACCOUNT_OWNER_ROLE, sellerId },
        { $setOnInsert: { validFrom: now, createdAt: now } },
        { upsert: true, ...timeOf(session) },
      );
      return made.upsertedCount === 1;
    },
    async ofSeller(accountId: string) {
      const now = clock.now();
      const [owned, staffed] = await Promise.all([
        sellerGrants.find({ accountId, validFrom: { $lte: now } }, timeOf()).toArray(),
        storeGrants.findOne({ accountId }, timeOf()),
      ]);
      if (staffed !== null) {
        const { role, sellerId, validFrom, validUntil } = staffed;
        // Taken away or past its last day, it leaves nothing: neither the store nor the account's own.
        if (validFrom > now || validUntil <= now) return [];
        const time = { validFrom: validFrom.getTime(), validUntil: validUntil.getTime() };
        return storeStaffGrants(role, sellerId).map((grant) => ({ ...grant, ...time }));
      }
      return [
        ...ownGrantsOf('seller'),
        ...owned.flatMap(({ sellerId, validFrom }) =>
          accountOwnerGrants(sellerId).map((grant) => ({
            ...grant,
            validFrom: validFrom.getTime(),
          })),
        ),
      ];
    },
    async ownsStore(accountId: string, sellerId: string, session: ClientSession) {
      const kept = await sellerGrants.updateOne(
        { accountId, role: ACCOUNT_OWNER_ROLE, sellerId },
        { $inc: { kept: 1 } },
        timeOf(session),
      );
      return kept.matchedCount === 1;
    },
    async ownersOf(sellerIds: readonly string[]) {
      const found = await sellerGrants
        .find({ sellerId: { $in: [...sellerIds] }, role: ACCOUNT_OWNER_ROLE }, timeOf())
        .toArray();
      return new Map(found.map(({ sellerId, accountId }) => [sellerId, accountId]));
    },
    async givenGrant(accountId: string, grantId: string) {
      const [found] = await given({
        _id: ObjectId.createFromHexString(grantId),
        accountId,
        ...inForce(clock.now()),
      });
      return found;
    },
    async moveEnd(grant: GivenGrantRecord, validUntil: Date, session: ClientSession) {
      const moved = await storeOf(grant.role).updateOne(
        { _id: grant._id, validUntil: grant.validUntil },
        { $set: { validUntil }, $unset: { remindedAt: 1 } },
        { session },
      );
      return moved.matchedCount === 1;
    },
    async anyLeft({ accountId, role }: GivenGrantRecord, session: ClientSession) {
      const left = await storeOf(role).updateMany(
        { accountId, ...inForce(clock.now()) },
        { $inc: { kept: 1 } },
        timeOf(session),
      );
      return left.matchedCount > 0;
    },
    async ofAccounts(accountIds: readonly string[]) {
      return inAll((from) =>
        from
          .find({ accountId: { $in: [...accountIds] } }, timeOf())
          .sort({ _id: 1 })
          .toArray(),
      );
    },
    async accountsOf(role: StaffAccountRole | SubRoleId) {
      return storeOf(role).distinct('accountId', { role }, timeOf());
    },
    async inPlaces(scopes: readonly AreaScope[]) {
      const byLevel = Map.groupBy(scopes, (scope) => scope.type);
      const found = await Promise.all(
        [...byLevel].map(([level, places]) =>
          placed({ 'scope.id': { $in: places.map(({ id }) => id) }, 'scope.type': level }),
        ),
      );
      return found.flat();
    },
    async stillGives({ accountId, ...role }: RoleFrom, session: ClientSession) {
      const held = await grants
        .find({ accountId, ...inForce(clock.now()) }, timeOf(session))
        .toArray();
      const grant = givingGrant(held, role);
      if (grant === undefined) return false;
      await grants.updateOne({ _id: grant._id }, { $inc: { kept: 1 } }, timeOf(session));
      return true;
    },
    isNow,
    async endingSoon() {
      const now = clock.now();
      return given({
        validFrom: { $lte: now },
        validUntil: { $gt: now, $lte: new Date(now.getTime() + GRANT_ENDING_DAYS * DAY_MS) },
        remindedAt: { $exists: false },
      });
    },
    async reminded(grant: GivenGrantRecord) {
      // Given for longer meanwhile: that end is told of in its own time.
      await storeOf(grant.role).updateOne(
        { _id: grant._id, validUntil: grant.validUntil },
        { $set: { remindedAt: clock.now() } },
      );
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

/** The daily job of the other roles' ends, after Master's. */
export const GRANTS_ENDING_JOB = Object.freeze({
  kind: 'identity.grants.ending',
  at: Object.freeze({ hour: 9, minute: 0 }),
});

/**
 * The id of the email that tells of a grant's end, for a day of the job: a run again of that day asks
 * for the same email, and an end moved away and back is news again on another day.
 */
export const endingId = (
  grant: Pick<GivenGrantRecord, '_id' | 'validUntil'>,
  day: string,
): string =>
  createHash('sha256')
    .update(`${grant._id.toHexString()}:${grant.validUntil.toISOString()}:${day}`)
    .digest('hex')
    .slice(0, 24);

/**
 * Every day, each role that someone gave and that ends within `GRANT_ENDING_DAYS` is told of once (D-545 rule
 * 4): its account by an email, and Master by an alert. A grant is marked once its news went, so a
 * try after a failure tells only of the rest, and the days a long sleep missed tell of none twice.
 * `endingId` keeps the email one when the failure came between it and the mark.
 */
export function grantsEndingJob(
  grants: Grants,
  tell: (grant: GivenGrantRecord, day: string) => Promise<void>,
): TimerHandler {
  return dailyJob({
    ...GRANTS_ENDING_JOB,
    run: async (day) => {
      for (const grant of await grants.endingSoon()) {
        await tell(grant, day);
        await grants.reminded(grant);
      }
    },
  });
}
