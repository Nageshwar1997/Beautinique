import { randomBytes } from 'node:crypto';

import { defineCollection } from '@beautinique/backend-mongo';
import {
  MEDIA_DAY_LIMITS,
  MEDIA_FILE_TYPES,
  MEDIA_VISIBILITIES,
  SERVICES,
  type MediaDayLimit,
  type MediaFileType,
  type MediaVisibility,
  type Service,
} from '@beautinique/shared-contracts';

export const ASSETS = 'assets';
export const UPLOAD_DAYS = 'upload_days';
export const UNKNOWN_FILES = 'unknown_files';

/** The random part of a checked private file's key: 9 bytes, 12 base64url characters. */
const KEPT_SUFFIX_BYTES = 9;

/**
 * The key a checked private file is kept at (SR-062, D-499): its upload's key and a random suffix,
 * so no upload URL was ever signed for it and a late PUT to the upload's key never reaches it.
 * The suffix is new for each try, so of two tries at once the one that loses removes only its own.
 */
export function keptKeyOf(uploadKey: string): string {
  return `${uploadKey}.${randomBytes(KEPT_SUFFIX_BYTES).toString('base64url')}`;
}

/** The upload's key a kept key was made from (itself for an upload's key). */
export function uploadKeyOf(key: string): string {
  const dot = key.indexOf('.', key.lastIndexOf('/') + 1);
  return dot === -1 ? key : key.slice(0, dot);
}

/**
 * The asset id a private file's name names (the key after its folder): all of it for an upload's
 * key, the part before the dot for a kept one. An asset id is base64url, never with a dot.
 */
export function assetIdOfName(name: string): string {
  const dot = name.indexOf('.');
  return dot === -1 ? name : name.slice(0, dot);
}

/** The daily job that deletes the files whose time is up (TASK 06 §3.4, D-497 rule 1). */
export const RETENTION_JOB = Object.freeze({
  kind: 'media.retention.daily',
  at: Object.freeze({ hour: 3, minute: 0 }),
});

/** The weekly match of the provider's and the storage's lists with the records (D-497 rule 2). */
export const MATCH_JOB = Object.freeze({
  kind: 'media.match.weekly',
  at: Object.freeze({ hour: 4, minute: 0 }),
});

/**
 * A file's states (docs/ARCHITECTURE.md §7 rule 2): signed and waiting for the file (`uploaded`),
 * checked (`ready`), joined to its owner's record (`attached`), on its way out (`deleting`), gone
 * (`deleted`), or turned back (`rejected`, its file removed).
 */
export const ASSET_STATES = [
  'uploaded',
  'ready',
  'attached',
  'deleting',
  'deleted',
  'rejected',
] as const;
export type AssetState = (typeof ASSET_STATES)[number];

/** Why a file was turned back: its bytes are of another type, or it is larger than it may be. */
export const REJECT_REASONS = ['type', 'size'] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];

/**
 * One file's record (TASK 06 §3.1 rule 2): its owner, purpose and place, its type and size, and its
 * state. Business data holds only its id (SR-062); the key is where the file is, never a URL.
 */
export interface AssetRecord {
  /** The asset id: random, 22 characters of base64url. */
  _id: string;
  owner: { service: Service; recordId: string | null };
  purpose: string;
  visibility: MediaVisibility;
  /** Who uploaded it, for the day's limit and AC-MEDIA-3; gone when the account is deleted. */
  accountId?: string;
  dayLimit: MediaDayLimit;
  /** The type the upload was signed for; a file of another type is rejected. */
  type: MediaFileType;
  /** The size it was signed for, then the size of the file as it is kept. */
  bytes: number;
  /**
   * Where the file is: the provider's public id (public: the asset id, in its purpose's folder) or
   * the storage's key (private: `<folder>/<asset id>` for the upload, then `<folder>/<asset
   * id>.<suffix>` once the file is checked, D-499).
   */
  key: string;
  /** SHA-256 of the file's bytes, in hex, once the service read them (private files, SR-055). */
  hash: string | null;
  state: AssetState;
  rejectReason?: RejectReason;
  /** Until when the signed upload works. */
  uploadExpiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
  readyAt?: Date;
  attachedAt?: Date;
  /** When a private image's encode was queued; gone once it ends (TASK 06 §3.3 rule 2). */
  encodeAt?: Date;
  /**
   * When the owner service wants the attached file gone (D-497 rule 1): the daily job deletes it
   * from then on. None: kept until the owner service says.
   */
  deleteAt?: Date;
  /** When the file was deleted; the record stays `DELETED_RECORD_DAYS`, then goes (D-497 rule 3). */
  deletedAt?: Date;
}

