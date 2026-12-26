import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type * as Mongo from '../../../../packages/backend/mongo/src/index.ts';
import { openClusters } from '../../src/backup/read.ts';
import { restoreBackup } from '../../src/backup/restore.ts';
import { smallBackup, temporaryFolder } from './fixtures.ts';

const opened = vi.hoisted((): Mongo.MongoClientOptions[] => []);

vi.mock('../../../../packages/backend/mongo/src/index.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof Mongo>()),
  createMongoClient: (options: Mongo.MongoClientOptions) => {
    opened.push(options);
    throw new Error('The client is opened.');
  },
}));

const URI = 'mongodb://127.0.0.1:27017/';
let folder: ReturnType<typeof temporaryFolder>;

beforeEach(() => {
  opened.length = 0;
  folder = temporaryFolder();
});
afterEach(() => {
  folder.remove();
});

test('a backup and a restore wait for the server however long one step takes (an index build says nothing)', async () => {
  const { manifest, keys } = await smallBackup(folder.path, ['{"_id":1}']);

  await expect(openClusters([{ service: 'logs', database: 'bq_logs', uri: URI }])).rejects.toThrow(
    'logs: no answer',
  );
  await expect(
    restoreBackup({ folder: folder.path, manifest, key: keys.privateKey, uri: URI }),
  ).rejects.toThrow('The client is opened.');

  expect(opened.map(({ appName, socketTimeoutMS }) => [appName, socketTimeoutMS])).toEqual([
    ['bq-backup', 0],
    ['bq-restore', 0],
  ]);
});
