import type * as Mongo from '@beautinique/backend-mongo';
import { expect, test, vi } from 'vitest';

import type { IdentityKeys } from '../src/config.ts';
import { openIdentityService } from '../src/service.ts';

const opened = vi.hoisted((): Mongo.MongoClientOptions[] => []);

// What each client is opened with; the release one, the last, ends the opening.
vi.mock('@beautinique/backend-mongo', async (importOriginal) => {
  const real = await importOriginal<typeof Mongo>();
  return {
    ...real,
    createMongoClient: (options: Mongo.MongoClientOptions) => {
      opened.push(options);
      if (options.appName === 'bq-identity-release') throw new Error('Both clients are opened.');
      return real.createMongoClient(options);
    },
  };
});

test('the release waits for an index build however long it takes; a request does not wait on a silent connection', () => {
  const config = {
    IDENTITY_MONGO_URI: 'mongodb://127.0.0.1:27017/',
    IDENTITY_RELEASE_MONGO_URI: 'mongodb://127.0.0.1:27017/',
    IDENTITY_MONGO_DB: 'bq_test_identity_clients',
  } as IdentityKeys;

  expect(() => openIdentityService(config, {} as never)).toThrow('Both clients are opened.');

  expect(opened.map(({ appName, socketTimeoutMS }) => [appName, socketTimeoutMS])).toEqual([
    ['bq-identity', undefined],
    ['bq-identity-release', 0],
  ]);
});
