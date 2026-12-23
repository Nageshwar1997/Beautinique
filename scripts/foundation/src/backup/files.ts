// A backup's files (docs/OPERATIONS.md §6 rules 4 and 5, D-543). One backup is one folder of
// `backups/`, named by its UTC time: a file for each collection in Extended JSON, one document a
// line, gzipped and locked (AES-256-GCM); and `manifest.json`, which is not secret. The files' key is
// new for each backup, and the manifest has it only sealed with the owner's public key, so this
// laptop can make a backup and cannot open one: the private key is in the password manager.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual } from 'node:util';
import { createGunzip, createGzip } from 'node:zlib';

import { BSON, type Document } from 'mongodb';
import { array, boolean, literal, record, strictObject, string, unknown, z } from 'zod';

import {
  openSealed,
  type OpeningKey,
} from '../../../../packages/backend/crypto/src/break-glass.ts';
import { createSealer, type SealingKey } from '../../../../packages/backend/crypto/src/index.ts';

const { EJSON, deserialize, serialize } = BSON;

export const MANIFEST_FILE = 'manifest.json';
export const MANIFEST_FORMAT = 1;

/** A backup's name: its start in UTC, in a form a folder may have on Windows too. */
const BACKUP_ID = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;
const SERVICE = /^[a-z][a-z0-9]*$/;
const COLLECTION = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,119}$/;
const SHA256 = /^[0-9a-f]{64}$/;

export const isBackupId = (name: string): boolean => BACKUP_ID.test(name);
export const backupIdOf = (at: Date): string =>
  at
    .toISOString()
    .replace(/\.\d+Z$/, 'Z')
    .replaceAll(':', '-');
/** The moment a backup's name says. */
export const timeOfBackup = (id: string): Date =>
  new Date(id.replace(/T(\d{2})-(\d{2})-(\d{2})Z$/, 'T$1:$2:$3Z'));

/** Something is not as it must be: the command stops and says it, with no secret in the message. */
export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

const count = z.int().min(0);
const collectionSchema = strictObject({
  name: string().regex(COLLECTION),
  count,
  /** SHA-256 of the collection's lines in `_id` order, before gzip and the lock. */
  contentHash: string().regex(SHA256),
  /** Documents whose number-named fields come back in another order: the same fields and values. */
  reordered: count,
  fileBytes: count,
  /** SHA-256 of the locked file. */
  fileHash: string().regex(SHA256),
  /** The collection's options (its validator) and its indexes, as the server gives them. */
  options: record(string(), unknown()),
  indexes: array(record(string(), unknown())),
});
const clusterSchema = strictObject({
  kind: literal('mongo'),
  service: string().regex(SERVICE),
  database: string().regex(/^[a-z][a-z0-9_]{0,37}$/),
  /** When its read began (UTC), and whether every collection is of that one moment. */
  readAt: z.iso.datetime(),
  snapshot: boolean(),
  /** The plan's fingerprint that the last release step wrote (docs/ARCHITECTURE.md §10.4). */
  releasedFingerprint: string().nullable(),
  /** SHA-256 of every collection's options and indexes, as they were read. */
  schemaHash: string().regex(SHA256),
  collections: array(collectionSchema),
});
const manifestSchema = strictObject({
  format: literal(MANIFEST_FORMAT),
  id: string().regex(BACKUP_ID),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime(),
  /** The commit of this laptop's checkout, and whether it had changes not in a commit. */
  commit: string().regex(/^[0-9a-f]{40}$/),
  dirty: boolean(),
  /** The files' key, sealed: only the private key of `keyId` opens it. */
  keyId: string().regex(/^[a-z0-9]{1,16}$/),
  sealedKey: string().min(1),
  clusters: array(clusterSchema).min(1),
  /** HMAC of all the above with the files' key: a manifest changed later does not open. */
  mac: string().regex(SHA256),
});

export type BackupManifest = z.output<typeof manifestSchema>;
export type ManifestCluster = z.output<typeof clusterSchema>;
export type ManifestCollection = z.output<typeof collectionSchema>;

/** A manifest from its text. It is not yet known to be true: `openDataKey` checks its seal. */
export function parseManifest(text: string): BackupManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BackupError('The manifest is not JSON.');
  }
  const result = manifestSchema.safeParse(parsed);
  if (!result.success) {
    const [issue] = result.error.issues;
    throw new BackupError(
      `The manifest is not a backup's: ${issue?.path.join('.') ?? ''} ${issue?.message ?? ''}`.trim(),
    );
  }
  const seen = new Set<string>();
  for (const { service, collections } of result.data.clusters) {
    for (const { name } of collections) {
      const file = `${service}/${name}`;
      if (seen.has(file)) throw new BackupError(`The manifest has ${file} twice.`);
      seen.add(file);
    }
  }
  return result.data;
}

