import { Socket } from 'node:net';

import type { Db, Document } from 'mongodb';

// The tests' real MongoDB (docs/OPERATIONS.md §1 rule 6): `npm run infra:up -- backend`. The CI has
// it up. On a laptop with no container up the integration tests are skipped, and say so; in the CI
// a MongoDB that does not answer is a failure, not a skip.
export const MONGO_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
export const IN_CI = process.env['CI'] !== undefined;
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

/** Whether a file's integration tests run: always in the CI, on a laptop when MongoDB is up. */
export async function integrationRuns(file: string): Promise<boolean> {
  if (IN_CI) return true;
  const up = await mongoReachable();
  if (!up) {
    console.warn(`MongoDB does not answer on port ${String(MONGO_PORT)}: ${file} is skipped.`);
  }
  return up;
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
