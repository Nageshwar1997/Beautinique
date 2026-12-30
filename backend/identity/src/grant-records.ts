import { defineCollection, type CollectionSpec, type IndexSpec } from '@beautinique/backend-mongo';
import {
  AREA_LEVELS,
  AREA_ROLES,
  NATIONAL_ROLES,
  SUB_ROLE_NAME,
  type AreaLevel,
  type AreaRole,
  type NationalRole,
  type SubRoleId,
} from '@beautinique/shared-contracts';
import type { Document, ObjectId } from 'mongodb';

// What the database keeps of the roles and the grants. Who may do what, and where, is in
// ./grants.ts, a critical place of the mutation runs (scripts/mutation's CRITICAL_PLACES): a schema
// decides nothing there, and as code of the module's load it would run the whole suite for each of
// its values.

export const ROLES = 'roles';
export const GRANTS = 'grants';
/**
 * The grants of the sub-roles, apart from the others (D-546): the release before them reads the
 * grants of its own roles only, so after a rollback to it these open nothing and break no list.
 */
export const SUB_ROLE_GRANTS = 'sub_role_grants';
/** The grants for all of India (D-553 rule 1), apart from the others for the same reason: they have no place. */
export const NATIONAL_GRANTS = 'national_grants';
/** The roles of the sellers' people in their own store (D-553 rule 7): no staff, and no end. */
export const SELLER_GRANTS = 'seller_grants';

/** A role that is given in a place: one of an area, or a sub-role under one. */
export type PlaceRole = AreaRole | SubRoleId;
/** Every role that a staff account is given: in a place, or for all of India. */
export type GivenRole = PlaceRole | NationalRole;

/** The ids of the sub-roles, for a validator. */
export const SUB_ROLE_PATTERN = `^(${AREA_ROLES.join('|')})[a-f0-9]{24}$`;

export interface RoleRecord {
  /** The role's name. */
  _id: string;
  permissions: string[];
  /** Written by the release step from the code; Master's sub-roles are not. */
  system: boolean;
}

/** A sub-role that Master made (TASK 08 §3.18, D-546); its id says which role it is under. */
export interface SubRoleRecord extends RoleRecord {
  _id: SubRoleId;
  /** What Master chose of its role's choices: what every sub-role has is in the code. */
  permissions: string[];
  system: false;
  name: string;
  /** The name as two are compared, while the sub-role is there. */
  nameKey?: string;
  createdAt: Date;
  /** Its last change, which the next one names. */
  updatedAt: Date;
  /** It was deleted: the record stays, for the name of the accounts that had it. */
  deletedAt?: Date;
  /** How often it was given or offered: each gives way to a deletion at the same moment. */
  held?: number;
}

export interface GrantRecord {
  _id: ObjectId;
  accountId: string;
  role: string;
  /** The whole system for Master; a place, by its LGD code, for a role of an area; or all of India. */
  scope: { type: 'global' } | GivenScope;
  /** From when it is in force: given again after its end, it starts anew. */
  validFrom: Date;
  /** Every grant ends (SR-037). */
  validUntil: Date;
  /** The account that gave it, or `null` for the laptop's command. */
  grantedBy: string | null;
  createdAt: Date;
  /** When its account and Master were told that it ends soon (D-545 rule 4). */
  remindedAt?: Date;
  /**
   * How often this one had to stay as it was for another change: another place of the account taken
   * away (`anyLeft`), or an invite that its account sent accepted (`stillGives`).
   */
  kept?: number;
}

/** The scope of a role of an area: its place. */
export interface AreaScope {
  type: AreaLevel;
  id: string;
}

/** The scope of a role for all of India. */
export interface NationalScope {
  type: 'national';
}
/** Where a role is given. */
export type GivenScope = AreaScope | NationalScope;

/** A grant of a role of an area. */
export type AreaGrantRecord = GrantRecord & { role: PlaceRole; scope: AreaScope };
/** A grant that staff are given by others: every one but Master's own. */
export type GivenGrantRecord = GrantRecord & { role: GivenRole; scope: GivenScope };

/** The role of a seller's account in its own store (D-553 rule 7). */
export const ACCOUNT_OWNER_ROLE = 'accountOwner';

/** A role of a seller's person in the store: it has no end of its own (D-553 rule 7). */
export interface SellerGrantRecord {
  _id: ObjectId;
  accountId: string;
  role: typeof ACCOUNT_OWNER_ROLE;
  sellerId: string;
  validFrom: Date;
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
      name: { bsonType: 'string', minLength: SUB_ROLE_NAME.min, maxLength: SUB_ROLE_NAME.max },
      nameKey: { bsonType: 'string', minLength: 1 },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' },
      deletedAt: { bsonType: 'date' },
      held: { bsonType: 'int', minimum: 1 },
    },
  },
  indexes: [
    // Two sub-roles at once with one name: the database lets one of them in.
    {
      name: 'nameKey_unique',
      key: { nameKey: 1 },
      unique: true,
      partialFilterExpression: { nameKey: { $exists: true } },
    },
  ],
  expiry: { never: 'A role stays while the code or Master has it.' },
  accountDelete: { none: 'A role is a set of permissions, of no account.' },
});

