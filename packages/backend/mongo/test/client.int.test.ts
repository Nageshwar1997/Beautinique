import { randomUUID } from 'node:crypto';

import type { MongoClient } from 'mongodb';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

import { createMongoClient } from '../src/client.ts';
import { isMongoUnavailable } from '../src/errors.ts';
import { setUpOnce } from './utils/hooks.ts';
import {
  connectTest,
  failCommands,
  failPointOff,
  integrationRuns,
  MONGO_URI,
  testDatabase,
} from './utils/mongo.ts';

const runs = await integrationRuns('client.int.test.ts');

describe.skipIf(!runs)('a connection that has gone silent, on the real MongoDB', () => {
  let admin: MongoClient;
  let client: MongoClient;
  const appName = `bq-test-silent-${randomUUID().slice(0, 8)}`;

  setUpOnce(async () => {
    ({ client: admin } = await connectTest('silent-admin'));
    client = createMongoClient({ uri: MONGO_URI, appName, maxPoolSize: 1, socketTimeoutMS: 200 });
    await client.connect();
  });

  afterEach(async () => {
    await failPointOff(admin);
  });

  afterAll(async () => {
    await client.close();
    await admin.close();
  });

  it('a read of it ends as unavailable, and its place in the pool is free again', async () => {
    const items = testDatabase(client, 'silent').collection('items');
    // The read and the driver's one more try: the server says nothing to either for 3 seconds.
    await failCommands(admin, appName, 2, {
      failCommands: ['find'],
      blockConnection: true,
      blockTimeMS: 3_000,
    });

    const ended = await items.findOne({}).then(
      () => 'answered',
      (thrown: unknown) => thrown,
    );

    expect(isMongoUnavailable(ended)).toBe(true);
    expect(await items.findOne({})).toBeNull();
  });
});
