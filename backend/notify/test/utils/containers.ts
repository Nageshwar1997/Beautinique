import { Socket } from 'node:net';

import type { Db, Document } from 'mongodb';

// The tests' real engines (docs/OPERATIONS.md §1 rule 6): `npm run infra:up -- backend`, with `mail`
// and `media` where a service needs them. The integration tests always run, in the CI and on a
// laptop: an engine that does not answer fails the file and says how to start it, so a run without
// the containers is never a pass that Turborepo keeps. `BQ_SKIP_INTEGRATION=1` skips them on
// purpose, on a laptop only (QA S3-05, D-501).
export const MONGO_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
export const VALKEY_PORT = Number(process.env['BQ_VALKEY_PORT'] ?? 6379);
export const MAIL_PORT = Number(process.env['BQ_MAIL_PORT'] ?? 8025);
export const IN_CI = process.env['CI'] !== undefined;
const SKIP_INTEGRATION = process.env['BQ_SKIP_INTEGRATION'] === '1' && !IN_CI;
export const MONGO_URI = `mongodb://127.0.0.1:${String(MONGO_PORT)}/?directConnection=true`;
export const VALKEY_URL = `redis://127.0.0.1:${String(VALKEY_PORT)}`;
export const MAIL_URL = `http://127.0.0.1:${String(MAIL_PORT)}`;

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