const ACCOUNT = { bsonType: 'string', pattern: '^[a-f0-9]{24}$' } as const;
const goesWithAccount = (name: string): CollectionSpec['accountDelete'] => ({
  run: async ({ db, session, accountId }) => {
    await db.collection(name).deleteMany({ accountId: accountId.toHexString() }, { session });
  },
});

const grantsNamed = (
  name: string,
  role: Document,
  scopes: readonly string[],
  more: readonly IndexSpec[],
) =>
  defineCollection({
    name,
    retention: 'account',
    schema: {
      bsonType: 'object',
      required: ['accountId', 'role', 'scope', 'validFrom', 'validUntil', 'grantedBy', 'createdAt'],
      properties: {
        accountId: ACCOUNT,
        role,
        scope: {
          bsonType: 'object',
          required: ['type'],
          properties: {
            type: { enum: [...scopes] },
            id: { bsonType: 'string', pattern: '^[1-9][0-9]{0,5}$' },
          },
        },
        validFrom: { bsonType: 'date' },
        validUntil: { bsonType: 'date' },
        grantedBy: { bsonType: ['string', 'null'] },
        createdAt: { bsonType: 'date' },
        remindedAt: { bsonType: 'date' },
        kept: { bsonType: 'int', minimum: 1 },
      },
    },
    indexes: [
      { name: 'accountId', key: { accountId: 1 } },
      { name: 'role_validUntil', key: { role: 1, validUntil: 1 } },
      ...more,
    ],
    // It says which role the account has (D-017), so it is as old as the account; audit has its history.
    expiry: { never: 'A grant that has ended stays with its account, and goes with it.' },
    accountDelete: goesWithAccount(name),
  });

const IN_PLACES: readonly IndexSpec[] = [
  // One record of a role in a place for each account, however often it is given and taken away.
  {
    name: 'accountId_role_place_unique',
    key: { accountId: 1, role: 1, 'scope.type': 1, 'scope.id': 1 },
    unique: true,
    partialFilterExpression: { 'scope.id': { $exists: true } },
  },
  // Who has, or had, a role in the places of an area: a State Admin's and a Super Admin's list.
  { name: 'place', key: { 'scope.id': 1, 'scope.type': 1 } },
];

/** The grants (docs/ARCHITECTURE.md §11 rule 3): an account, a role, a scope and a time. */
export const grantsCollection = grantsNamed(
  GRANTS,
  { bsonType: 'string' },
  ['global', ...AREA_LEVELS],
  IN_PLACES,
);

/** The grants of the sub-roles (D-546), of the same shape, each in a place. */
export const subRoleGrantsCollection = grantsNamed(
  SUB_ROLE_GRANTS,
  { bsonType: 'string', pattern: SUB_ROLE_PATTERN },
  AREA_LEVELS,
  // The daily job's: those of every sub-role that end soon.
  [...IN_PLACES, { name: 'validUntil', key: { validUntil: 1 } }],
);

/** The grants for all of India (D-553 rule 1), of the same shape with no place. */
export const nationalGrantsCollection = grantsNamed(
  NATIONAL_GRANTS,
  { enum: [...NATIONAL_ROLES] },
  ['national'],
  // One record of the role for each account, however often it is given and taken away.
  [{ name: 'accountId_role_unique', key: { accountId: 1, role: 1 }, unique: true }],
);

/** The roles of the sellers' people (D-553 rule 7): the account, the role and the seller. */
export const sellerGrantsCollection = defineCollection({
  name: SELLER_GRANTS,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: ['accountId', 'role', 'sellerId', 'validFrom', 'createdAt'],
    properties: {
      accountId: ACCOUNT,
      role: { enum: [ACCOUNT_OWNER_ROLE] },
      sellerId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      validFrom: { bsonType: 'date' },
      createdAt: { bsonType: 'date' },
    },
  },
  indexes: [
    // The news of one approval that comes twice gives one role.
    {
      name: 'accountId_role_sellerId_unique',
      key: { accountId: 1, role: 1, sellerId: 1 },
      unique: true,
    },
    { name: 'sellerId', key: { sellerId: 1 } },
  ],
  expiry: {
    never:
      'The role of a store lasts as long as the store: it goes when that closes, or with its account.',
  },
  accountDelete: goesWithAccount(SELLER_GRANTS),
});
