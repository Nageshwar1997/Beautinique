// How a backup and a restore read a MongoDB database (docs/OPERATIONS.md §6 rules 6 and 7, D-543):
// with the read-only user, in `_id` order, in large batches with a rest between them, since a free
// cluster takes 100 operations a second and Render's own work goes on beside this.
import { setTimeout as pause } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

import type { ClientSession, Db, Document, MongoClient } from 'mongodb';

import { createMongoClient } from '../../../../packages/backend/mongo/src/index.ts';
import { uriKeyOf, type Cluster } from './clusters.ts';
import { BackupError, ContentHash, lineOf, sha256Of } from './files.ts';

/** The documents of one batch, and the rest after each: at most about 20 reads a second. */
export const READ_BATCH = 1_000;
export const READ_PAUSE_MS = 50;

/** A database that is reached, and how much it holds. */
export interface OpenCluster extends Cluster {
  client: MongoClient;
  db: Db;
  /** The size of its documents, to hold against the 10 GB a week (rule 6). */
  dataBytes: number;
}

// What a read-only user never has. Every one of them writes data, a schema or a user.
const WRITE_ACTIONS: ReadonlySet<string> = new Set([
  'insert',
  'update',
  'remove',
  'bypassDocumentValidation',
  'createCollection',
  'createIndex',
  'collMod',
  'dropCollection',
  'dropDatabase',
  'dropIndex',
  'renameCollectionSameDB',
  'convertToCapped',
  'createUser',
  'createRole',
  'grantRole',
  'anyAction',
]);

interface ConnectionStatus {
  authInfo?: {
    authenticatedUserPrivileges?: { resource?: Document; actions?: string[] }[];
  };
}

/** What a user may write in a database, from `connectionStatus`; nothing for a read-only one. */
export function writeActionsOf(status: ConnectionStatus, database: string): string[] {
  const found = (status.authInfo?.authenticatedUserPrivileges ?? [])
    .filter(({ resource }) => {
      const db: unknown = resource?.['db'];
      // No `db` is the whole cluster, and an empty one is every database.
      return db === undefined || db === '' || db === database;
    })
    .flatMap(({ actions = [] }) => actions.filter((action) => WRITE_ACTIONS.has(action)));
  return [...new Set(found)].sort();
}

// Unauthorized, AuthenticationFailed, and Atlas's own code for both.
const REFUSED = new Set([13, 18, 8000]);

// Why a cluster could not be opened, in words, without the address or the user.
function openProblem({ service, database }: Cluster, error: unknown): string {
  if (error instanceof BackupError) return error.message;
  const { code, name } = error as { code?: unknown; name?: string };
  if (typeof code === 'number' && REFUSED.has(code)) {
    return `${service}: refused (${uriKeyOf(service)}): the password is wrong, or the user has no read role on ${database}.`;
  }
  if (name === 'MongoParseError' || name === 'MongoInvalidArgumentError' || code === 'ENOTFOUND') {
    return `${service}: ${uriKeyOf(service)} is not a cluster's address.`;
  }
  return `${service}: no answer (${name ?? 'Error'}). Is this laptop's IP in the project's IP Access List, and the cluster not paused?`;
}

/** Connects to every cluster before anything is read; each one that does not answer is named. */
export async function openClusters(clusters: readonly Cluster[]): Promise<OpenCluster[]> {
  const opened: OpenCluster[] = [];
  const problems: string[] = [];
  await Promise.all(
    clusters.map(async (cluster) => {
      let client: MongoClient | undefined;
      try {
        client = createMongoClient({
          uri: cluster.uri,
          appName: 'bq-backup',
          maxPoolSize: 2,
          socketTimeoutMS: 0,
        });
        const db = client.db(cluster.database);
        const status = (await db.command({
          connectionStatus: 1,
          showPrivileges: true,
        })) as ConnectionStatus;
        const writes = writeActionsOf(status, cluster.database);
        if (writes.length > 0) {
          throw new BackupError(
            `${cluster.service}: this user can write (${writes.slice(0, 3).join(', ')}): a backup reads with the read-only user (D-543).`,
          );
        }
        const stats = await db.command({ dbStats: 1 });
        opened.push({ ...cluster, client, db, dataBytes: Number(stats['dataSize'] ?? 0) });
      } catch (error) {
        problems.push(openProblem(cluster, error));
        await client?.close();
      }
    }),
  );
  if (problems.length > 0) {
    await closeClusters(opened);
    throw new BackupError(problems.sort().join('\n'));
  }
  // In the order they were given: audit first, logs last (clusters.ts).
  return clusters.map(
    ({ service }) => opened.find((cluster) => cluster.service === service) as OpenCluster,
  );
}