/** The files' records, kept until their purpose's time and then the hold's (TASK 06 §5). */
export const assetsCollection = defineCollection({
  name: ASSETS,
  retention: 'case',
  schema: {
    bsonType: 'object',
    required: [
      '_id',
      'owner',
      'purpose',
      'visibility',
      'dayLimit',
      'type',
      'bytes',
      'key',
      'hash',
      'state',
      'uploadExpiresAt',
      'createdAt',
      'updatedAt',
    ],
    properties: {
      _id: { bsonType: 'string', pattern: '^[A-Za-z0-9_-]{22}$' },
      owner: {
        bsonType: 'object',
        required: ['service', 'recordId'],
        properties: {
          service: { enum: [...SERVICES] },
          recordId: { bsonType: ['string', 'null'] },
        },
      },
      purpose: { bsonType: 'string' },
      visibility: { enum: [...MEDIA_VISIBILITIES] },
      accountId: { bsonType: 'string' },
      dayLimit: { enum: [...MEDIA_DAY_LIMITS] },
      type: { enum: [...MEDIA_FILE_TYPES] },
      bytes: { bsonType: ['int', 'long'], minimum: 0 },
      key: { bsonType: 'string' },
      hash: { bsonType: ['string', 'null'] },
      state: { enum: [...ASSET_STATES] },
      rejectReason: { enum: [...REJECT_REASONS] },
      uploadExpiresAt: { bsonType: 'date' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' },
      encodeAt: { bsonType: 'date' },
      deleteAt: { bsonType: 'date' },
      deletedAt: { bsonType: 'date' },
    },
  },
  indexes: [
    {
      // The private images whose encode is queued, for the ticker's requeue (R-010).
      name: 'encodeAt',
      key: { encodeAt: 1 },
      partialFilterExpression: { encodeAt: { $exists: true } },
    },
    {
      // The daily job's states: the uploads never joined, the files to delete, the old records.
      name: 'state_updatedAt',
      key: { state: 1, updatedAt: 1 },
    },
    {
      // The attached files whose time is up (D-497 rule 1).
      name: 'deleteAt',
      key: { deleteAt: 1 },
      partialFilterExpression: { deleteAt: { $exists: true } },
    },
    {
      // The files of one owner's record, for its delete date (D-497 rule 1).
      name: 'ownerRecordId_purpose',
      key: { 'owner.recordId': 1, purpose: 1 },
      partialFilterExpression: { 'owner.recordId': { $type: 'string' } },
    },
    {
      // An account's delete takes its id off its uploads (docs/ARCHITECTURE.md §10.3 rule 10).
      name: 'accountId',
      key: { accountId: 1 },
      partialFilterExpression: { accountId: { $exists: true } },
    },
  ],
  expiry: { job: RETENTION_JOB.kind },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection(ASSETS)
        .updateMany(
          { accountId: accountId.toHexString() },
          { $unset: { accountId: '' } },
          { session },
        );
    },
  },
});

/**
 * One account's uploads of one IST day, in one day limit (SR-008, D-495 rule 4): signed files and
 * their signed bytes, counted when the upload is signed, whether the file ever comes or not.
 */
export interface UploadDayRecord {
  /** `<account id>:<IST day>:<day limit>`. */
  _id: string;
  accountId: string;
  files: number;
  bytes: number;
  expireAt: Date;
}

/** The days' counts, gone two days after their day. */
export const uploadDaysCollection = defineCollection({
  name: UPLOAD_DAYS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['_id', 'accountId', 'files', 'bytes', 'expireAt'],
    properties: {
      _id: { bsonType: 'string' },
      accountId: { bsonType: 'string' },
      files: { bsonType: 'int', minimum: 0 },
      bytes: { bsonType: ['int', 'long'], minimum: 0 },
      expireAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'accountId', key: { accountId: 1 } },
    { name: 'expireAt_ttl', key: { expireAt: 1 }, expireAfterSeconds: 0 },
  ],
  expiry: { ttlIndex: 'expireAt_ttl' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection(UPLOAD_DAYS)
        .deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

/** Where a file the match found is: the provider (public) or the private storage. */
export type FilePlace = MediaVisibility;

/**
 * A file that the weekly match found with no live record (D-497 rule 2): marked the first time,
 * deleted if the next match finds it so again. Gone once the file is gone or known again.
 */
export interface UnknownFileRecord {
  /** `<place>/<key>`: `public/<folder>/<public id>` or `private/<storage key>`. */
  _id: string;
  place: FilePlace;
  /** The provider's folder, or the storage key's folder: a purpose's. */
  folder: string;
  /** The provider's public id, or the storage's key. */
  key: string;
  /** The IST day of the match that first found it. */
  seenOn: string;
  seenAt: Date;
}

/** The files the match found with no record, until the next match (D-497 rule 2). */
export const unknownFilesCollection = defineCollection({
  name: UNKNOWN_FILES,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['_id', 'place', 'folder', 'key', 'seenOn', 'seenAt'],
    properties: {
      _id: { bsonType: 'string' },
      place: { enum: [...MEDIA_VISIBILITIES] },
      folder: { bsonType: 'string' },
      key: { bsonType: 'string' },
      seenOn: { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      seenAt: { bsonType: 'date' },
    },
  },
  indexes: [],
  expiry: { job: MATCH_JOB.kind },
  accountDelete: { none: 'A mark holds a place, a key and a day: no account.' },
});
