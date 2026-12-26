import { defineCollection } from '@beautinique/backend-mongo';
import { AREA_ROLE_LEVELS, type AreaLevel, type AreaRole } from '@beautinique/shared-contracts';
import type { ObjectId } from 'mongodb';

// What the database keeps of the roles and the grants. Who may do what, and where, is in
// ./grants.ts, a critical place of the mutation runs (scripts/mutation's CRITICAL_PLACES): a schema
// decides nothing there, and as code of the module's load it would run the whole suite for each of
// its values.

export const ROLES = 'roles';
export const GRANTS = 'grants';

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
  /** All of India for Master; a place, by its LGD code, for a role of an area. */
  scope: { type: 'global' } | AreaScope;
  /** From when it is in force: given again after its end, it starts anew. */
  validFrom: Date;
  /** Every grant ends (SR-037). */
  validUntil: Date;
  /** The account that gave it, or `null` for the laptop's command. */
  grantedBy: string | null;
  createdAt: Date;
  /** When its account and Master were told that it ends soon (D-545 rule 4). */
  remindedAt?: Date;
  /** How often another place of the account was taken away while this one stayed (`anyLeft`). */
  kept?: number;
}

/** The scope of a role of an area: its place. */
export interface AreaScope {
  type: AreaLevel;
  id: string;
}

/** A grant of a role of an area. */
export type AreaGrantRecord = GrantRecord & { role: AreaRole; scope: AreaScope };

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
        properties: {
          type: { enum: ['global', ...Object.values(AREA_ROLE_LEVELS)] },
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
    // One record of a role in a place for each account, however often it is given and taken away.
    {
      name: 'accountId_role_place_unique',
      key: { accountId: 1, role: 1, 'scope.type': 1, 'scope.id': 1 },
      unique: true,
      partialFilterExpression: { 'scope.id': { $exists: true } },
    },
  ],
  // It says which role the account has (D-017), so it is as old as the account; audit has its history.
  expiry: { never: 'A grant that has ended stays with its account, and goes with it.' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db.collection(GRANTS).deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});
