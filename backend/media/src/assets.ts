import { createHash, randomBytes } from 'node:crypto';

import {
  detectFileType,
  FILE_TYPES,
  MAX_UPLOAD_BYTES,
  MediaError,
  PRIVATE_URL_TTL_SECONDS,
  UPLOAD_URL_TTL_SECONDS,
  type ImageType,
  type MediaProvider,
  type ObjectStorage,
} from '@beautinique/backend-media';
import { timeOf } from '@beautinique/backend-mongo';
import { notFound, serviceUnavailable, validationFailed } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import type { MediaFileType, MediaPurpose } from '@beautinique/shared-contracts';
import type { Db, Filter, UpdateResult } from 'mongodb';

import type { UploadDays } from './days.ts';
import { EncodeRefused, type ImageEncoder } from './encode.ts';
import { dayLimitReached, notReady, tooLarge, typeNotAllowed, uploadExpired } from './errors.ts';
import type { MediaLogger } from './logger.ts';
import {
  ASSETS,
  keptKeyOf,
  uploadKeyOf,
  type AssetRecord,
  type AssetState,
  type RejectReason,
} from './records.ts';
import { createTurns } from './turns.ts';

/** How long a provider's 503 asks the caller to wait. */
export const PROVIDER_RETRY_SECONDS = 30;

/** What the owner service and its app learn of a file: never its key or a URL. */
export interface AssetView {
  assetId: string;
  purpose: string;
  state: AssetState;
  type: MediaFileType;
  bytes: number;
  rejectReason: RejectReason | null;
}

/** Where and how the client sends the file: a form to the provider, or a PUT to the storage. */
export type UploadTarget =
  | { method: 'POST'; url: string; fields: Readonly<Record<string, string>> }
  | { method: 'PUT'; url: string; headers: Readonly<Record<string, string>> };

export interface SignedAsset {
  assetId: string;
  upload: UploadTarget;
  expiresAt: Date;
}

export interface Assets {
  /** A signed upload for one file of a purpose (§3.1 rule 1): its record first, `uploaded`. */
  sign(input: {
    purpose: string;
    accountId: string;
    type: MediaFileType;
    bytes: number;
  }): Promise<SignedAsset>;
  /**
   * Looks at the file as the provider has it: `ready`, or `rejected` and removed (§3.1 rule 1). A
   * private image stays `uploaded` while its encode is on the heavy queue (§3.3 rule 2).
   */
  confirm(input: { assetId: string; purpose: string }): Promise<AssetView>;
  /** The heavy job's work: a private image encoded again in its place, then `ready` (§3.3 rule 2). */
  encode(assetId: string): Promise<void>;
  /** The private images whose encode is queued, oldest first: what the ticker puts back (R-010). */
  pendingEncodes(limit: number): Promise<string[]>;
  status(input: { assetId: string; purpose: string }): Promise<AssetView>;
  /** Joins a `ready` file to its owner's record, for the account that uploaded it (AC-MEDIA-3). */
  attach(input: {
    assetId: string;
    purpose: string;
    accountId: string;
    recordId: string;
  }): Promise<AssetView>;
  /** A short URL of a private file of the record, after the owner service allowed it (SR-062). */
  privateUrl(input: {
    assetId: string;
    purpose: string;
    recordId: string;
  }): Promise<{ url: string; expiresAt: Date }>;
  /** The public URLs of the purpose's ready or attached images, through one named transformation. */
  publicUrls(input: {
    assetIds: readonly string[];
    purpose: string;
    transformation: string;
  }): Promise<Record<string, string>>;
  /**
   * The owner's delete date for the attached files of its record (D-497 rule 1): a date to come
   * is kept for the daily job, today's or a past one sends them to `deleting` at once, and `null`
   * keeps them until the owner says. The last date given stands. Only the purpose's attached files
   * of the record (or of `assetIds` among them); the count of those it found.
   */
  setDeleteAt(input: {
    purpose: string;
    recordId: string;
    assetIds?: readonly string[];
    deleteAt: Date | null;
  }): Promise<number>;
}

export interface AssetsOptions {
  db: Db;
  clock: Clock;
  provider: MediaProvider;
  storage: ObjectStorage;
  /** The purposes by name (`MEDIA_PURPOSES` live). */
  purposes: ReadonlyMap<string, MediaPurpose>;
  /** The named transformations (`MEDIA_TRANSFORMATIONS` live). */
  transformations: ReadonlySet<string>;
  days: UploadDays;
  logger: MediaLogger;
  /** Encodes a private image again before it is ready (D-495 rule 2). */
  encoder: ImageEncoder;
  /** Puts a private image's encode on the heavy queue, once its record says so. */
  queueEncode: (assetId: string) => Promise<void>;
  /**
   * The type the provider keeps every public image in (`webp` live, D-496), or `null` when it
   * keeps the file as it came (the laptop's `local` provider).
   */
  publicKeptType: ImageType | null;
}

