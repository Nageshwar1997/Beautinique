import {
  FILE_TYPES,
  MAX_UPLOAD_BYTES,
  MediaError,
  PRIVATE_URL_TTL_SECONDS,
  UPLOAD_URL_TTL_SECONDS,
  type Bucket,
  type ObjectStorage,
  type StoredObject,
} from '@beautinique/backend-media';
import type { Clock } from '@beautinique/shared-clock';

import { s3Failure, type S3Answer, type S3Client } from './client.ts';
import { tagOf, tagsOf } from './xml.ts';

export interface S3StorageOptions {
  client: S3Client;
  /**
   * The S3 bucket behind each of the port's buckets. Live has no `hold` bucket until the legal
   * hold's, with B2's Object Lock (ST-7, D-439): `null` refuses it.
   */
  buckets: Readonly<{ private: string; hold: string | null }>;
  clock: Clock;
  /**
   * How long `hold` keeps a file. The laptop's S3 server has no Object Lock, so the time is kept in
   * the file's metadata and this adapter refuses before it ends; B2's Object Lock joins in ST-7.
   */
  holdRetentionMs: number;
}

const RETAIN_UNTIL = 'x-amz-meta-retain-until';
const KEY = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,511}$/;
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;
const FAMILY_BY_CONTENT_TYPE = new Map(
  Object.values(FILE_TYPES).map(({ contentType, family }) => [contentType, family]),
);

function checkKey(key: string): void {
  if (
    !KEY.test(key) ||
    key.split('/').some((part) => part === '' || part === '.' || part === '..')
  ) {
    throw new RangeError(
      'key must be letters, digits, "/", "_", "." or "-", without empty or dot parts.',
    );
  }
}

function checkSeconds(seconds: number, most: number): void {
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > most) {
    throw new RangeError(`expiresInSeconds must be a whole number from 1 to ${String(most)}.`);
  }
}

/**
 * The port's `ObjectStorage` on any S3 server (D-495 rule 6): the laptop's local container now,
 * B2 from ST-4. A presigned PUT signs the exact `Content-Type` and size; a presigned GET is short
 * and says whether the browser saves the file; the storage never checks a file's type (the media
 * service does, from its bytes).
 */
