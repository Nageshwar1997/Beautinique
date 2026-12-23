import { copyFileSync, readFileSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { BSON } from 'mongodb';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import {
  backupIdOf,
  checkFile,
  documentOf,
  fileOf,
  isBackupId,
  lineOf,
  manifestText,
  openDataKey,
  parseManifest,
  readLocked,
  timeOfBackup,
  type ManifestCollection,
} from '../../src/backup/files.ts';
import { emptyFolder } from '../../src/backup/store.ts';
import { ID, keyPair, smallBackup, temporaryFolder } from './fixtures.ts';

let folder: string;
let remove: () => void;
beforeEach(() => {
  ({ path: folder, remove } = temporaryFolder());
});
afterEach(() => {
  remove();
});

const LINES = ['{"_id":"a","note":"secret words"}', '{"_id":"b","note":"line\u2028inside"}'];
const collectionOf = (backup: Awaited<ReturnType<typeof smallBackup>>): ManifestCollection =>
  backup.manifest.clusters[0]?.collections[0] as ManifestCollection;

describe("a backup's name", () => {
  test('is its UTC time, without the : Windows does not take, and gives the time back', () => {
    const at = new Date('2026-12-23T10:20:30.456Z');
    expect(backupIdOf(at)).toBe(ID);
    expect(isBackupId(ID)).toBe(true);
    expect(isBackupId(`${ID}.partial`)).toBe(false);
    expect(timeOfBackup(ID).toISOString()).toBe('2026-12-23T10:20:30.000Z');
  });
});

describe('a document in Extended JSON', () => {
  test('keeps each BSON type, so the same bytes come back', () => {
    const document = {
      _id: new BSON.ObjectId(),
      int: new BSON.Int32(5),
      long: BSON.Long.fromString('9007199254740993'),
      double: new BSON.Double(5),
      decimal: BSON.Decimal128.fromString('12.50'),
      at: new Date('2026-12-23T10:20:30.456Z'),
      uuid: new BSON.UUID(),
      bytes: new BSON.Binary(Buffer.from([0, 1, 255])),
      pattern: new BSON.BSONRegExp('^a', 'i'),
      nothing: null,
      list: [new BSON.Double(1), { deep: new BSON.Int32(1) }],
      text: 'हिन्दी \u2028 "quoted"\n',
    };
    const raw = BSON.serialize(document);
    const { line, reordered } = lineOf(raw, 'a.b');
    expect(reordered).toBe(false);
    expect(line).not.toContain('\n');
    expect(Buffer.compare(BSON.serialize(documentOf(line)), raw)).toBe(0);
  });

  test('counts a document whose number-named fields change their order, with nothing lost', () => {
    // A JavaScript object always has 1 before b: the server's order is made by hand.
    const raw = Buffer.from(BSON.serialize(new Map(Object.entries({ b: 1 })).set('1', 2)));
    const { line, reordered } = lineOf(raw, 'a.b');
    expect(reordered).toBe(true);
    expect(documentOf(line)).toEqual({ 1: new BSON.Int32(2), b: new BSON.Int32(1) });
  });
});

describe('a locked file', () => {
  test('gives its lines back, and has none of their words in it', async () => {
    const backup = await smallBackup(folder, LINES);
    const lines: string[] = [];
    for await (const line of readLocked(backup.place, backup.dataKey)) lines.push(line);
    expect(lines).toEqual(LINES);
    await checkFile(backup.place, backup.dataKey, collectionOf(backup));
    const bytes = readFileSync(join(folder, fileOf('logs', 'requests')));
    expect(bytes.includes('secret words')).toBe(false);
    expect(bytes.includes(backup.dataKey)).toBe(false);
  });

  test('may be of an empty collection', async () => {
    const backup = await smallBackup(folder, []);
    await checkFile(backup.place, backup.dataKey, collectionOf(backup));
    expect(collectionOf(backup).count).toBe(0);
  });

  test('with one byte changed, cut short, or gone, does not pass', async () => {
    const backup = await smallBackup(folder, LINES);
    const path = join(folder, fileOf('logs', 'requests'));
    const whole = readFileSync(path);
    const check = () => checkFile(backup.place, backup.dataKey, collectionOf(backup));
    for (const at of [0, 20, whole.length - 1]) {
      const bytes = Buffer.from(whole);
      bytes[at] = (bytes[at] ?? 0) ^ 1;
      writeFileSync(path, bytes);
      await expect(check(), `byte ${String(at)}`).rejects.toThrow(/broken/);
    }
    writeFileSync(path, whole);
    truncateSync(path, 40);
    await expect(check()).rejects.toThrow(/broken/);
    truncateSync(path, 5);
    await expect(check()).rejects.toThrow(/broken/);
    remove();
    await expect(check()).rejects.toThrow(/missing/);
  });

  test("in another collection's place does not open", async () => {
    const backup = await smallBackup(folder, LINES);
    emptyFolder(join(folder, 'audit'));
    copyFileSync(
      join(folder, fileOf('logs', 'requests')),
      join(folder, fileOf('audit', 'requests')),
    );
    const moved = { ...backup.place, service: 'audit' };
    await expect(checkFile(moved, backup.dataKey, collectionOf(backup))).rejects.toThrow(/broken/);
  });

  test('must have the count, the content and the file hash of the manifest', async () => {
    const backup = await smallBackup(folder, LINES);
    const expected = collectionOf(backup);
    const check = (change: Partial<ManifestCollection>) =>
      checkFile(backup.place, backup.dataKey, { ...expected, ...change });
    await expect(check({ count: 3 })).rejects.toThrow('has 2 documents, the manifest 3');
    await expect(check({ contentHash: '0'.repeat(64) })).rejects.toThrow(/content hash/);
    await expect(check({ fileHash: '0'.repeat(64) })).rejects.toThrow(/file hash/);
  });
});

describe('the manifest', () => {
  test('comes back from its text, opens with the private key, and has no key in it', async () => {
    const { manifest, dataKey, keys } = await smallBackup(folder, LINES);
    const text = manifestText(manifest);
    const read = parseManifest(text);
    expect(read).toEqual(manifest);
    expect(openDataKey(read, keys.privateKey).equals(dataKey)).toBe(true);
    expect(text).not.toContain(dataKey.toString('base64url'));
    expect(text).not.toContain(dataKey.toString('hex'));
    expect(text).not.toContain(keys.text.privateKey.slice(3));
  });

  test('does not open with another private key, by its id or by its value', async () => {
    const { manifest } = await smallBackup(folder, LINES);
    expect(() => openDataKey(manifest, keyPair('b2').privateKey)).toThrow(
      'locked with the key b1, not b2',
    );
    expect(() => openDataKey(manifest, keyPair('b1').privateKey)).toThrow(/does not open/);
  });

  test('changed in any place does not open', async () => {
    const { manifest, keys } = await smallBackup(folder, LINES);
    const changed = structuredClone(manifest);
    const collection = changed.clusters[0]?.collections[0] as ManifestCollection;
    collection.count = 1;
    expect(() => openDataKey(changed, keys.privateKey)).toThrow(/was changed/);
    expect(() => openDataKey({ ...manifest, commit: 'c'.repeat(40) }, keys.privateKey)).toThrow(
      /was changed/,
    );
  });

  test('that is not one, or names a file outside its folder or twice, is refused', async () => {
    const { manifest } = await smallBackup(folder, LINES);
    expect(() => parseManifest('{')).toThrow('not JSON');
    expect(() => parseManifest('{}')).toThrow(/not a backup's/);
    const cluster = manifest.clusters[0];
    const collection = cluster?.collections[0];
    const withCollections = (collections: unknown[]) =>
      JSON.stringify({ ...manifest, clusters: [{ ...cluster, collections }] });
    expect(() => parseManifest(withCollections([{ ...collection, name: '../../x' }]))).toThrow(
      /not a backup's/,
    );
    expect(() => parseManifest(withCollections([collection, collection]))).toThrow(
      'logs/requests twice',
    );
  });
});
