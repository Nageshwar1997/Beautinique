import { randomUUID } from 'node:crypto';

import type { MongoClient } from 'mongodb';
import { afterAll, describe, expect, it } from 'vitest';

import { createMongoClient } from '../src/client.ts';
import { watchPoolWait } from '../src/pool-wait.ts';
import { setUpOnce } from './utils/hooks.ts';
import {
  connectTest,
  failCommands,
  failPointOff,
  integrationRuns,
  MONGO_URI,
  testDatabase,
} from './utils/mongo.ts';

const runs = await integrationRuns('pool-wait.int.test.ts');

// How long the fail point holds the first find's connection: the second find waits about this long.
const BLOCK_MS = 400;

describe.skipIf(!runs)('the pool wait on the real MongoDB (D-494)', () => {
  let admin: MongoClient;
  let client: MongoClient;
  let appName: string;

  setUpOnce(async () => {
    ({ client: admin } = await connectTest('pool-wait-admin'));
    // One connection only, so a second operation waits for the first one's.
    appName = `bq-test-pool-wait-${randomUUID().slice(0, 8)}`;
    client = createMongoClient({ uri: MONGO_URI, appName, maxPoolSize: 1 });
    await client.connect();
  });

  afterAll(async () => {
    await failPointOff(admin);
    await client.close();
    await admin.close();
  });

  it('AC-LOGS-4: a pool of one connection held by a slow find makes the next find wait, and the take tells it', async () => {
    const db = testDatabase(client, 'pool_wait');
    const wait = watchPoolWait(client);
    try {
      // The first checkouts (the connection's making) are not what this test measures.
      await db.collection('things').findOne({});
      wait.take();
      await failCommands(admin, appName, 1, {
        failCommands: ['find'],
        blockConnection: true,
        blockTimeMS: BLOCK_MS,
      });

      await Promise.all([db.collection('things').findOne({}), db.collection('things').findOne({})]);

      const longest = wait.take();
      expect(longest).toBeGreaterThanOrEqual(BLOCK_MS - 50);
      expect(longest).toBeLessThan(BLOCK_MS * 10);
      expect(wait.take()).toBe(0);
    } finally {
      wait.stop();
      await failPointOff(admin);
      await db.dropDatabase();
    }
  });
});
