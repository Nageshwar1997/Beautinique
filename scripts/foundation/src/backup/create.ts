// `npm run backup` (docs/OPERATIONS.md §6, D-543): every live cluster's data, read with its read-only
// user, into one locked folder of `backups/`. It is written beside as `<name>.partial`, read back
// from the disk and held against its manifest, and only then takes its name; the older ones go after
// that, down to KEEP_BACKUPS. A backup that fails leaves nothing, and the older ones as they were.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { MongoError, type ClientSession } from 'mongodb';

import type { SealingKey } from '../../../../packages/backend/crypto/src/index.ts';
import { releasedFingerprint } from '../../../../packages/backend/mongo/src/index.ts';
import type { Cluster } from './clusters.ts';
import {
  backupIdOf,
  BackupError,
  checkFile,
  MANIFEST_FILE,
  MANIFEST_FORMAT,
  manifestText,
  newDataKey,
  sealManifest,
  sha256Of,
  writeLocked,
  type BackupManifest,
  type ManifestCluster,
  type ManifestCollection,
} from './files.ts';
import {
  closeClusters,
  CollectionLines,
  openClusters,
  schemaHashOf,
  shapesOf,
  type OpenCluster,
  type ReadOptions,
} from './read.ts';
import { emptyFolder, finishBackup, partialOf, removeFolder, takeOldAway } from './store.ts';

/** The checkout a backup is made from. */
export interface Checkout {
  commit: string;
  dirty: boolean;
}

export interface CreateOptions {
  /** The folder of the backups. */
  dir: string;
  clusters: readonly Cluster[];
  key: SealingKey;
  checkout: Checkout;
  say?: (line: string) => void;
  /** @default now */
  now?: () => Date;
  /** The rest between two batches; tests give 0. */
  pauseMs?: number;
}

export interface CreatedBackup {
  manifest: BackupManifest;
  path: string;
  /** SHA-256 of the manifest's file: it goes into the Ops page's note, out of this laptop. */
  manifestHash: string;
  /** The older backups that went. */
  removed: string[];
}

const megabytes = (bytes: number): string => `${(bytes / 1024 ** 2).toFixed(1)} MB`;

interface Writing {
  folder: string;
  id: string;
  dataKey: Buffer;
}

async function writeCollections(
  cluster: OpenCluster,
  names: readonly string[],
  { folder, id, dataKey }: Writing,
  options: ReadOptions,
): Promise<Map<string, Omit<ManifestCollection, 'name' | 'options' | 'indexes'>>> {
  const { service, db } = cluster;
  emptyFolder(join(folder, service));
  const written = new Map<string, Omit<ManifestCollection, 'name' | 'options' | 'indexes'>>();
  // One after another: a free cluster is slow, and the names' order reads audit's days before the
  // entries they close.
  for (const collection of names) {
    const lines = new CollectionLines(db, collection, options);
    const file = await writeLocked({ folder, id, service, collection }, dataKey, lines);
    written.set(collection, {
      count: lines.content.count,
      contentHash: lines.content.digest(),
      reordered: lines.reordered,
      ...file,
    });
  }
  return written;
}

/**
 * One cluster's part. All its collections are read as they were at one moment (a snapshot session);
 * where the server does not take that, or the read outlives the snapshot it keeps (5 minutes), they
 * are read again one after another, and the manifest says so.
 */
async function writeCluster(
  cluster: OpenCluster,
  writing: Writing,
  now: () => Date,
  pauseMs: number | undefined,
): Promise<ManifestCluster> {
  const { service, database, db, client } = cluster;
  const readAt = now().toISOString();
  const shapes = await shapesOf(db);
  const names = shapes.map(({ name }) => name);
  const fingerprint = await releasedFingerprint(db);
  const options = pauseMs === undefined ? {} : { pauseMs };
  let snapshot = true;
  let written: Awaited<ReturnType<typeof writeCollections>>;
  const session: ClientSession = client.startSession({ snapshot: true });
  try {
    written = await writeCollections(cluster, names, writing, { ...options, session });
  } catch (error) {
    if (!(error instanceof MongoError)) throw error;
    snapshot = false;
    written = await writeCollections(cluster, names, writing, options);
  } finally {
    await session.endSession();
  }
  return {
    kind: 'mongo',
    service,
    database,
    readAt,
    snapshot,
    releasedFingerprint: fingerprint ?? null,
    schemaHash: schemaHashOf(shapes),
    collections: shapes.map((shape) => ({
      ...shape,
      ...(written.get(shape.name) as Omit<ManifestCollection, 'name' | 'options' | 'indexes'>),
    })),
  };
}

export async function createBackup({
  dir,
  clusters,
  key,
  checkout,
  say = () => undefined,
  now = () => new Date(),
  pauseMs,
}: CreateOptions): Promise<CreatedBackup> {
  const startedAt = now();
  const id = backupIdOf(startedAt);
  const opened = await openClusters(clusters);
  const folder = join(dir, partialOf(id));
  try {
    const bytes = opened.reduce((sum, cluster) => sum + cluster.dataBytes, 0);
    say(`${String(opened.length)} clusters answer, ${megabytes(bytes)} of data to read.`);
    mkdirSync(dir, { recursive: true });
    emptyFolder(folder);
    const { dataKey, sealedKey } = newDataKey(id, key);
    const parts: ManifestCluster[] = [];
    for (const cluster of opened) {
      const part = await writeCluster(cluster, { folder, id, dataKey }, now, pauseMs);
      parts.push(part);
      const documents = part.collections.reduce((sum, each) => sum + each.count, 0);
      say(
        `${part.service}: ${String(part.collections.length)} collections, ${documents.toLocaleString('en-IN')} documents, ${megabytes(cluster.dataBytes)}${part.snapshot ? '' : ' (read one collection after another, not at one moment)'}`,
      );
    }
    const manifest = sealManifest(
      {
        format: MANIFEST_FORMAT,
        id,
        startedAt: startedAt.toISOString(),
        finishedAt: now().toISOString(),
        ...checkout,
        keyId: key.id,
        sealedKey,
        clusters: parts,
      },
      dataKey,
    );
    // Read back from the disk while the files' key is still here: later only the owner can.
    for (const { service, collections } of parts) {
      for (const collection of collections) {
        const place = { folder, id, service, collection: collection.name };
        await checkFile(place, dataKey, collection);
      }
    }
    dataKey.fill(0);
    const text = manifestText(manifest);
    const manifestPath = join(folder, MANIFEST_FILE);
    writeFileSync(manifestPath, text, { flag: 'wx' });
    if (readFileSync(manifestPath, 'utf8') !== text) {
      throw new BackupError('The manifest was not written as it is.');
    }
    const path = await finishBackup(dir, id);
    return { manifest, path, manifestHash: sha256Of(text), removed: takeOldAway(dir, say) };
  } catch (error) {
    removeFolder(folder);
    throw error;
  } finally {
    await closeClusters(opened);
  }
}
