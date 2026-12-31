import { defineCollection, type IndexSpec } from '@beautinique/backend-mongo';
import {
  AREA_LEVELS,
  AREA_ROLES,
  NATIONAL_ROLES,
  PERSON_NAME,
  STORE_ROLES,
  type StoreRole,
} from '@beautinique/shared-contracts';
import type { Document, ObjectId } from 'mongodb';

import { SUB_ROLE_PATTERN, type GivenRole, type GivenScope } from './grant-records.ts';

// What the database keeps of an invite. Who may send and accept one is in ./invites.ts, a critical
// place of the mutation runs (scripts/mutation's CRITICAL_PLACES): a schema decides nothing there,
// and as code of the module's load it would run the whole suite for each of its values.

export const INVITES = 'invites';
/** The invites to a sub-role, apart from the others as their grants are (D-546). */
export const SUB_ROLE_INVITES = 'sub_role_invites';
/** The invites to a role for all of India, apart too (D-553 rule 1): they have no place. */
export const NATIONAL_INVITES = 'national_invites';
/** The invites that an Account Owner sends to their own store (D-554), apart too: they have no place. */
export const STORE_INVITES = 'store_invites';
/** Wrong first codes of the authenticator that an invite takes before it is sent again. */
export const INVITE_ATTEMPTS = 5;
/** An invite whose code has ended stays this long, to be sent again, and then goes by itself. */
export const INVITE_KEEP_DAYS = 30;

export interface InviteRecord {
  _id: ObjectId;
  /** SHA-256 of the code: the code itself is only in the email (SR-025). */
  codeHash: string;
  emailNorm: string;
  name: string;
  role: GivenRole;
  scope: GivenScope;
  /** The role's last day once it is accepted, in IST. */
  lastDay: string;
  invitedBy: string;
  /** The new authenticator's secret, encrypted, while it waits for its first code. */
  pendingSecret: string | null;
  attempts: number;
  /** `null` until the email with the code now has gone. */
  sentAt: Date | null;
  /** When the code stops working. */
  expiresAt: Date;
  createdAt: Date;
}

/** An invite to a role of a store (D-554): the store in place of a place, and the rest the same. */
export interface StoreInviteRecord extends Omit<InviteRecord, 'role' | 'scope'> {
  role: StoreRole;
  sellerId: string;
}

const IN_A_PLACE: Document = {
  bsonType: 'object',
  required: ['type', 'id'],
  properties: {
    type: { enum: [...AREA_LEVELS] },
    id: { bsonType: 'string', pattern: '^[1-9][0-9]{0,5}$' },
  },
};

// What an invite is to: a role in a place or for all of India, or a role of one store.
type InviteTo = { scope: Document } | { sellerId: Document };

const invitesNamed = (
  name: string,
  role: Document,
  to: InviteTo,
  more: readonly IndexSpec[] = [],
) =>
  defineCollection({
    name,
    retention: 'tech',
    schema: {
      bsonType: 'object',
      required: [
        'codeHash',
        'emailNorm',
        'name',
        'role',
        ...Object.keys(to),
        'lastDay',
        'invitedBy',
        'pendingSecret',
        'attempts',
        'sentAt',
        'expiresAt',
        'createdAt',
      ],
      properties: {
        codeHash: { bsonType: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
        emailNorm: { bsonType: 'string', minLength: 3, maxLength: 254 },
        name: { bsonType: 'string', minLength: PERSON_NAME.min, maxLength: PERSON_NAME.max },
        role,
        ...to,
        lastDay: { bsonType: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
        invitedBy: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
        pendingSecret: { bsonType: ['string', 'null'] },
        attempts: { bsonType: 'int', minimum: 0, maximum: INVITE_ATTEMPTS },
        sentAt: { bsonType: ['date', 'null'] },
        expiresAt: { bsonType: 'date' },
        createdAt: { bsonType: 'date' },
      },
    },
    indexes: [
      // An email has one invite: it is sent again, never made twice.
      { name: 'emailNorm_unique', key: { emailNorm: 1 }, unique: true },
      { name: 'codeHash_unique', key: { codeHash: 1 }, unique: true },
      {
        name: 'expiresAt_ttl',
        key: { expiresAt: 1 },
        expireAfterSeconds: INVITE_KEEP_DAYS * 24 * 3600,
      },
      ...more,
    ],
    expiry: { ttlIndex: 'expiresAt_ttl' },
    accountDelete: {
      none: 'An invite is of an email with no account yet: it goes when it is accepted, cancelled or old.',
    },
  });

/** The staff's invites (TASK 08 §3.17, D-545): a role in a place, waiting for its person. */
export const invitesCollection = invitesNamed(
  INVITES,
  { enum: [...AREA_ROLES] },
  { scope: IN_A_PLACE },
);

/** The invites to a sub-role (D-546), of the same shape. */
export const subRoleInvitesCollection = invitesNamed(
  SUB_ROLE_INVITES,
  { bsonType: 'string', pattern: SUB_ROLE_PATTERN },
  { scope: IN_A_PLACE },
  // Those of one sub-role: how many wait, and whether it can be deleted.
  [{ name: 'role', key: { role: 1 } }],
);

/** The invites to a role for all of India (D-553 rule 1), of the same shape with no place. */
export const nationalInvitesCollection = invitesNamed(
  NATIONAL_INVITES,
  { enum: [...NATIONAL_ROLES] },
  {
    scope: {
      bsonType: 'object',
      required: ['type'],
      properties: { type: { enum: ['national'] } },
    },
  },
);

/** The invites of the stores (D-554), each to a role of one store. */
export const storeInvitesCollection = invitesNamed(
  STORE_INVITES,
  { enum: [...STORE_ROLES] },
  { sellerId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' } },
  // Those of one store: its list, and how many people it may still have.
  [{ name: 'sellerId', key: { sellerId: 1 } }],
);
