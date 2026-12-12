import { randomUUID } from 'node:crypto';
import { Socket } from 'node:net';

import { createMongoClient } from '@beautinique/backend-mongo';
import {
  MongoClient,
  MongoServerError,
  type CommandStartedEvent,
  type Db,
  type Document,
} from 'mongodb';

// The tests' real engines (docs/OPERATIONS.md §1 rule 6): `npm run infra:up -- backend`, with `mail`
// and `media` where a service needs them. The integration tests always run, in the CI and on a
// laptop: an engine that does not answer fails the file and says how to start it, so a run without
// the containers is never a pass that Turborepo keeps. `BQ_SKIP_INTEGRATION=1` skips them on
// purpose, on a laptop only (QA S3-05, D-501).
export const MONGO_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
export const VALKEY_PORT = Number(process.env['BQ_VALKEY_PORT'] ?? 6379);
const IN_CI = process.env['CI'] !== undefined;
const SKIP_INTEGRATION = process.env['BQ_SKIP_INTEGRATION'] === '1' && !IN_CI;
export const INTEGRATION_REQUIRED = !SKIP_INTEGRATION;
export const MONGO_URI = `mongodb://127.0.0.1:${String(MONGO_PORT)}/?directConnection=true`;
export const VALKEY_URL = `redis://127.0.0.1:${String(VALKEY_PORT)}`;

/** Whether something answers on a port of this machine. */
export function reachable(port: number): Promise<boolean> {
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
export async function integrationRuns(file: string, ports: readonly number[]): Promise<boolean> {
  if (SKIP_INTEGRATION) {
    console.warn(`BQ_SKIP_INTEGRATION=1: ${file} is skipped on purpose.`);
    return false;
  }
  const up = await Promise.all(ports.map((port) => reachable(port)));
  const down = ports.filter((_, index) => up[index] !== true);
  if (down.length > 0) {
    throw new Error(
      `Nothing answers on port ${down.join(', ')}, so ${file} cannot run: start the containers (npm run infra:up -- backend mail media), or set BQ_SKIP_INTEGRATION=1 to skip the integration tests on purpose.`,
    );
  }
  return true;
}

/** A client with an app name of its own, so a fail point can be aimed at it alone. */
export async function connectTest(
  label: string,
): Promise<{ client: MongoClient; appName: string }> {
  const appName = `bq-test-${label}-${randomUUID().slice(0, 8)}`;
  const client = createMongoClient({ uri: MONGO_URI, appName, maxPoolSize: 20 });
  await client.connect();
  return { client, appName };
}

/**
 * A client that keeps each command it sends (the driver's command monitoring), to see what a
 * query asks of the server, as its `maxTimeMS`.
 */
export async function connectWatched(
  label: string,
): Promise<{ client: MongoClient; started: CommandStartedEvent[] }> {
  const appName = `bq-test-${label}-${randomUUID().slice(0, 8)}`;
  const client = new MongoClient(MONGO_URI, { appName, monitorCommands: true });
  const started: CommandStartedEvent[] = [];
  client.on('commandStarted', (event) => {
    started.push(event);
  });
  await client.connect();
  return { client, started };
}

/** A database of its own for each test file (docs/ARCHITECTURE.md §10.4 rule 9), dropped after. */
export function testDatabase(client: MongoClient, label: string): Db {
  return client.db(`bq_test_${label}_${randomUUID().slice(0, 8)}`);
}

// The `failCommand` fail point is one for the whole server: a test file that sets it would undo
// another's. So a file takes this lock first (in the server, across the files and the packages
// that test at once), holds it until it turns the fail point off, and the others wait for it.
const FAIL_POINT_LOCK = 'failCommand';
const LOCK_MS = 60_000;
const owner = randomUUID();
let holding = false;

// The lock is the tests' own, in plain driver calls, not the lease functions of backend-mongo: those
// are code under test, and a mutant of them would break the lock every test file waits on, so the
// file waits it out instead of failing (2026-12-07, docs/LESSONS.md §6). Its record is a lease's
// (`leases`, `_id`, `owner`, `until`), so it holds against the tests of an older checkout too.
async function tryFailPointLock(client: MongoClient, now: Date): Promise<boolean> {
  try {
    await client
      .db('bq_test_locks')
      .collection<{ _id: string; owner: string; until: Date }>('leases')
      .updateOne(
        { _id: FAIL_POINT_LOCK, $or: [{ owner }, { until: { $lte: now } }] },
        { $set: { owner, until: new Date(now.getTime() + LOCK_MS) } },
        { upsert: true },
      );
    return true;
  } catch (thrown) {
    // Another owner holds it and its time is not out: the upsert met its `_id` (E11000).
    if (thrown instanceof MongoServerError && thrown.code === 11000) return false;
    throw thrown;
  }
}

async function takeFailPointLock(client: MongoClient): Promise<void> {
  const end = performance.now() + 2 * LOCK_MS;
  // A wait on a condition (the lock is free), never a fixed sleep (docs/RULES.md RT-25).
  while (!(await tryFailPointLock(client, new Date()))) {
    if (performance.now() > end) throw new Error('The fail point lock stayed taken.');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  holding = true;
}

/**
 * Sets the `failCommand` fail point (the containers have the test commands on) for `appName`
 * only, so the tests of other packages that run beside it are not touched; the lock above keeps
 * two files from setting it at once.
 */
export async function failPoint(
  client: MongoClient,
  appName: string,
  mode: Document | string,
  data: Document,
): Promise<void> {
  await takeFailPointLock(client);
  await client
    .db('admin')
    .command({ configureFailPoint: 'failCommand', mode, data: { ...data, appName } });
}

/** Makes the next `times` of the given commands from `appName` fail. */
export async function failCommands(
  client: MongoClient,
  appName: string,
  times: number,
  data: Document,
): Promise<void> {
  await failPoint(client, appName, { times }, data);
}

/** Turns the fail point off and gives the lock back; a file that did not set it does nothing. */
export async function failPointOff(client: MongoClient): Promise<void> {
  if (!holding) return;
  await client.db('admin').command({ configureFailPoint: 'failCommand', mode: 'off' });
  await client
    .db('bq_test_locks')
    .collection<{ _id: string; owner: string }>('leases')
    .deleteOne({ _id: FAIL_POINT_LOCK, owner });
  holding = false;
}

/**
 * Ends the transactions that this client left open, as the server sees them: its idle sessions
 * (`$currentOp`) under the client's app name. A change under test can leave one open, such as a
 * commit that a fail point kept from running. The server holds it 60 s
 * (`transactionLifetimeLimitSeconds`), and `dropDatabase` waits for it, past a hook's time and a
 * mutant's time limit (2026-12-08). A test file calls it before it drops its database.
 */
export async function endOpenTransactions(client: MongoClient): Promise<void> {
  const admin = client.db('admin');
  const open = await admin
    .aggregate<{ lsid: Document }>(
      [
        { $currentOp: { idleSessions: true, allUsers: true } },
        {
          $match: {
            type: 'idleSession',
            appName: client.options.appName,
            transaction: { $exists: true },
          },
        },
        { $project: { _id: 0, lsid: 1 } },
      ],
      // $currentOp runs only at the local read concern; the test clients ask for majority.
      { readConcern: { level: 'local' } },
    )
    .toArray();
  if (open.length > 0) await admin.command({ killSessions: open.map(({ lsid }) => lsid) });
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
