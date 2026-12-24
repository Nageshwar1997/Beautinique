import type * as Mongo from '@beautinique/backend-mongo';
import { expect, test, vi } from 'vitest';

import type { MediaKeys } from '../src/config.ts';
import { openMediaService } from '../src/open.ts';

const opened = vi.hoisted((): Mongo.MongoClientOptions[] => []);

// What each client is opened with; the release one, the last, ends the opening.
vi.mock('@beautinique/backend-mongo', async (importOriginal) => {
  const real = await importOriginal<typeof Mongo>();
  return {
    ...real,
    createMongoClient: (options: Mongo.MongoClientOptions) => {
      opened.push(options);
      if (options.appName === 'bq-media-release') throw new Error('Both clients are opened.');
      return real.createMongoClient(options);
    },
  };
});

test('the release waits for an index build however long it takes; a request does not wait on a silent connection', () => {
  const config = {
    MEDIA_MONGO_URI: 'mongodb://127.0.0.1:27017/',
    MEDIA_RELEASE_MONGO_URI: 'mongodb://127.0.0.1:27017/',
    MEDIA_MONGO_DB: 'bq_test_media_clients',
  } as MediaKeys;

  expect(() => openMediaService(config, {} as never)).toThrow('Both clients are opened.');

  expect(opened.map(({ appName, socketTimeoutMS }) => [appName, socketTimeoutMS])).toEqual([
    ['bq-media', undefined],
    ['bq-media-release', 0],
  ]);
});
