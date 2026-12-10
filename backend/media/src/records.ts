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
  /** Where the file is: the provider's public id (public: the asset id, in its purpose's folder) or the storage's key (private: `<folder>/<asset id>`). */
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
      // An account's delete takes its id off its uploads (docs/ARCHITECTURE.md §10.3 rule 10).
      name: 'accountId',
      key: { accountId: 1 },
      partialFilterExpression: { accountId: { $exists: true } },
    },
  ],
  expiry: { job: 'media.retention' },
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