export async function closeClusters(clusters: readonly OpenCluster[]): Promise<void> {
  await Promise.all(clusters.map(({ client }) => client.close()));
}

/** A collection's options and indexes, as plain JSON, for the manifest. */
export interface CollectionShape {
  name: string;
  options: Record<string, unknown>;
  indexes: Record<string, unknown>[];
}

// What the server gives must be the same after JSON, or the restore would make another schema.
function plain<T>(value: T, where: string): T {
  const back = JSON.parse(JSON.stringify(value)) as T;
  if (!isDeepStrictEqual(back, value)) {
    throw new BackupError(`${where} has a value plain JSON does not keep.`);
  }
  return back;
}

/** Every collection of a database with its options and indexes, by name; the server's own are left. */
export async function shapesOf(db: Db): Promise<CollectionShape[]> {
  const listed = (await db.listCollections().toArray()) as {
    name: string;
    type?: string;
    options?: Record<string, unknown>;
  }[];
  const shapes: CollectionShape[] = [];
  for (const { name, type = 'collection', options = {} } of listed) {
    if (name.startsWith('system.')) continue;
    if (type !== 'collection') {
      throw new BackupError(`${db.databaseName}.${name} is a ${type}: a backup has no way for it.`);
    }
    const indexes = (await db.collection(name).listIndexes().toArray()) as Record<
      string,
      unknown
    >[];
    shapes.push({
      name,
      options: plain(options, `The options of ${name}`),
      indexes: plain(indexes, `An index of ${name}`).sort((a, b) =>
        String(a['name']).localeCompare(String(b['name'])),
      ),
    });
  }
  return shapes.sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** One hash of every collection's name, options and indexes. */
export const schemaHashOf = (shapes: readonly CollectionShape[]): string =>
  sha256Of(JSON.stringify(shapes.map(({ name, options, indexes }) => [name, options, indexes])));

export interface ReadOptions {
  /** A snapshot session: every collection as it was at one moment. */
  session?: ClientSession;
  /** @default READ_PAUSE_MS */
  pauseMs?: number;
}

/** The documents of a collection as the server's own bytes, in `_id` order. */
async function* rawDocuments(
  db: Db,
  collection: string,
  { session, pauseMs = READ_PAUSE_MS }: ReadOptions,
): AsyncGenerator<Uint8Array> {
  const cursor = db.collection(collection).find(
    {},
    {
      raw: true,
      batchSize: READ_BATCH,
      sort: { _id: 1 },
      hint: { _id: 1 },
      // Named on the read itself: the client's own `majority` would win over the session's, and the
      // server would then give each collection at another moment, with no error.
      ...(session === undefined ? {} : { session, readConcern: { level: 'snapshot' } }),
    },
  );
  let read = 0;
  for await (const document of cursor) {
    yield document as unknown as Uint8Array;
    read += 1;
    if (read % READ_BATCH === 0 && pauseMs > 0) await pause(pauseMs);
  }
}

/** The lines of a collection; `content` and `reordered` are of the lines that have passed. */
export class CollectionLines {
  readonly content = new ContentHash();
  reordered = 0;
  readonly #db: Db;
  readonly #collection: string;
  readonly #options: ReadOptions;

  constructor(db: Db, collection: string, options: ReadOptions = {}) {
    this.#db = db;
    this.#collection = collection;
    this.#options = options;
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<string> {
    const where = `${this.#db.databaseName}.${this.#collection}`;
    for await (const raw of rawDocuments(this.#db, this.#collection, this.#options)) {
      const { line, reordered } = lineOf(raw, where);
      if (reordered) this.reordered += 1;
      this.content.add(line);
      yield line;
    }
  }
}

/** The count and hash of a collection that is only looked at (a restored one). */
export async function contentOf(
  db: Db,
  collection: string,
): Promise<{ count: number; contentHash: string }> {
  const lines = new CollectionLines(db, collection, { pauseMs: 0 });
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the lines are only passed through
  for await (const _line of lines);
  return { count: lines.content.count, contentHash: lines.content.digest() };
}