const viewOf = (record: AssetRecord): AssetView => ({
  assetId: record._id,
  purpose: record.purpose,
  state: record.state,
  type: record.type,
  bytes: record.bytes,
  rejectReason: record.rejectReason ?? null,
});

/** The largest file of a type in a purpose: the purpose's own limit, or the type's (SR-061). */
export function maxBytesOf(purpose: MediaPurpose, type: MediaFileType): number {
  const ofType = MAX_UPLOAD_BYTES[FILE_TYPES[type].family];
  return purpose.maxBytes === undefined ? ofType : Math.min(purpose.maxBytes, ofType);
}

/** A provider that is down is a 503 to the caller, not a 500; any other error goes up as it is. */
export async function throughProvider<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof MediaError && error.kind === 'unavailable') {
      throw serviceUnavailable(PROVIDER_RETRY_SECONDS);
    }
    throw error;
  }
}

type FileCheck =
  | { kind: 'missing' }
  | { kind: 'rejected'; reason: RejectReason }
  | {
      kind: 'ok';
      type: MediaFileType;
      bytes: number;
      hash: string | null;
      /** A private file's bytes as they were checked: the very bytes it is kept as (D-499). */
      body: Uint8Array | null;
    };

export function createAssets(options: AssetsOptions): Assets {
  const { clock, provider, storage, purposes, transformations, days, logger, encoder } = options;
  const { publicKeptType } = options;
  const assets = options.db.collection<AssetRecord>(ASSETS);
  // A private file is held whole while it is checked or encoded, so one at a time in the process: a
  // few at once would pass the 512 MB that every service shares (R-007). One file of 30 MB (a video)
  // takes nearly all that is free: a purpose of such files needs a check that streams them first.
  const inTurn = createTurns();

  const purposeOf = (name: string): MediaPurpose => {
    const purpose = purposes.get(name);
    if (purpose === undefined) {
      throw validationFailed([
        { path: 'purpose', message: 'purpose is not a purpose of the list.' },
      ]);
    }
    return purpose;
  };

  /** The record of the purpose's file; another purpose's file is not found, so it says nothing (AC-MEDIA-3). */
  const recordOf = async (assetId: string, purpose: string): Promise<AssetRecord> => {
    const record = await assets.findOne({ _id: assetId }, timeOf());
    if (record?.purpose !== purpose) throw notFound();
    return record;
  };

  /** The file as it came: a public image from the provider, a private file from the storage. */
  const checkFile = async (record: AssetRecord, purpose: MediaPurpose): Promise<FileCheck> => {
    if (record.visibility === 'public') {
      const asset = await throughProvider(() => provider.getAsset(record.key));
      if (asset === null) return { kind: 'missing' };
      // A provider that turns each image into one type checked what came against the purpose
      // (`allowed_formats`, signed by media); what it keeps in another type did not come through.
      const typeOk =
        publicKeptType === null
          ? purpose.types.includes(asset.type)
          : asset.type === publicKeptType;
      if (!typeOk) return { kind: 'rejected', reason: 'type' };
      if (asset.bytes > maxBytesOf(purpose, asset.type))
        return { kind: 'rejected', reason: 'size' };
      return { kind: 'ok', type: asset.type, bytes: asset.bytes, hash: null, body: null };
    }
    const stored = await throughProvider(() => storage.head('private', record.key));
    if (stored === null) return { kind: 'missing' };
    // The PUT was signed for this size and type; anything else did not come through it (SR-062).
    if (stored.bytes !== record.bytes || stored.bytes > maxBytesOf(purpose, record.type)) {
      return { kind: 'rejected', reason: 'size' };
    }
    if (stored.contentType !== FILE_TYPES[record.type].contentType) {
      return { kind: 'rejected', reason: 'type' };
    }
    const bytes = await throughProvider(() => storage.read('private', record.key));
    if (detectFileType(bytes) !== record.type) return { kind: 'rejected', reason: 'type' };
    const hash = createHash('sha256').update(bytes).digest('hex');
    return { kind: 'ok', type: record.type, bytes: bytes.byteLength, hash, body: bytes };
  };

  /**
   * Removes a private file that is not the record's (any more): the upload's key once its file is
   * kept at its own (D-499), or the copy of a try that lost. One left behind is no error: the
   * weekly match finds it unknown and deletes it (D-497 rule 2).
   */
  const leaveBehind = async (record: AssetRecord, key: string): Promise<void> => {
    try {
      await storage.remove('private', key);
    } catch (error) {
      logger.warn(
        {
          assetId: record._id,
          purpose: record.purpose,
          error: error instanceof Error ? error.message : String(error),
        },
        'A file was left behind; the weekly match deletes it.',
      );
    }
  };

  const removeFile = (record: AssetRecord): Promise<void> =>
    throughProvider(() =>
      record.visibility === 'public'
        ? provider.remove(record.key)
        : storage.remove('private', record.key),
    );

  /** Moves the record on from `uploaded`; when another call moved it first, its state stands. */
  const settle = async (
    record: AssetRecord,
    change: Partial<AssetRecord>,
  ): Promise<AssetRecord> => {
    const after = await assets.findOneAndUpdate(
      { _id: record._id, state: 'uploaded' },
      { $set: { ...change, updatedAt: clock.now() } },
      { returnDocument: 'after' },
    );
    return after ?? (await recordOf(record._id, record.purpose));
  };

  /**
   * Ends an encode: the record moves on from `uploaded` and its queued mark goes. Whether this
   * encode moved it; another one may have first.
   */
  const settleEncode = async (
    record: AssetRecord,
    change: Partial<AssetRecord>,
  ): Promise<boolean> => {
    const settled = await assets.updateOne(
      { _id: record._id, state: 'uploaded' },
      { $set: { ...change, updatedAt: clock.now() }, $unset: { encodeAt: '' } },
    );
    return settled.modifiedCount === 1;
  };

  /** Queues an encode; when the queue is down, the ticker puts it back later (R-010). */
  const queueEncode = async (assetId: string): Promise<void> => {
    await options.queueEncode(assetId).catch((error: unknown) => {
      logger.warn(
        { assetId, error: error instanceof Error ? error.message : String(error) },
        'An encode was not queued; the ticker will queue it.',
      );
    });
  };

  /** A file that no confirm has checked yet: its record says `uploaded`, with no encode to run. */
  const isUnchecked = (record: AssetRecord): boolean =>
    record.state === 'uploaded' && record.encodeAt === undefined;

  /**
   * Checks an unchecked file and keeps it: gives its record as it is after, `ready`, `rejected`, or
   * still `uploaded` for a private image whose encode is to run.
   */
  const checkUpload = async (record: AssetRecord): Promise<AssetRecord> => {
    if (!isUnchecked(record)) return record;
    const { _id: assetId, purpose: name } = record;
    const check = await checkFile(record, purposeOf(name));
    if (check.kind === 'missing') {
      throw clock.now() > record.uploadExpiresAt ? uploadExpired() : notReady();
    }
    if (check.kind === 'rejected') {
      await removeFile(record);
      logger.warn({ assetId, purpose: name, reason: check.reason }, 'An upload was turned back.');
      return settle(record, { state: 'rejected', rejectReason: check.reason });
    }
    // A private image is kept only as encoded again, with no metadata (SR-062): it is `ready`
    // after the heavy job, not here. The job reads the bytes just checked, copied to a key of
    // their own (D-499): a later PUT through the upload URL cannot reach what it encodes.
    if (record.visibility === 'private' && FILE_TYPES[check.type].family === 'image') {
      let key = record.key;
      if (check.body !== null) {
        key = keptKeyOf(record.key);
        const { body } = check;
        const contentType = FILE_TYPES[check.type].contentType;
        await throughProvider(() => storage.write({ bucket: 'private', key, body, contentType }));
      }
      const now = clock.now();
      const queued = await assets.findOneAndUpdate(
        { _id: record._id, state: 'uploaded', encodeAt: { $exists: false } },
        { $set: { key, encodeAt: now, updatedAt: now } },
        { returnDocument: 'after' },
      );
      if (queued === null) {
        if (key !== record.key) await leaveBehind(record, key);
        return recordOf(record._id, record.purpose);
      }
      if (key !== record.key) await leaveBehind(record, record.key);
      return queued;
    }
    // Any other private file is kept as the bytes just checked, at a key of its own (D-499): its
    // upload URL may still work for minutes, and a later PUT must not swap the checked file.
    if (check.body !== null) {
      const key = keptKeyOf(record.key);
      const { body } = check;
      const contentType = FILE_TYPES[check.type].contentType;
      await throughProvider(() => storage.write({ bucket: 'private', key, body, contentType }));
      const now = clock.now();
      const kept = await assets.findOneAndUpdate(
        { _id: record._id, state: 'uploaded' },
        {
          $set: {
            state: 'ready',
            key,
            type: check.type,
            bytes: check.bytes,
            hash: check.hash,
            readyAt: now,
            updatedAt: now,
          },
        },
        { returnDocument: 'after' },
      );
      if (kept === null) {
        await leaveBehind(record, key);
        return recordOf(record._id, record.purpose);
      }
      await leaveBehind(record, record.key);
      return kept;
    }
    return settle(record, {
      state: 'ready',
      type: check.type,
      bytes: check.bytes,
      hash: check.hash,
      readyAt: clock.now(),
    });
  };

  return {
    async sign({ purpose: name, accountId, type, bytes }) {
      const purpose = purposeOf(name);
      if (!purpose.types.includes(type)) throw typeNotAllowed();
      if (bytes > maxBytesOf(purpose, type)) throw tooLarge();
      if (!(await days.take({ accountId, dayLimit: purpose.dayLimit, bytes }))) {
        throw dayLimitReached(days.secondsToNextDay());
      }
      const now = clock.now();
      const assetId = randomBytes(16).toString('base64url');
      const expiresAt = new Date(now.getTime() + UPLOAD_URL_TTL_SECONDS * 1000);
      const key = purpose.visibility === 'public' ? assetId : `${purpose.folder}/${assetId}`;
      // The record comes first: an upload that is never confirmed is found and cleared (§7 rule 9).
      await assets.insertOne({
        _id: assetId,
        owner: { service: purpose.owner, recordId: null },
        purpose: purpose.name,
        visibility: purpose.visibility,
        accountId,
        dayLimit: purpose.dayLimit,
        type,
        bytes,
        key,
        hash: null,
        state: 'uploaded',
        uploadExpiresAt: expiresAt,
        createdAt: now,
        updatedAt: now,
      });
      if (purpose.visibility === 'public') {
        const signed = await throughProvider(() =>
          provider.signUpload({
            publicId: assetId,
            folder: purpose.folder,
            // A public purpose takes images only (`defineMediaPurpose`, SR-096).
            types: purpose.types as readonly ImageType[],
            expiresAt,
          }),
        );
        return {
          assetId,
          upload: { method: 'POST', url: signed.url, fields: signed.fields },
          expiresAt: signed.expiresAt,
        };
      }
      const put = await throughProvider(() =>
        storage.presignPut({
          bucket: 'private',
          key,
          contentType: FILE_TYPES[type].contentType,
          bytes,
          expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
        }),
      );
      return {
        assetId,
        upload: { method: 'PUT', url: put.url, headers: put.headers },
        expiresAt: put.expiresAt,
      };
    },

    async confirm({ assetId, purpose: name }) {
      const found = await recordOf(assetId, name);
      const waits = found.visibility === 'private' && isUnchecked(found);
      const record = waits
        ? // Read again in its turn: another call may have done it by then.
          await inTurn(async () => checkUpload(await recordOf(assetId, name)))
        : await checkUpload(found);
      // Its encode is to run: queued out of the turn, which the encode takes too, and again at each
      // confirm, in case the queue lost it (one job for each record).
      if (record.state === 'uploaded') await queueEncode(record._id);
      return viewOf(record);
    },

    async status({ assetId, purpose }) {
      return viewOf(await recordOf(assetId, purpose));
    },

    async attach({ assetId, purpose, accountId, recordId }) {
      const record = await recordOf(assetId, purpose);
      // Another account's upload is not found either: a file joins only its uploader's record.
      if (record.accountId !== accountId) throw notFound();
      if (record.state === 'attached' && record.owner.recordId === recordId) return viewOf(record);
      if (record.state !== 'ready') throw notReady();
      const now = clock.now();
      const after = await assets.findOneAndUpdate(
        { _id: assetId, state: 'ready' },
        {
          $set: {
            state: 'attached',
            'owner.recordId': recordId,
            attachedAt: now,
            updatedAt: now,
          },
        },
        { returnDocument: 'after' },
      );
      // Joined to another record meanwhile: that join stands, and this one is refused.
      if (after === null) throw notReady();
      return viewOf(after);
    },

    async privateUrl({ assetId, purpose, recordId }) {
      const record = await recordOf(assetId, purpose);
      if (
        record.visibility !== 'private' ||
        record.state !== 'attached' ||
        record.owner.recordId !== recordId
      ) {
        throw notFound();
      }
      const expiresAt = new Date(clock.now().getTime() + PRIVATE_URL_TTL_SECONDS * 1000);
      const url = await throughProvider(() =>
        storage.presignGet({
          bucket: 'private',
          key: record.key,
          expiresInSeconds: PRIVATE_URL_TTL_SECONDS,
          // A PDF is saved, never shown in the app (SR-062).
          disposition: record.type === 'pdf' ? 'attachment' : 'inline',
        }),
      );
      return { url, expiresAt };
    },

    async publicUrls({ assetIds, purpose, transformation }) {
      if (!transformations.has(transformation)) {
        throw validationFailed([
          { path: 'transformation', message: 'transformation is not a named transformation.' },
        ]);
      }
      const found = await assets
        .find(
          {
            _id: { $in: [...new Set(assetIds)] },
            purpose,
            visibility: 'public',
            state: { $in: ['ready', 'attached'] },
          },
          { projection: { key: 1 }, ...timeOf() },
        )
        .toArray();
      const urls: Record<string, string> = {};
      for (const record of found) {
        urls[record._id] = provider.deliveryUrl(record.key, transformation);
      }
      return urls;
    },

    async setDeleteAt({ purpose, recordId, assetIds, deleteAt }) {
      purposeOf(purpose);
      const now = clock.now();
      const filter: Filter<AssetRecord> = {
        'owner.recordId': recordId,
        purpose,
        state: 'attached',
        ...(assetIds === undefined ? {} : { _id: { $in: [...new Set(assetIds)] } }),
      };
      let result: UpdateResult;
      if (deleteAt === null) {
        result = await assets.updateMany(filter, {
          $set: { updatedAt: now },
          $unset: { deleteAt: '' },
        });
      } else if (deleteAt <= now) {
        // Its time is up: `deleting` at once, and the daily job deletes the file.
        result = await assets.updateMany(filter, {
          $set: { state: 'deleting', deleteAt, updatedAt: now },
        });
      } else {
        result = await assets.updateMany(filter, { $set: { deleteAt, updatedAt: now } });
      }
      return result.matchedCount;
    },

    // In its turn too: it holds the file as it came and the new one.
    encode: (assetId) =>
      inTurn(async () => {
        const record = await assets.findOne({ _id: assetId });
        // Done, turned back or gone meanwhile: a job that comes twice works once (§4 rule 4).
        if (record?.state !== 'uploaded' || record.encodeAt === undefined) return;
        const { family, contentType } = FILE_TYPES[record.type];
        if (family !== 'image') throw new Error(`The asset ${assetId} is not an image to encode.`);
        let raw: Uint8Array;
        try {
          raw = await storage.read('private', record.key);
        } catch (error) {
          // Unavailable goes up: the job waits for the storage.
          if (!(error instanceof MediaError && error.kind === 'not_found')) throw error;
          logger.warn(
            { assetId, purpose: record.purpose },
            'A private image went before its encode.',
          );
          await settleEncode(record, { state: 'rejected', rejectReason: 'type' });
          return;
        }
        let encoded: Uint8Array;
        try {
          encoded = await encoder.encode(raw, record.type as ImageType);
        } catch (error) {
          if (!(error instanceof EncodeRefused)) throw error;
          await storage.remove('private', record.key);
          logger.warn(
            { assetId, purpose: record.purpose, reason: error.reason },
            'An upload was turned back.',
          );
          await settleEncode(record, { state: 'rejected', rejectReason: error.reason });
          return;
        }
        // The encoded copy goes to a key of its own, and the file as it came goes (§3.3 rule 2): no
        // upload URL reaches the kept copy (D-499).
        const key = keptKeyOf(uploadKeyOf(record.key));
        await storage.write({ bucket: 'private', key, body: encoded, contentType });
        const settled = await settleEncode(record, {
          state: 'ready',
          key,
          bytes: encoded.byteLength,
          hash: createHash('sha256').update(encoded).digest('hex'),
          readyAt: clock.now(),
        });
        await leaveBehind(record, settled ? record.key : key);
      }),

    async pendingEncodes(limit) {
      const found = await assets
        .find(
          { state: 'uploaded', encodeAt: { $exists: true } },
          { projection: { _id: 1 }, sort: { encodeAt: 1 }, limit },
        )
        .toArray();
      return found.map((record) => record._id);
    },
  };
}