export const manifestText = (manifest: BackupManifest): string =>
  `${JSON.stringify(manifest, null, 2)}\n`;

export const sha256Of = (data: string | Uint8Array): string =>
  createHash('sha256').update(data).digest('hex');

/** The file of a collection, inside the backup's folder. */
export const fileOf = (service: string, collection: string): string =>
  join(service, `${collection}.jsonl.gz.enc`);

/** A new files' key, and the text of it that goes into the manifest. */
export function newDataKey(id: string, key: SealingKey): { dataKey: Buffer; sealedKey: string } {
  const dataKey = randomBytes(32);
  const sealedKey = createSealer({ service: 'backup', key }).seal(
    { key: dataKey.toString('base64url') },
    { collection: 'data_key', recordId: id },
  );
  return { dataKey, sealedKey };
}

type Unsealed = Omit<BackupManifest, 'mac'>;

// Over the manifest as its schema gives it, so the order of its fields is the same before and after
// the file.
function macOf(manifest: Unsealed, dataKey: Buffer): Buffer {
  const text = JSON.stringify(manifestSchema.omit({ mac: true }).parse(manifest));
  const key = Buffer.from(hkdfSync('sha256', dataKey, '', 'beautinique backup manifest 1', 32));
  return createHmac('sha256', key).update(text).digest();
}

export function sealManifest(manifest: Unsealed, dataKey: Buffer): BackupManifest {
  return { ...manifest, mac: macOf(manifest, dataKey).toString('hex') };
}

/** The files' key, opened with the owner's private key; the manifest must be the one it was made with. */
export function openDataKey(manifest: BackupManifest, key: OpeningKey): Buffer {
  if (manifest.keyId !== key.id) {
    throw new BackupError(
      `The backup ${manifest.id} is locked with the key ${manifest.keyId}, not ${key.id}.`,
    );
  }
  let dataKey: Buffer;
  try {
    const fields = openSealed(manifest.sealedKey, key, {
      service: 'backup',
      collection: 'data_key',
      recordId: manifest.id,
    });
    dataKey = Buffer.from(String(fields['key']), 'base64url');
  } catch {
    throw new BackupError(`This private key does not open the backup ${manifest.id}.`);
  }
  const { mac, ...rest } = manifest;
  if (!timingSafeEqual(macOf(rest, dataKey), Buffer.from(mac, 'hex'))) {
    throw new BackupError(`The manifest of ${manifest.id} was changed after the backup was made.`);
  }
  return dataKey;
}

// Every type stays as the server has it (an int, a long and a double are not one JavaScript number).
const EXACT = {
  promoteValues: false,
  promoteLongs: false,
  promoteBuffers: false,
  bsonRegExp: true,
} as const;

/** A document's line, and whether its fields would come back in another order. */
export interface DocumentLine {
  line: string;
  reordered: boolean;
}

export const documentOf = (line: string): Document =>
  EJSON.parse(line, { relaxed: false }) as Document;

/**
 * A document of the server, as bytes, in Extended JSON (canonical, so with its types). The line is
 * read back at once and must give the same bytes. A JavaScript object keeps fields named by a number
 * first, so such a document may come back in another order: counted, never a loss. Any other
 * difference stops the backup.
 */
export function lineOf(raw: Uint8Array, where: string): DocumentLine {
  const document = deserialize(raw, EXACT);
  const line = EJSON.stringify(document, { relaxed: false });
  const back = serialize(documentOf(line));
  if (Buffer.compare(raw, back) === 0) return { line, reordered: false };
  if (raw.length === back.length && isDeepStrictEqual(deserialize(back, EXACT), document)) {
    return { line, reordered: true };
  }
  throw new BackupError(
    `A document of ${where} would not come back from Extended JSON as it is: ${EJSON.stringify(document['_id'], { relaxed: false })}`,
  );
}

/** The count and the hash of a collection's lines, as they pass. */
export class ContentHash {
  readonly #hash = createHash('sha256');
  count = 0;

  add(line: string): void {
    this.#hash.update(line).update('\n');
    this.count += 1;
  }

  digest(): string {
    return this.#hash.digest('hex');
  }
}

const MAGIC = Buffer.from('BQB1');
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEAD_BYTES = MAGIC.length + IV_BYTES;
/** Lines go to gzip in chunks of about this many characters, not one by one. */
const CHUNK_CHARS = 256 * 1024;

