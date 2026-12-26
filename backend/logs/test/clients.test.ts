import type * as Mongo from '@beautinique/backend-mongo';
import { systemClock } from '@beautinique/shared-clock';
import { expect, test, vi } from 'vitest';

import { releaseLogsSchema } from '../src/release.ts';

const opened = vi.hoisted((): Mongo.MongoClientOptions[] => []);

vi.mock('@beautinique/backend-mongo', async (importOriginal) => ({
  ...(await importOriginal<typeof Mongo>()),
  createMongoClient: (options: Mongo.MongoClientOptions) => {
    opened.push(options);
    throw new Error('The client is opened.');
  },
}));

test('the release waits for an index build however long it takes', async () => {
  await expect(
    releaseLogsSchema(
      { where: 'development', uri: 'mongodb://127.0.0.1:27017/', dbName: 'bq_test_logs_clients' },
      { clock: systemClock, owner: 'test' },
    ),
  ).rejects.toThrow('The client is opened.');

  expect(opened.map(({ appName, socketTimeoutMS }) => [appName, socketTimeoutMS])).toEqual([
    ['bq-logs-release', 0],
  ]);
});
