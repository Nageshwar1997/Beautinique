import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { BSON, MongoClient, type Db } from 'mongodb';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';

import { createChain } from '../../../../backend/audit/src/chain.ts';
import { AUDIT_DAYS, AUDIT_ENTRIES } from '../../../../backend/audit/src/collections.ts';
import { addDays, dayOf, dayStart } from '../../../../backend/audit/src/days.ts';
import { entryOfDenied, withHash } from '../../../../backend/audit/src/entries.ts';
import { releaseAuditSchema } from '../../../../backend/audit/src/release.ts';
import { createAuditAnchors } from '../../../../backend/logs/src/anchors.ts';
import { AUDIT_ANCHORS } from '../../../../backend/logs/src/collections.ts';
import { releaseLogsSchema } from '../../../../backend/logs/src/release.ts';
import { systemClock } from '../../../../packages/shared/clock/src/index.ts';
import type { Cluster } from '../../src/backup/clusters.ts';
import { createBackup, type CreatedBackup } from '../../src/backup/create.ts';
import { fileOf, MANIFEST_FILE, sha256Of } from '../../src/backup/files.ts';
import { restoreBackup } from '../../src/backup/restore.ts';
import { backupsIn, findBackup } from '../../src/backup/store.ts';
import { ROOT } from '../../src/constants/paths.ts';
import { cleanEnv } from '../utils/env.ts';
import { COMMIT, keyPair, temporaryFolder } from './fixtures.ts';

// The source is the containers of the tests (npm run infra:up -- backend). The restore goes into a
// MongoDB of its own (docs/RULES.md §4.6), on ports below 32768 (docs/LESSONS.md §4).
const SOURCE_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
const SOURCE_URI = `mongodb://127.0.0.1:${String(SOURCE_PORT)}/?directConnection=true`;
const TARGET_PORT = 27_037;
const TARGET_URI = `mongodb://127.0.0.1:${String(TARGET_PORT)}/?directConnection=true`;
const TARGET_ENV = {
  ...cleanEnv(),
  COMPOSE_PROJECT_NAME: 'bq-restore-test',
  BQ_DATA_IN_MEMORY: 'true',
  BQ_MONGO_PORT: String(TARGET_PORT),
  BQ_VALKEY_PORT: '6399',
};
const infra = (...args: string[]) =>
  spawnSync(process.execPath, [join(ROOT, 'scripts', 'foundation', 'bin', 'infra.ts'), ...args], {
    env: TARGET_ENV,
    encoding: 'utf8',
  });

const SKIPPED = process.env['BQ_SKIP_INTEGRATION'] === '1' && process.env['CI'] === undefined;
const mark = randomUUID().slice(0, 8);
const nameOf = (service: string) => `bq_test_backup_${service}_${mark}`;
const cluster = (service: string): Cluster => ({
  service,
  database: nameOf(service),
  uri: SOURCE_URI,
});
const CLUSTERS = ['audit', 'things', 'logs'].map(cluster);
const checkout = { commit: COMMIT, dirty: false };
const THINGS = 2_500;
const PLAIN_WORDS = 'A plain sentence of the source';