/** A file belongs to one backup, one service and one collection: another's in its place does not open. */
const placeOf = (id: string, service: string, collection: string): Buffer =>
  Buffer.from(['beautinique backup file 1', id, service, collection].join('\n'));

export interface FilePlace {
  /** The backup's folder. */
  folder: string;
  id: string;
  service: string;
  collection: string;
}

/** Writes a collection's file from its lines: gzip, then the lock. */
export async function writeLocked(
  place: FilePlace,
  dataKey: Buffer,
  lines: AsyncIterable<string>,
): Promise<{ fileBytes: number; fileHash: string }> {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', dataKey, iv);
  cipher.setAAD(placeOf(place.id, place.service, place.collection));
  const hash = createHash('sha256');
  let fileBytes = 0;
  const kept = (bytes: Buffer): Buffer => {
    hash.update(bytes);
    fileBytes += bytes.length;
    return bytes;
  };
  async function* chunks(): AsyncGenerator<string> {
    let chunk = '';
    for await (const line of lines) {
      chunk += `${line}\n`;
      if (chunk.length >= CHUNK_CHARS) {
        yield chunk;
        chunk = '';
      }
    }
    if (chunk !== '') yield chunk;
  }
  await pipeline(
    Readable.from(chunks()),
    createGzip(),
    async function* lock(source: AsyncIterable<Buffer>) {
      yield kept(Buffer.concat([MAGIC, iv]));
      for await (const chunk of source) yield kept(cipher.update(chunk));
      yield kept(Buffer.concat([cipher.final(), cipher.getAuthTag()]));
    },
    createWriteStream(join(place.folder, fileOf(place.service, place.collection)), { flags: 'wx' }),
  );
  return { fileBytes, fileHash: hash.digest('hex') };
}

/**
 * A file's lines, unlocked. The lock is checked only at the file's end, so nothing may be done with
 * the lines before a whole read has passed: `checkFile` is that read.
 */
export async function* readLocked(place: FilePlace, dataKey: Buffer): AsyncGenerator<string> {
  const name = fileOf(place.service, place.collection);
  const path = join(place.folder, name);
  const broken = () => new BackupError(`${name} is broken, or is not this backup's.`);
  const head = Buffer.alloc(HEAD_BYTES);
  const tag = Buffer.alloc(TAG_BYTES);
  let size: number;
  const file = await open(path, 'r').catch(() => {
    throw new BackupError(`${name} is missing.`);
  });
  try {
    ({ size } = await file.stat());
    if (size <= HEAD_BYTES + TAG_BYTES) throw broken();
    await file.read(head, 0, HEAD_BYTES, 0);
    await file.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
  } finally {
    await file.close();
  }
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw broken();
  const decipher = createDecipheriv('aes-256-gcm', dataKey, head.subarray(MAGIC.length));
  decipher.setAAD(placeOf(place.id, place.service, place.collection));
  decipher.setAuthTag(tag);
  const gunzip = createGunzip();
  const unlocked = pipeline(
    createReadStream(path, { start: HEAD_BYTES, end: size - TAG_BYTES - 1 }),
    decipher,
    gunzip,
  );
  // Its failure is given below, after the lines; here it only must not be an unhandled one.
  unlocked.catch(() => undefined);
  try {
    // A line ends at `\n` alone: Extended JSON may hold U+2028 as it is, and readline would cut there.
    let rest = '';
    gunzip.setEncoding('utf8');
    for await (const chunk of gunzip as AsyncIterable<string>) {
      const parts = (rest + chunk).split('\n');
      rest = parts.pop() ?? '';
      yield* parts;
    }
    await unlocked;
    if (rest !== '') throw broken();
  } catch (error) {
    throw error instanceof BackupError ? error : broken();
  }
}

/** SHA-256 of a file as it is on the disk. */
async function hashOfFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** Reads a whole file back and holds it against the manifest: its hash, its lock, its count and content. */
export async function checkFile(
  place: FilePlace,
  dataKey: Buffer,
  expected: Pick<ManifestCollection, 'count' | 'contentHash' | 'fileHash'>,
): Promise<void> {
  const name = fileOf(place.service, place.collection);
  const content = new ContentHash();
  for await (const line of readLocked(place, dataKey)) content.add(line);
  if ((await hashOfFile(join(place.folder, name))) !== expected.fileHash) {
    throw new BackupError(`${name} does not have the manifest's file hash.`);
  }
  if (content.count !== expected.count) {
    throw new BackupError(
      `${name} has ${String(content.count)} documents, the manifest ${String(expected.count)}.`,
    );
  }
  if (content.digest() !== expected.contentHash) {
    throw new BackupError(`${name} does not have the manifest's content hash.`);
  }
}
