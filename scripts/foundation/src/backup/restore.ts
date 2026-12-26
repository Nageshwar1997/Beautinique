// `npm run backup:restore` (docs/OPERATIONS.md §6 rule 7, D-543): one backup into empty databases on
// this laptop, and the proof that it is whole. Every file is read and held against the manifest
// before the first write; then the restored databases are read back and held against it again: each
// collection's count, content, options and indexes, and the audit chain. The first thing that does
// not match stops the restore.
import { BSON, type Db, type Document, type MongoClient } from 'mongodb';

import type { OpeningKey } from '../../../../packages/backend/crypto/src/break-glass.ts';
import {
  createMongoClient,
  releasedFingerprint,
} from '../../../../packages/backend/mongo/src/index.ts';
import { checkAuditChain } from './audit-chain.ts';
import {
  BackupError,
  checkFile,
  documentOf,
  openDataKey,
  readLocked,
  type BackupManifest,
  type FilePlace,
  type ManifestCluster,
  type ManifestCollection,
} from './files.ts';
import { contentOf, schemaHashOf, shapesOf } from './read.ts';

/** A write takes this many documents or this many bytes, whichever is first. */
const WRITE_DOCUMENTS = 1_000;
const WRITE_BYTES = 8 * 1024 ** 2;

export interface RestoreOptions {
  /** The backup's folder and its manifest. */
  folder: string;
  manifest: BackupManifest;
  key: OpeningKey;
  /** The restore's own MongoDB, on 127.0.0.1. */
  uri: string;
  say?: (line: string) => void;
}

export interface RestoredBackup {
  collections: number;
  documents: number;
  /** The days of the audit chain that were checked. */
  auditDays: number;
}

const LAPTOP_HOST = /^mongodb:\/\/127\.0\.0\.1:\d+\//;

const placeIn = (
  { folder, manifest }: Pick<RestoreOptions, 'folder' | 'manifest'>,
  service: string,
  collection: string,
): FilePlace => ({ folder, id: manifest.id, service, collection });

/** Every file of a backup held against its manifest, before anything is written anywhere. */
export async function checkFiles(
  options: Pick<RestoreOptions, 'folder' | 'manifest'>,
  dataKey: Buffer,
): Promise<void> {
  for (const { service, collections } of options.manifest.clusters) {
    for (const collection of collections) {
      await checkFile(placeIn(options, service, collection.name), dataKey, collection);
    }
  }
}

async function writeDocuments(
  db: Db,
  { name }: ManifestCollection,
  place: FilePlace,
  dataKey: Buffer,
): Promise<void> {
  const collection = db.collection(name);
  let batch: Document[] = [];
  let bytes = 0;
  const flush = async (): Promise<void> => {
    if (batch.length === 0) return;
    // A document from before a validator is as it was on live: the validator is for the next write.
    await collection.insertMany(batch, { ordered: true, bypassDocumentValidation: true });
    batch = [];
    bytes = 0;
  };
  for await (const line of readLocked(place, dataKey)) {
    const document = documentOf(line);
    batch.push(document);
    bytes += BSON.calculateObjectSize(document);
    if (batch.length >= WRITE_DOCUMENTS || bytes >= WRITE_BYTES) await flush();
  }
  await flush();
}

async function restoreCluster(
  db: Db,
  cluster: ManifestCluster,
  options: RestoreOptions,
  dataKey: Buffer,
): Promise<void> {
  for (const collection of cluster.collections) {
    await db.createCollection(collection.name, collection.options);
    await writeDocuments(
      db,
      collection,
      placeIn(options, cluster.service, collection.name),
      dataKey,
    );
    const indexes = collection.indexes.filter(({ name }) => name !== '_id_');
    if (indexes.length > 0) await db.command({ createIndexes: collection.name, indexes });
  }
}

/** The restored database read back and held against the manifest. */
export async function checkDatabase(db: Db, cluster: ManifestCluster): Promise<void> {
  const { service, collections } = cluster;
  const shapes = await shapesOf(db);
  const restored = shapes.map(({ name }) => name);
  const expected = collections.map(({ name }) => name);
  if (restored.join('\n') !== expected.join('\n')) {
    throw new BackupError(
      `${service}: the restored collections are ${restored.join(', ')}, the backup's ${expected.join(', ')}.`,
    );
  }
  for (const { name, count, contentHash } of collections) {
    const found = await contentOf(db, name);
    if (found.count !== count) {
      throw new BackupError(
        `${service}/${name} has ${String(found.count)} documents after the restore, the backup ${String(count)}.`,
      );
    }
    if (found.contentHash !== contentHash) {
      throw new BackupError(`${service}/${name} is not the backup's content after the restore.`);
    }
  }
  if (schemaHashOf(shapes) !== cluster.schemaHash) {
    throw new BackupError(`${service}: the options or the indexes are not the backup's.`);
  }
  if (((await releasedFingerprint(db)) ?? null) !== cluster.releasedFingerprint) {
    throw new BackupError(`${service}: the released schema's fingerprint is not the backup's.`);
  }
}

async function checkChain(client: MongoClient, manifest: BackupManifest): Promise<number> {
  const of = (service: string) => manifest.clusters.find((cluster) => cluster.service === service);
  const audit = of('audit');
  const logs = of('logs');
  if (audit === undefined || logs === undefined) {
    throw new BackupError('The backup has no audit or no logs: its audit chain cannot be checked.');
  }
  const { days, problems } = await checkAuditChain(
    client.db(audit.database),
    client.db(logs.database),
    new Date(audit.readAt),
  );
  if (problems.length > 0) {
    const shown = problems.slice(0, 5).map(({ day, what }) => `${day} ${what}`);
    throw new BackupError(
      `The audit chain does not match (${String(problems.length)}): ${shown.join(', ')}.`,
    );
  }
  return days;
}

export async function restoreBackup(options: RestoreOptions): Promise<RestoredBackup> {
  const { manifest, key, uri, say = () => undefined } = options;
  if (!LAPTOP_HOST.test(uri)) {
    throw new BackupError('A restore writes to a MongoDB on 127.0.0.1 only.');
  }
  const dataKey = openDataKey(manifest, key);
  try {
    await checkFiles(options, dataKey);
    say(`The files of ${manifest.id} match the manifest.`);
    const client = createMongoClient({
      uri,
      appName: 'bq-restore',
      maxPoolSize: 4,
      socketTimeoutMS: 0,
    });
    try {
      let collections = 0;
      let documents = 0;
      for (const cluster of manifest.clusters) {
        const db = client.db(cluster.database);
        const there = await db.listCollections({}, { nameOnly: true }).toArray();
        if (there.length > 0) {
          throw new BackupError(`${cluster.database} is not empty: a restore starts from nothing.`);
        }
      }
      for (const cluster of manifest.clusters) {
        const db = client.db(cluster.database);
        await restoreCluster(db, cluster, options, dataKey);
        await checkDatabase(db, cluster);
        const count = cluster.collections.reduce((sum, each) => sum + each.count, 0);
        collections += cluster.collections.length;
        documents += count;
        say(
          `${cluster.service}: ${String(cluster.collections.length)} collections, ${count.toLocaleString('en-IN')} documents; counts, content and indexes match.`,
        );
      }
      const auditDays = await checkChain(client, manifest);
      say(`The audit chain matches: ${String(auditDays)} days and their anchors.`);
      return { collections, documents, auditDays };
    } finally {
      await client.close();
    }
  } finally {
    dataKey.fill(0);
  }
}