export function createS3Storage({
  client,
  buckets,
  clock,
  holdRetentionMs,
}: S3StorageOptions): ObjectStorage {
  if (!Number.isInteger(holdRetentionMs) || holdRetentionMs < 1) {
    throw new RangeError('holdRetentionMs must be a whole number of milliseconds, 1 or more.');
  }
  const bucketOf = (bucket: Bucket): string => {
    const name = (buckets as Partial<Record<string, string | null>>)[bucket];
    if (name === undefined) throw new RangeError('bucket must be "private" or "hold".');
    if (name === null) throw new Error('There is no hold bucket here until the legal hold (ST-7).');
    return name;
  };
  const objectOf = (bucket: Bucket, key: string, answer: S3Answer): StoredObject => {
    const until = bucket === 'hold' ? answer.headers.get(RETAIN_UNTIL) : null;
    return {
      bucket,
      key,
      bytes: Number(answer.headers.get('content-length') ?? 0),
      contentType: answer.headers.get('content-type') ?? '',
      createdAt: new Date(answer.headers.get('last-modified') ?? 0),
      retainUntil: until === null ? null : new Date(until),
    };
  };
  const head = async (bucket: Bucket, key: string): Promise<StoredObject | null> => {
    checkKey(key);
    const answer = await client.send({ method: 'HEAD', bucket: bucketOf(bucket), key });
    if (answer.status === 404) return null;
    if (answer.status !== 200) throw s3Failure('HEAD', answer);
    return objectOf(bucket, key, answer);
  };
  const refuseIfHeld = async (key: string, action: string): Promise<void> => {
    const until = (await head('hold', key))?.retainUntil ?? null;
    if (until !== null && until.getTime() > clock.now().getTime()) {
      throw new MediaError(
        'retention',
        `The held file cannot be ${action} before its retention ends.`,
      );
    }
  };

  return {
    // A wrong request is a rejection, as the port's other calls.
    presignPut: ({ bucket, key, contentType, bytes, expiresInSeconds }) =>
      Promise.resolve().then(() => {
        checkKey(key);
        const family = FAMILY_BY_CONTENT_TYPE.get(contentType);
        if (family === undefined) {
          throw new RangeError(
            `contentType must be one of ${[...FAMILY_BY_CONTENT_TYPE.keys()].join(', ')}.`,
          );
        }
        if (!Number.isInteger(bytes) || bytes < 1 || bytes > MAX_UPLOAD_BYTES[family]) {
          throw new RangeError(`bytes must be from 1 to ${String(MAX_UPLOAD_BYTES[family])}.`);
        }
        checkSeconds(expiresInSeconds, UPLOAD_URL_TTL_SECONDS);
        const headers = Object.freeze({
          'content-type': contentType,
          'content-length': String(bytes),
        });
        const url = client.presign({
          method: 'PUT',
          bucket: bucketOf(bucket),
          key,
          headers,
          expiresInSeconds,
        });
        return {
          url,
          headers,
          expiresAt: new Date(clock.now().getTime() + expiresInSeconds * 1000),
        };
      }),

    presignGet: ({ bucket, key, expiresInSeconds, disposition }) =>
      Promise.resolve().then(() => {
        checkKey(key);
        checkSeconds(expiresInSeconds, PRIVATE_URL_TTL_SECONDS);
        return client.presign({
          method: 'GET',
          bucket: bucketOf(bucket),
          key,
          query: { 'response-content-disposition': disposition },
          expiresInSeconds,
        });
      }),

    head,

    async read(bucket, key) {
      checkKey(key);
      const answer = await client.send({ method: 'GET', bucket: bucketOf(bucket), key });
      if (answer.status === 404) throw new MediaError('not_found', 'No such file.');
      if (answer.status !== 200) throw s3Failure('GET', answer);
      return answer.body;
    },

    async write({ bucket, key, body, contentType }) {
      checkKey(key);
      const headers: Record<string, string> = { 'content-type': contentType };
      if (bucket === 'hold') {
        await refuseIfHeld(key, 'replaced');
        headers[RETAIN_UNTIL] = new Date(clock.now().getTime() + holdRetentionMs).toISOString();
      }
      const answer = await client.send({
        method: 'PUT',
        bucket: bucketOf(bucket),
        key,
        headers,
        body,
      });
      if (answer.status !== 200) throw s3Failure('PUT', answer);
    },

    async remove(bucket, key) {
      checkKey(key);
      if (bucket === 'hold') await refuseIfHeld(key, 'removed');
      const answer = await client.send({ method: 'DELETE', bucket: bucketOf(bucket), key });
      if (answer.status !== 204 && answer.status !== 200 && answer.status !== 404) {
        throw s3Failure('DELETE', answer);
      }
    },

    // The S3 listing has no types, so each file's HEAD gives it: one call a file, for the weekly
    // match only (§7 rule 9), a page at a time.
    async list({ bucket, prefix, cursor = null, limit = DEFAULT_LIMIT }) {
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
        throw new RangeError(`limit must be a whole number from 1 to ${String(MAX_LIMIT)}.`);
      }
      const answer = await client.send({
        method: 'GET',
        bucket: bucketOf(bucket),
        query: {
          'list-type': '2',
          prefix,
          'max-keys': String(limit),
          ...(cursor === null ? {} : { 'start-after': cursor }),
        },
      });
      if (answer.status !== 200) throw s3Failure('list', answer);
      const xml = Buffer.from(answer.body).toString('utf8');
      const keys = tagsOf(xml, 'Contents').map((contents) => tagOf(contents, 'Key') ?? '');
      const items: StoredObject[] = [];
      for (const key of keys) {
        const object = await head(bucket, key);
        if (object !== null) items.push(object);
      }
      const truncated = tagOf(xml, 'IsTruncated') === 'true';
      return { items, next: truncated ? (keys.at(-1) ?? null) : null };
    },
  };
}