describe.skipIf(SKIPPED)('a backup and its restore, on real containers (D-543)', () => {
  const keys = keyPair();
  const { path: dir, remove } = temporaryFolder();
  let source: MongoClient;
  let target: MongoClient;
  let made: CreatedBackup;
  const today = dayOf(new Date());

  const sourceDb = (service: string): Db => source.db(nameOf(service));
  const create = (into = dir) =>
    createBackup({ dir: into, clusters: CLUSTERS, key: keys.publicKey, checkout, pauseMs: 0 });
  const restore = (from: { folder: string; manifest: CreatedBackup['manifest'] }) =>
    restoreBackup({ ...from, key: keys.privateKey, uri: TARGET_URI });
  const dropTarget = async () => {
    for (const { database } of CLUSTERS) await target.db(database).dropDatabase();
  };

  beforeAll(async () => {
    const up = infra('up', 'backend');
    if (up.status !== 0) throw new Error(`${up.stdout}\n${up.stderr}`);
    source = new MongoClient(SOURCE_URI);
    target = new MongoClient(TARGET_URI);
    // The tests' containers keep no history of a snapshot (infra/compose.ephemeral.yaml); a cluster
    // of live's keeps 5 minutes. The restore's own server does so here too.
    await target.db('admin').command({ setParameter: 1, minSnapshotHistoryWindowInSeconds: 300 });
    const run = { clock: systemClock, owner: 'test' };
    const at = (service: string) => ({
      where: 'development' as const,
      uri: SOURCE_URI,
      dbName: nameOf(service),
    });
    await releaseAuditSchema(at('audit'), run);
    await releaseLogsSchema(at('logs'), run);

    // The audit chain of 40 days: the oldest in chunks, the rest in entries, each day anchored.
    const audit = sourceDb('audit');
    const first = addDays(today, -40);
    const entries = Array.from({ length: 40 }, (_, day) =>
      [1, 2].map((n) =>
        withHash(
          entryOfDenied(
            {
              routeId: 'commerce.order.list',
              permission: 'commerce.order.read',
              actor: { accountId: 'acc-2', personId: 'per-2', app: 'customer', sessionId: 'ses-2' },
              requestId: `req-${String(day)}-${String(n)}`,
              ip: '203.0.113.9',
              browser: 'Mozilla/5.0 (test)',
              at: dayStart(addDays(first, day)).toISOString(),
            },
            new Date(dayStart(addDays(first, day)).getTime() + n * 3_600_000),
          ),
        ),
      ),
    ).flat();
    await audit.collection(AUDIT_ENTRIES).insertMany(entries);
    const anchors = createAuditAnchors(sourceDb('logs'));
    const chain = createChain({
      db: audit,
      clock: systemClock,
      anchors: {
        put: (anchor) => anchors.anchor(anchor, new Date()),
        range: (from, to) => anchors.range({ from, to }),
      },
      alert: () => Promise.resolve(),
      logger: { error: () => undefined },
    });
    await chain.close(addDays(today, -1));
    expect((await chain.chunk(today)).length).toBeGreaterThan(5);

    // A service with a validator, each kind of index, more than two batches and every BSON type.
    const things = sourceDb('things');
    await things.createCollection('things', {
      validator: { $jsonSchema: { bsonType: 'object', required: ['name'] } },
      validationLevel: 'moderate',
    });
    await things.collection('things').createIndexes([
      { key: { name: 1, n: -1 }, name: 'name_1_n_-1', unique: true },
      { key: { at: 1 }, name: 'at_ttl', expireAfterSeconds: 2_000_000_000 },
      {
        key: { n: 1 },
        name: 'n_1_open',
        partialFilterExpression: { open: true, n: { $exists: true } },
      },
    ]);
    await things.collection('things').insertMany(
      Array.from({ length: THINGS }, (_, n) => ({
        name: `${PLAIN_WORDS} ${String(n)}`,
        n,
        double: new BSON.Double(n),
        long: BSON.Long.fromNumber(n),
        price: BSON.Decimal128.fromString('12.50'),
        at: new Date(),
        uuid: new BSON.UUID(),
        pattern: new BSON.BSONRegExp('^a', 'i'),
        nothing: null,
        list: [new BSON.Double(1), { deep: 'हिन्दी \u2028' }],
      })),
    );
    await things
      .collection('things')
      .insertOne({ old: 'before the validator' }, { bypassDocumentValidation: true });
    await things.createCollection('empty');
    made = await create();
  }, 300_000);

  afterEach(async () => {
    await dropTarget();
  }, 60_000);

  afterAll(async () => {
    for (const { database } of CLUSTERS) await source.db(database).dropDatabase();
    await source.close();
    await target.close();
    infra('down');
    remove();
  }, 120_000);

  test("AC-OPERATIONS-4: each cluster's files are encrypted, the manifest has counts and hashes, the folder is out of git, and no key is in the backup", async () => {
    const { manifest, path, manifestHash } = made;
    expect(manifest.clusters.map(({ service }) => service)).toEqual(['audit', 'things', 'logs']);
    expect(manifest).toMatchObject({ commit: COMMIT, dirty: false, keyId: 'b1' });
    expect(sha256Of(readFileSync(join(path, MANIFEST_FILE)))).toBe(manifestHash);
    const files = readdirSync(path, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.enc'))
      .sort();
    const expected = manifest.clusters.flatMap(({ service, collections }) =>
      collections.map(({ name }) => fileOf(service, name)),
    );
    expect(files).toEqual(expected.sort());

    for (const { service, database, collections, releasedFingerprint } of manifest.clusters) {
      if (service !== 'things') expect(releasedFingerprint, service).toEqual(expect.any(String));
      for (const { name, count, fileHash } of collections) {
        expect(count, name).toBe(await source.db(database).collection(name).countDocuments());
        const bytes = readFileSync(join(path, fileOf(service, name)));
        expect(sha256Of(bytes), name).toBe(fileHash);
        for (const plain of [PLAIN_WORDS, '203.0.113.9', 'acc-2', '"_id"']) {
          expect(bytes.includes(plain), `${name} has ${plain}`).toBe(false);
        }
      }
    }

    const secret = keys.text.privateKey.slice(3);
    for (const name of readdirSync(path, { recursive: true, encoding: 'utf8' })) {
      if (name.endsWith('.enc') || name === MANIFEST_FILE) {
        const text = readFileSync(join(path, name));
        expect(text.includes(secret), name).toBe(false);
        expect(text.includes(SOURCE_URI), name).toBe(false);
      }
    }
    const ignored = spawnSync('git', ['check-ignore', '--quiet', 'backups/x/manifest.json'], {
      cwd: ROOT,
    });
    expect(ignored.status).toBe(0);
  });

  test('AC-OPERATIONS-5: the restore has the same counts, content and indexes, and the audit chain matches', async () => {
    const found = findBackup(dir, made.manifest.id);
    const smoked: string[] = [];
    const restored = await restoreBackup({
      ...found,
      key: keys.privateKey,
      uri: TARGET_URI,
      say: (line) => smoked.push(line),
    });
    expect(restored.auditDays).toBe(40);
    expect(restored.documents).toBe(
      made.manifest.clusters
        .flatMap(({ collections }) => collections)
        .reduce((sum, { count }) => sum + count, 0),
    );
    expect(smoked).toHaveLength(2 + CLUSTERS.length);
    // Not only by the command's own word: the driver sees the same document and the same indexes.
    const raw = { promoteValues: false, promoteLongs: false, bsonRegExp: true } as const;
    const of = (client: MongoClient) => client.db(nameOf('things')).collection('things');
    const one = await of(target).findOne({ n: 42 }, raw);
    expect(one).toEqual(await of(source).findOne({ n: 42 }, raw));
    expect(one?.['double']).toBeInstanceOf(BSON.Double);
    expect(await of(target).indexes()).toEqual(expect.arrayContaining(await of(source).indexes()));
    // The validator is back too: the next write must keep it.
    await expect(of(target).insertOne({ n: -1 })).rejects.toThrow(/failed validation/);
  }, 120_000);

  test('AC-OPERATIONS-5: with another private key, a changed file or a database that is not empty, nothing is written', async () => {
    const found = findBackup(dir, made.manifest.id);
    const collections = async () =>
      (await target.db(nameOf('things')).listCollections().toArray()).length;
    await expect(
      restoreBackup({ ...found, key: keyPair().privateKey, uri: TARGET_URI }),
    ).rejects.toThrow(/does not open/);

    const copy = join(dir, 'changed');
    cpSync(found.folder, copy, { recursive: true });
    const path = join(copy, fileOf('logs', AUDIT_ANCHORS));
    const bytes = readFileSync(path);
    bytes[bytes.length >> 1] = (bytes[bytes.length >> 1] ?? 0) ^ 1;
    writeFileSync(path, bytes);
    await expect(restore({ ...found, folder: copy })).rejects.toThrow(/audit_anchors.*broken/);
    expect(await collections()).toBe(0);

    await target.db(nameOf('logs')).collection('mine').insertOne({ n: 1 });
    await expect(restore(found)).rejects.toThrow(/is not empty/);
    expect(await collections()).toBe(0);
  }, 120_000);

  test('AC-OPERATIONS-5: a chain that does not match stops the restore, a day closed during the backup does not', async () => {
    const into = join(dir, 'chain');
    const anchors = sourceDb('logs').collection(AUDIT_ANCHORS);
    // Logs is read last: a day closed after audit's part has its anchor there and no day.
    const later = {
      day: today,
      hash: 'e'.repeat(64),
      count: 0,
      anchoredAt: new Date(Date.now() + 60_000),
    };
    await anchors.insertOne(later);
    await create(into);
    await restore(findBackup(into));
    await dropTarget();

    await anchors.updateOne({ day: today }, { $set: { anchoredAt: new Date(0) } });
    const lost = await create(into);
    await expect(restore(findBackup(into, lost.manifest.id))).rejects.toThrow(
      `The audit chain does not match (1): ${today} dayMissing.`,
    );
    await anchors.deleteOne({ day: today });
    await dropTarget();

    // One entry of an older day changed: the daily check sees each such day once a week, this at once.
    const day = addDays(today, -12);
    const entries = sourceDb('audit').collection(AUDIT_ENTRIES);
    const recordedAt = { $gte: dayStart(day), $lt: dayStart(addDays(day, 1)) };
    await entries.updateOne({ recordedAt }, { $set: { routeId: 'changed.on.the.cluster' } });
    const changed = await create(into);
    await expect(restore(findBackup(into, changed.manifest.id))).rejects.toThrow(
      `The audit chain does not match (1): ${day} entry.`,
    );
    expect(await sourceDb('audit').collection(AUDIT_DAYS).countDocuments()).toBe(40);
  }, 240_000);

  test('a cluster is read as it was at one moment, also while transactions are written to it', async () => {
    const database = nameOf('moment');
    const db = target.db(database);
    await db.createCollection('a_pairs');
    await db.createCollection('z_pairs');
    // Read between the two: its rests give the writer its time.
    await db.collection('m_between').insertMany(Array.from({ length: THINGS }, (_, n) => ({ n })));
    const stop = new AbortController();
    let written = 0;
    const writer = (async () => {
      while (!stop.signal.aborted) {
        await target.withSession((session) =>
          session.withTransaction(async () => {
            await db.collection('a_pairs').insertOne({ n: written }, { session });
            await db.collection('z_pairs').insertOne({ n: written }, { session });
          }),
        );
        written += 1;
      }
    })();
    try {
      await expect.poll(() => written, { timeout: 20_000 }).toBeGreaterThan(5);
      const before = written;
      const { manifest } = await createBackup({
        dir: join(dir, 'moment'),
        clusters: [{ service: 'moment', database, uri: TARGET_URI }],
        key: keys.publicKey,
        checkout,
        pauseMs: 300,
      });
      const [part] = manifest.clusters;
      const countOf = (name: string) => part?.collections.find((each) => each.name === name)?.count;
      expect(part?.snapshot).toBe(true);
      expect(countOf('m_between')).toBe(THINGS);
      expect(countOf('a_pairs')).toBeGreaterThanOrEqual(before);
      // More were written while it read; none of them is in one collection and not in the other.
      expect(written).toBeGreaterThan(countOf('a_pairs') ?? 0);
      expect(countOf('z_pairs')).toBe(countOf('a_pairs'));
    } finally {
      stop.abort();
      await writer;
      await db.dropDatabase();
    }
  }, 120_000);

  test('a backup that fails names the cluster, leaves nothing, and the older ones stay', async () => {
    const into = join(dir, 'failed');
    mkdirSync(into);
    cpSync(made.path, join(into, made.manifest.id), { recursive: true });
    const gone: Cluster = { ...cluster('media'), uri: 'mongodb://127.0.0.1:1/' };
    const run = (clusters: Cluster[]) =>
      createBackup({ dir: into, clusters, key: keys.publicKey, checkout, pauseMs: 0 });
    await expect(run([...CLUSTERS, gone])).rejects.toThrow(/^media: no answer/);
    // One that breaks after its first files: a view is not something a backup knows.
    const things = sourceDb('things');
    await things.createCollection('a_view', { viewOn: 'things', pipeline: [] });
    await expect(run(CLUSTERS)).rejects.toThrow(/a_view is a view/);
    await things.dropCollection('a_view');
    expect(readdirSync(into)).toEqual([made.manifest.id]);
    expect(backupsIn(into)).toEqual([made.manifest.id]);
    expect(existsSync(join(into, made.manifest.id, MANIFEST_FILE))).toBe(true);
  }, 120_000);
});
