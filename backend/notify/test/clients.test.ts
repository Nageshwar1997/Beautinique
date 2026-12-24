import type * as Mongo from '@beautinique/backend-mongo';
import { expect, test, vi } from 'vitest';

import type { NotifyKeys } from '../src/config.ts';
import { openNotifyService } from '../src/service.ts';

const opened = vi.hoisted((): Mongo.MongoClientOptions[] => []);

// What each client is opened with; the release one, the last, ends the opening.
vi.mock('@beautinique/backend-mongo', async (importOriginal) => {
  const real = await importOriginal<typeof Mongo>();
  return {
    ...real,
    createMongoClient: (options: Mongo.MongoClientOptions) => {
      opened.push(options);
      if (options.appName === 'bq-notify-release') throw new Error('Both clients are opened.');
      return real.createMongoClient(options);
    },
  };
});

test('the release waits for an index build however long it takes; a request does not wait on a silent connection', () => {
  const config = {
    NOTIFY_MONGO_URI: 'mongodb://127.0.0.1:27017/',
    NOTIFY_RELEASE_MONGO_URI: 'mongodb://127.0.0.1:27017/',
    NOTIFY_MONGO_DB: 'bq_test_notify_clients',
  } as NotifyKeys;

  expect(() => openNotifyService(config, {} as never)).toThrow('Both clients are opened.');

  expect(opened.map(({ appName, socketTimeoutMS }) => [appName, socketTimeoutMS])).toEqual([
    ['bq-notify', undefined],
    ['bq-notify-release', 0],
  ]);
});
