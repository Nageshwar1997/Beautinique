import { Socket } from 'node:net';

import { MongoClient, type CommandStartedEvent, type Db, type Document } from 'mongodb';

// The tests' real engines (docs/OPERATIONS.md §1 rule 6): `npm run infra:up -- backend`, with `mail`
// and `media` where a service needs them. The integration tests always run, in the CI and on a
// laptop: an engine that does not answer fails the file and says how to start it, so a run without
// the containers is never a pass that Turborepo keeps. `BQ_SKIP_INTEGRATION=1` skips them on
// purpose, on a laptop only (D-501).
export const MONGO_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
export const IN_CI = process.env['CI'] !== undefined;
const SKIP_INTEGRATION = process.env['BQ_SKIP_INTEGRATION'] === '1' && !IN_CI;
export const MONGO_URI = `mongodb://127.0.0.1:${String(MONGO_PORT)}/?directConnection=true`;

function mongoReachable(port = MONGO_PORT): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new Socket();
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(1_000);
    socket.once('connect', () => {
      done(true);
    });
    socket.once('timeout', () => {
      done(false);
    });
    socket.once('error', () => {
      done(false);
    });
    socket.connect(port, '127.0.0.1');
  });
}

/**
 * Whether a file's integration tests run: always, unless BQ_SKIP_INTEGRATION=1 on a laptop. An
 * engine that does not answer is a failure, not a skip.
 */
export async function integrationRuns(file: string): Promise<boolean> {
  if (SKIP_INTEGRATION) {
    console.warn(`BQ_SKIP_INTEGRATION=1: ${file} is skipped on purpose.`);
    return false;
  }
  if (!(await mongoReachable(MONGO_PORT))) {
    throw new Error(
      `MongoDB does not answer on port ${String(MONGO_PORT)}, so ${file} cannot run: start it (npm run infra:up -- backend), or set BQ_SKIP_INTEGRATION=1 to skip the integration tests on purpose.`,
    );
  }
  return true;
}

/** The longest TTL MongoDB takes: 2^31 - 1 seconds, about 68 years. */
export const HELD_TTL_SECONDS = 2_147_483_647;

/**
 * The tests' days are fixed (a fake clock), but MongoDB's TTL monitor deletes by the wall clock, once
 * a minute: once a fixed day is older than its TTL, the monitor may take a test's records between two
 * of its steps. So a test database holds every TTL at the longest MongoDB takes, and only a test
 * deletes what it wrote. Gives the TTLs the release made, by `collection.index`, in seconds.
 */
export async function holdTtls(db: Db): Promise<Record<string, number>> {
  const released: Record<string, number> = {};
  const collections = await db
    .listCollections({ type: 'collection' }, { nameOnly: true })
    .toArray();
  for (const { name } of collections) {
    for (const index of (await db.collection(name).listIndexes().toArray()) as Document[]) {
      const seconds: unknown = index['expireAfterSeconds'];
      if (typeof seconds !== 'number') continue;
      const indexName = String(index['name']);
      released[`${name}.${indexName}`] = seconds;
      await db.command({
        collMod: name,
        index: { name: indexName, expireAfterSeconds: HELD_TTL_SECONDS },
      });
    }
  }
  return released;
}

/** A client that keeps each command it sends, to see what a query asks of the server. */
export function watchedClient(label: string): {
  client: MongoClient;
  started: CommandStartedEvent[];
} {
  const client = new MongoClient(MONGO_URI, {
    appName: `bq-test-${label}`,
    maxPoolSize: 5,
    ignoreUndefined: true,
    monitorCommands: true,
  });
  const started: CommandStartedEvent[] = [];
  client.on('commandStarted', (event) => {
    started.push(event);
  });
  return { client, started };
}

const READS = new Set(['find', 'aggregate', 'count', 'distinct']);

/** The reads of these commands outside a transaction, as `<command> <collection> <maxTimeMS>`. */
export const readTimesOf = (started: readonly CommandStartedEvent[]): string[] =>
  started
    .filter(({ commandName, command }) => READS.has(commandName) && command['autocommit'] !== false)
    .map(
      ({ commandName, command }) =>
        `${commandName} ${String(command[commandName])} ${String(command['maxTimeMS'])}`,
    );
