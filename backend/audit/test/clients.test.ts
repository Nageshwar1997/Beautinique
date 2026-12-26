import type * as Mongo from '@beautinique/backend-mongo';
import { createFakeClock } from '@beautinique/shared-clock';
import type { MongoClient } from 'mongodb';
import { beforeEach, expect, test, vi } from 'vitest';

import type * as ChainModule from '../src/chain.ts';
import { createChain, JOB_MAX_TIME_MS } from '../src/chain.ts';
import { releaseAuditSchema } from '../src/release.ts';
import { openAuditService } from '../src/service.ts';
import { memoryLogger, notifyFake } from './utils/fixtures.ts';

const URI = 'mongodb://127.0.0.1:27017/';
const clock = createFakeClock(new Date('2026-12-03T09:02:30.000Z'));
const opened = vi.hoisted((): MongoClient[] => []);

vi.mock('@beautinique/backend-mongo', async (importOriginal) => {
  const real = await importOriginal<typeof Mongo>();
  return {
    ...real,
    createMongoClient: (options: Mongo.MongoClientOptions) => {
      const client = real.createMongoClient(options);
      opened.push(client);
      return client;
    },
    releaseSchema: () => Promise.resolve({ changes: [] }),
  };
});
vi.mock('../src/chain.ts', async (importOriginal) => {
  const real = await importOriginal<typeof ChainModule>();
  return { ...real, createChain: vi.fn(real.createChain) };
});

const limitsOf = ({ options }: MongoClient) => [
  options.appName,
  options.maxPoolSize,
  options.socketTimeoutMS,
];

beforeEach(() => {
  opened.length = 0;
});

test("the chain's reads of a minute have a client of their own; the writes end in 10 seconds on a silent connection", async () => {
  const service = openAuditService(
    { AUDIT_MONGO_URI: URI, AUDIT_MONGO_DB: 'bq_test_audit_clients' },
    {
      clock,
      logger: memoryLogger(),
      facades: notifyFake().facades,
      alert: () => undefined,
      actorOf: () => undefined,
    },
  );

  expect(opened.map(limitsOf)).toEqual([
    ['bq-audit', 3, 10_000],
    ['bq-audit-chain', 2, 70_000],
  ]);
  // Longer than the server's own limit of a read, so that limit is the one that ends it.
  expect(70_000).toBeGreaterThan(JOB_MAX_TIME_MS);
  const chainDb = vi.mocked(createChain).mock.calls[0]?.[0].db;
  expect(chainDb?.client).toBe(opened[1]);
  expect(chainDb?.databaseName).toBe('bq_test_audit_clients');

  const closed = opened.map((client) => vi.spyOn(client, 'close'));
  await service.stop();
  for (const close of closed) expect(close).toHaveBeenCalled();
});

test('the release waits for an index build however long it takes', async () => {
  await releaseAuditSchema(
    { where: 'development', uri: URI, dbName: 'bq_test_audit_clients' },
    { clock, owner: 'test' },
  );

  expect(opened.map(limitsOf)).toEqual([['bq-audit-release', 1, 0]]);
});
