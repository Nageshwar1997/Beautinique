import type { TimerOptions } from 'node:timers';
import type * as Timers from 'node:timers/promises';

import { paise } from '@beautinique/shared-money';
import { createFakeClock } from '@beautinique/shared-clock';
import { type Db, type Document, MongoClient } from 'mongodb';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { defineCollections, retentionProblems, type CollectionSpec } from '../src/collections.ts';
import { idempotencyCollection } from '../src/idempotency.ts';
import { acquireLease, LEASES_COLLECTION, leasesCollection, releaseLease } from '../src/lease.ts';
import { MONEY_BSON_SCHEMA, moneyToBson } from '../src/money.ts';
import {
  MIGRATIONS_COLLECTION,
  migrationsCollection,
  releasedFingerprint,
  releaseSchema,
  runDataMigrations,
  type DataMigration,
} from '../src/release.ts';
import { setUpOnce } from './utils/hooks.ts';
import {
  connectTest,
  connectWatched,
  integrationRuns,
  MONGO_URI,
  queriesOf,
  testDatabase,
} from './utils/mongo.ts';

// The waits of the release step, as asked, and a hook to change the database while one waits. A
// wait lasts at most 20 ms in fact (the time of a lease is the fake clock's), and the 51st wait of a
// test fails: no test here waits more than 10 times, so a change that keeps waiting fails at once.
// The signal each wait was given is kept too: a wait cut to 20 ms ends on its own, so only the
// signal shows that a stop ends it at once.
const waits = vi.hoisted(() => ({
  pauses: [] as number[],
  signals: [] as (AbortSignal | undefined)[],
  during: undefined as (() => Promise<unknown>) | undefined,
}));
vi.mock('node:timers/promises', async (importOriginal) => {
  const real = await importOriginal<typeof Timers>();
  return {
    ...real,
    setTimeout: async (ms: number, value?: unknown, options?: TimerOptions) => {
      waits.pauses.push(ms);
      waits.signals.push(options?.signal);
      if (waits.pauses.length > 50) throw new Error('The release step waited 51 times.');
      await waits.during?.();
      return real.setTimeout(Math.min(ms, 20), value, options);
    },
  };
});

beforeEach(() => {
  waits.pauses.length = 0;
  waits.signals.length = 0;
  waits.during = undefined;
});

const runs = await integrationRuns('release.int.test.ts');
const START = new Date('2026-11-26T10:00:00.000Z');

/**
 * The database as it is, but the first time a lease is asked for, `before` runs first: what another
 * instance does just then.
 */
function withLeaseRace(db: Db, before: () => Promise<unknown>): Db {
  let raced = false;
  const bind = (target: object, key: PropertyKey): unknown => {
    const value: unknown = Reflect.get(target, key, target);
    return typeof value === 'function'
      ? (value as (...args: unknown[]) => unknown).bind(target)
      : value;
  };
  return new Proxy(db, {
    get(target, key) {
      if (key !== 'collection') return bind(target, key);
      return (name: string) => {
        const collection = target.collection(name);
        if (name !== LEASES_COLLECTION) return collection;
        return new Proxy(collection, {
          get(inner, innerKey) {
            const value = bind(inner, innerKey);
            if (innerKey !== 'updateOne') return value;
            return async (...args: unknown[]) => {
              if (!raced) {
                raced = true;
                await before();
              }
              return (value as (...given: unknown[]) => Promise<unknown>)(...args);
            };
          },
        });
      };
    },
  });
}

const orders: CollectionSpec = {
  name: 'orders',
  retention: 'book',
  schema: {
    bsonType: 'object',
    required: ['total', 'status', 'version'],
    properties: {
      total: MONEY_BSON_SCHEMA,
      status: { enum: ['placed', 'packed'] },
      version: { bsonType: 'int', minimum: 1 },
    },
  },
  indexes: [
    { name: 'customerId_placedAt', key: { customerId: 1, placedAt: -1 } },
    {
      name: 'number_unique',
      key: { number: 1 },
      unique: true,
      partialFilterExpression: { number: { $exists: true } },
    },
  ],
  expiry: { job: 'commerce.orders.archive' },
  accountDelete: { run: () => Promise.resolve() },
};
const platform = [idempotencyCollection, leasesCollection, migrationsCollection];

describe.skipIf(!runs)('the release step on the real MongoDB (docs/ARCHITECTURE.md §10.4)', () => {
  let client: MongoClient;
  let db: Db;
  const clock = createFakeClock(START);
  const plan = (specs: CollectionSpec[]) => defineCollections('commerce', [...specs, ...platform]);
  const indexesOf = async (name: string) =>
    (await db.collection(name).listIndexes().toArray())
      .map((index: Document) => String(index['name']))
      .sort();

  setUpOnce(async () => {
    ({ client } = await connectTest('release'));
    db = testDatabase(client, 'release');
  });

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  it('AC-PLATFORM-11: the first run makes every collection with its validator and indexes; the same plan again does nothing', async () => {
    expect(await releasedFingerprint(db)).toBeUndefined();

    const first = await releaseSchema(db, plan([orders]), { clock, owner: 'a' });

    expect(await releasedFingerprint(db)).toBe(first.fingerprint);

    expect(first.kind).toBe('ran');
    // The collections go in the order of their names, whatever order the plan gave them in (the
    // leases collection is there already: the step's lease made it).
    expect(first.changes.filter((change) => change.startsWith('created '))).toEqual([
      'created idempotency_keys',
      `created ${MIGRATIONS_COLLECTION}`,
      'created orders',
    ]);
    expect(first.changes).toEqual(
      expect.arrayContaining([
        'created orders',
        'index orders.customerId_placedAt created',
        'index orders.number_unique created',
        'created idempotency_keys',
        'index idempotency_keys.expiresAt_ttl created',
      ]),
    );
    expect(await indexesOf('orders')).toEqual(['_id_', 'customerId_placedAt', 'number_unique']);
    const indexes = (await db.collection('idempotency_keys').listIndexes().toArray()) as Document[];
    const ttl = indexes.find((index) => index['name'] === 'expiresAt_ttl');
    expect(ttl).toMatchObject({ key: { expiresAt: 1 }, expireAfterSeconds: 0 });

    expect(await releaseSchema(db, plan([orders]), { clock, owner: 'b' })).toEqual({
      kind: 'unchanged',
      fingerprint: first.fingerprint,
      changes: [],
    });
  });

  it('SR-047: the validator turns away an amount that is not a long, and a status that is not on the list', async () => {
    const ok = { total: moneyToBson(paise(129_900)), status: 'placed', version: 1 };

    await expect(db.collection('orders').insertOne({ ...ok })).resolves.toBeDefined();
    await expect(
      db.collection('orders').insertOne({ ...ok, total: 129_900 }),
    ).rejects.toMatchObject({
      code: 121,
    });
    await expect(
      db.collection('orders').insertOne({ ...ok, status: 'lost' }),
    ).rejects.toMatchObject({
      code: 121,
    });
    await expect(
      db.collection('orders').insertOne({ ...ok, total: moneyToBson(paise(-1)) }),
    ).rejects.toMatchObject({ code: 121 });
  });

  it('AC-PLATFORM-11: a new schema is set with collMod, a new index is made and an index the plan no longer has is dropped', async () => {
    const next: CollectionSpec = {
      ...orders,
      schema: { bsonType: 'object', required: ['version'] },
      indexes: [
        orders.indexes[0] as never,
        { name: 'status_placedAt', key: { status: 1, placedAt: -1 } },
      ],
    };

    const result = await releaseSchema(db, plan([next]), { clock, owner: 'a' });

    expect(result.changes).toEqual([
      'validator of orders',
      'index orders.status_placedAt created',
      'index orders.number_unique dropped',
    ]);
    expect(await indexesOf('orders')).toEqual(['_id_', 'customerId_placedAt', 'status_placedAt']);
    // The old validator is gone: an amount as a plain number is taken now.
    await expect(
      db.collection('orders').insertOne({ version: 1, total: 5 }),
    ).resolves.toBeDefined();
  });

  it('AC-PLATFORM-11: an index whose name is there with another shape stops the release (a new shape is a new name)', async () => {
    const changed: CollectionSpec = {
      ...orders,
      schema: { bsonType: 'object', required: ['version'] },
      indexes: [{ name: 'customerId_placedAt', key: { customerId: 1, placedAt: 1 } }],
    };

    await expect(releaseSchema(db, plan([changed]), { clock, owner: 'a' })).rejects.toThrow(
      'The index orders.customerId_placedAt has another shape in the database. A new shape is a new name, and the old one goes in the next release (docs/ARCHITECTURE.md §10.4 rule 2).',
    );
    // The lease was given up, so the next release does not wait for it.
    expect(await db.collection('leases').findOne({ _id: 'release' as never })).toBeNull();
  });

  it('AC-PLATFORM-6: two instances at one boot: one makes the schema and the other waits for it', async () => {
    const fresh = client.db(`${db.databaseName}_two`);
    // 50 waits of 20 ms, as many as the mock of the waits lets a test have: a change that skips the
    // body of the wait loop goes round it 50 times, not the 3,000 of the 60 seconds by default.
    const options = { clock, waitMs: 1_000, pollMs: 20 };
    try {
      const both = await Promise.all([
        releaseSchema(fresh, plan([orders]), { ...options, owner: 'a' }),
        releaseSchema(fresh, plan([orders]), { ...options, owner: 'b' }),
      ]);
      expect(both.map((result) => result.kind).sort()).toEqual(['ran', 'waited']);
      expect(await fresh.collection('orders').listIndexes().toArray()).toHaveLength(3);
    } finally {
      await fresh.dropDatabase();
    }
  });

  it("D-400: the released fingerprint is the schema's record, not a data migration's written before it", async () => {
    const fresh = client.db(`${db.databaseName}_marks`);
    try {
      await fresh
        .collection(MIGRATIONS_COLLECTION)
        .insertOne({ _id: 'data:backfill' as never, at: clock.now(), done: true });
      expect(await releasedFingerprint(fresh)).toBeUndefined();

      const { fingerprint } = await releaseSchema(fresh, plan([orders]), { clock, owner: 'a' });
      expect(await releasedFingerprint(fresh)).toBe(fingerprint);
    } finally {
      await fresh.dropDatabase();
    }
  });

  it('AC-PLATFORM-6: an instance that died with the lease stops the next boot only until its lease is out', async () => {
    const fresh = client.db(`${db.databaseName}_dead`);
    try {
      expect(
        await acquireLease(fresh, {
          name: 'release',
          owner: 'dead',
          now: clock.now(),
          ttlMs: 60_000,
        }),
      ).toBe(true);
      await expect(
        releaseSchema(fresh, plan([orders]), { clock, owner: 'a', waitMs: 60, pollMs: 20 }),
      ).rejects.toThrow(
        'Another instance has held the release lease of commerce for 60 ms; this boot stops, and the next one tries again.',
      );
      // 60 ms of waits of 20: a look at the start and after each wait, then it stops.
      expect(waits.pauses).toEqual([20, 20, 20]);

      clock.advance(60_000);
      expect((await releaseSchema(fresh, plan([orders]), { clock, owner: 'a' })).kind).toBe('ran');
    } finally {
      await fresh.dropDatabase();
    }
  });

  it('AC-PLATFORM-6: an instance that takes the lease after a wait makes the schema at once and waits no more', async () => {
    const fresh = client.db(`${db.databaseName}_late`);
    try {
      expect(
        await acquireLease(fresh, {
          name: 'release',
          owner: 'dead',
          now: clock.now(),
          ttlMs: 60_000,
        }),
      ).toBe(true);
      // The dead instance's lease runs out during the first wait.
      waits.during = () => {
        clock.advance(60_000);
        return Promise.resolve();
      };

      expect(
        (await releaseSchema(fresh, plan([orders]), { clock, owner: 'a', waitMs: 60, pollMs: 20 }))
          .kind,
      ).toBe('ran');
      expect(waits.pauses).toEqual([20]);
      expect(await fresh.collection('orders').listIndexes().toArray()).toHaveLength(3);
    } finally {
      await fresh.dropDatabase();
    }
  });

  it('AC-PLATFORM-6: an instance that sees the schema made while it waits is done, though the lease is still held', async () => {
    const fresh = client.db(`${db.databaseName}_seen`);
    const commerce = plan([orders]);
    try {
      expect(
        await acquireLease(fresh, {
          name: 'release',
          owner: 'slow',
          now: clock.now(),
          ttlMs: 60_000,
        }),
      ).toBe(true);
      waits.during = () =>
        fresh
          .collection(MIGRATIONS_COLLECTION)
          .updateOne(
            { _id: 'schema' as never },
            { $set: { fingerprint: commerce.fingerprint, at: START } },
            { upsert: true },
          );

      expect(
        await releaseSchema(fresh, commerce, { clock, owner: 'a', waitMs: 60, pollMs: 20 }),
      ).toEqual({ kind: 'waited', fingerprint: commerce.fingerprint, changes: [] });
      expect(waits.pauses).toEqual([20]);
    } finally {
      await fresh.dropDatabase();
    }
  });

  it('AC-PLATFORM-6: an instance that takes the lease just after another made the schema does not make it again', async () => {
    const fresh = client.db(`${db.databaseName}_after`);
    const commerce = plan([orders]);
    try {
      const raced = withLeaseRace(fresh, () =>
        fresh
          .collection(MIGRATIONS_COLLECTION)
          .updateOne(
            { _id: 'schema' as never },
            { $set: { fingerprint: commerce.fingerprint, at: START } },
            { upsert: true },
          ),
      );

      expect(await releaseSchema(raced, commerce, { clock, owner: 'a' })).toEqual({
        kind: 'waited',
        fingerprint: commerce.fingerprint,
        changes: [],
      });
      expect(await fresh.listCollections({ name: 'orders' }).toArray()).toHaveLength(0);
    } finally {
      await fresh.dropDatabase();
    }
  });

  it('AC-PLATFORM-11: each index is made with its options, and a collection there with no options is left as it is', async () => {
    const fresh = client.db(`${db.databaseName}_options`);
    const carts: CollectionSpec = {
      name: 'carts',
      retention: 'tech',
      indexes: [
        { name: 'token_unique', key: { token: 1 }, unique: true },
        { name: 'coupon_sparse', key: { coupon: 1 }, sparse: true },
        { name: 'open_customer', key: { customerId: 1 }, partialFilterExpression: { open: true } },
        { name: 'expiresAt_ttl', key: { expiresAt: 1 }, expireAfterSeconds: 3_600 },
      ],
      expiry: { ttlIndex: 'expiresAt_ttl' },
      accountDelete: { none: 'A test collection.' },
    };
    try {
      await fresh.createCollection('carts');
      const { changes } = await releaseSchema(fresh, plan([carts]), { clock, owner: 'a' });

      expect(changes.filter((change) => change.includes(' carts'))).toEqual([
        'index carts.token_unique created',
        'index carts.coupon_sparse created',
        'index carts.open_customer created',
        'index carts.expiresAt_ttl created',
      ]);
      const indexes = (await fresh.collection('carts').listIndexes().toArray()) as Document[];
      const byName = new Map(indexes.map((index) => [index['name'], index]));
      expect(byName.get('token_unique')).toMatchObject({ unique: true });
      expect(byName.get('token_unique')).not.toHaveProperty('sparse');
      expect(byName.get('coupon_sparse')).toMatchObject({ sparse: true });
      expect(byName.get('coupon_sparse')).not.toHaveProperty('unique');
      expect(byName.get('open_customer')).toMatchObject({
        partialFilterExpression: { open: true },
      });
      expect(byName.get('expiresAt_ttl')).toMatchObject({ expireAfterSeconds: 3_600 });
    } finally {
      await fresh.dropDatabase();
    }
  });

  it('AC-PLATFORM-11: on a client that sends undefined as null, a collection with no schema and an index with no TTL are made as on the app client', async () => {
    // Every service client leaves undefined out (createMongoClient); the release step must not
    // hang on it, so an option it does not have is never sent, not even as undefined.
    const raw = new MongoClient(MONGO_URI);
    const fresh = raw.db(`${db.databaseName}_raw`);
    const carts: CollectionSpec = {
      name: 'carts',
      retention: 'tech',
      indexes: [{ name: 'token', key: { token: 1 } }],
      expiry: { never: 'A test collection.' },
      accountDelete: { none: 'A test collection.' },
    };
    try {
      await raw.connect();
      const first = await releaseSchema(fresh, plan([carts]), { clock, owner: 'a' });
      expect(first.changes).toEqual(
        expect.arrayContaining(['created carts', 'index carts.token created']),
      );
      const [info] = await fresh.listCollections({ name: 'carts' }).toArray();
      // An empty validator is no validator.
      expect((info as Document)['options']).toEqual({
        validationLevel: 'strict',
        validationAction: 'error',
      });
      const indexes = (await fresh.collection('carts').listIndexes().toArray()) as Document[];
      expect(indexes.find((index) => index['name'] === 'token')).not.toHaveProperty(
        'expireAfterSeconds',
      );

      expect((await releaseSchema(fresh, plan([carts]), { clock, owner: 'b' })).kind).toBe(
        'unchanged',
      );
    } finally {
      await fresh.dropDatabase();
      await raw.close();
    }
  });

  it('AC-PLATFORM-6: the release step gives up its own lease and leaves every other one', async () => {
    const fresh = client.db(`${db.databaseName}_own_lease`);
    try {
      // Another process's lease, taken before the release.
      await acquireLease(fresh, { name: 'dispatcher', owner: 'other', now: START, ttlMs: 60_000 });

      await releaseSchema(fresh, plan([orders]), { clock, owner: 'a' });

      const leases = await fresh.collection(LEASES_COLLECTION).find().toArray();
      expect(leases.map((lease) => lease['_id'] as unknown)).toEqual(['dispatcher']);
    } finally {
      await fresh.dropDatabase();
    }
  });

  it('AC-PLATFORM-6: the leases collection takes a lease only of its shape, and a lease of 1 ms', async () => {
    const leases = db.collection(LEASES_COLLECTION);
    const good = (name: string) => ({ _id: name as never, owner: 'a', until: START });
    await leases.insertOne(good('shape-ok'));
    const wrong: Record<string, unknown> = { _id: 7, owner: 7, until: '2026-11-26' };
    for (const [field, value] of Object.entries(wrong)) {
      await expect(
        leases.insertOne({ ...good(`shape-${field}`), [field]: value }),
        field,
      ).rejects.toMatchObject({ code: 121 });
    }
    await expect(
      leases.insertOne({ _id: 'shape-none' as never, owner: 'a' }),
    ).rejects.toMatchObject({ code: 121 });

    expect(await acquireLease(db, { name: 'short', owner: 'a', now: START, ttlMs: 1 })).toBe(true);
  });

  it('AC-PLATFORM-11: the migrations collection takes a record only of its shape', async () => {
    const migrations = db.collection(MIGRATIONS_COLLECTION);
    await migrations.insertOne({ _id: 'data:shape-ok' as never, at: START });
    for (const [field, value] of [
      ['_id', 7],
      ['at', '2026-11-26'],
    ] as const) {
      await expect(
        migrations.insertOne({ _id: 'data:shape-x' as never, at: START, [field]: value }),
        field,
      ).rejects.toMatchObject({ code: 121 });
    }
    await expect(migrations.insertOne({ _id: 'data:shape-none' as never })).rejects.toMatchObject({
      code: 121,
    });
  });

  it('AC-PLATFORM-11: the guard of the registry finds a collection that is not in it', async () => {
    await db.createCollection('stray_copies');
    const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map(
      (info) => info.name,
    );

    expect(retentionProblems(plan([orders]), names)).toEqual([
      'The collection stray_copies of commerce is not in the retention registry: give it a retention class, its expiry and its account delete handler.',
    ]);
  });

  it('AC-PLATFORM-11: a view in the place of a collection stops the release', async () => {
    const fresh = client.db(`${db.databaseName}_view`);
    try {
      await fresh.createCollection('source');
      await fresh.createCollection('orders', { viewOn: 'source', pipeline: [] });
      await expect(releaseSchema(fresh, plan([orders]), { clock, owner: 'a' })).rejects.toThrow(
        'orders is in the database, and it is a view, not a collection.',
      );
    } finally {
      await fresh.dropDatabase();
    }
  });
});

describe.skipIf(!runs)('the leases (docs/ARCHITECTURE.md §10.2)', () => {
  let client: MongoClient;
  let db: Db;

  setUpOnce(async () => {
    ({ client } = await connectTest('lease'));
    db = testDatabase(client, 'lease');
  });

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  it('AC-PLATFORM-6: one owner at a time; the owner renews it; another takes it when its time is out', async () => {
    const at = (ms: number) => new Date(START.getTime() + ms);
    const lease = (owner: string, ms: number) => ({
      name: 'ticker',
      owner,
      now: at(ms),
      ttlMs: 10_000,
    });

    expect(await acquireLease(db, lease('a', 0))).toBe(true);
    expect(await acquireLease(db, lease('b', 1))).toBe(false);
    expect(await acquireLease(db, lease('a', 5_000))).toBe(true);
    expect(await acquireLease(db, lease('b', 14_999))).toBe(false);
    expect(await acquireLease(db, lease('b', 15_000))).toBe(true);
    // The old owner's release does not take it from the new one.
    await releaseLease(db, { name: 'ticker', owner: 'a' });
    expect(await acquireLease(db, lease('a', 15_001))).toBe(false);
    await releaseLease(db, { name: 'ticker', owner: 'b' });
    expect(await acquireLease(db, lease('a', 15_002))).toBe(true);
    await expect(acquireLease(db, { ...lease('a', 0), ttlMs: 0 })).rejects.toThrow(
      'ttlMs must be a whole number of milliseconds, 1 or more.',
    );
  });

  it('AC-PLATFORM-6: a lease whose end is no date (a time too long, or a now that is none) is refused, and none is written', async () => {
    // MongoDB would keep that end as 1970: a lease that holds nothing.
    for (const asked of [
      { now: START, ttlMs: 10 ** 16 },
      { now: new Date(Number.NaN), ttlMs: 1_000 },
    ]) {
      await expect(acquireLease(db, { name: 'far', owner: 'a', ...asked })).rejects.toThrow(
        new RangeError('now and ttlMs must give a date for the end of the lease.'),
      );
    }
    expect(await db.collection(LEASES_COLLECTION).findOne({ _id: 'far' as never })).toBeNull();
    // The longest that still gives a date is taken.
    const until = new Date(8.64e15);
    const longest = {
      name: 'far',
      owner: 'a',
      now: START,
      ttlMs: until.getTime() - START.getTime(),
    };
    expect(await acquireLease(db, longest)).toBe(true);
    expect(await db.collection(LEASES_COLLECTION).findOne({ _id: 'far' as never })).toMatchObject({
      owner: 'a',
      until,
    });
    expect(await acquireLease(db, { ...longest, owner: 'b' })).toBe(false);
    await releaseLease(db, longest);
  });

  it('AC-PLATFORM-6: a database error is thrown, not taken as a lease that another holds', async () => {
    const strict = client.db(`${db.databaseName}_strict`);
    try {
      await strict.createCollection('leases', {
        validator: { $jsonSchema: { bsonType: 'object', required: ['nothing'] } },
      });
      await expect(
        acquireLease(strict, { name: 'ticker', owner: 'a', now: START, ttlMs: 1_000 }),
      ).rejects.toMatchObject({ code: 121 });
    } finally {
      await strict.dropDatabase();
    }
  });

  it('AC-PLATFORM-6: of 20 owners at one moment exactly one holds it', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        acquireLease(db, {
          name: 'dispatcher',
          owner: `o${String(index)}`,
          now: START,
          ttlMs: 10_000,
        }),
      ),
    );

    expect(results.filter(Boolean)).toHaveLength(1);
  });
});

describe.skipIf(!runs)('the data migrations (docs/ARCHITECTURE.md §10.4 rules 3 and 4)', () => {
  let client: MongoClient;
  let db: Db;
  const clock = createFakeClock(START);
  const rows = () => db.collection<{ _id: number; istDay?: string }>('rows');

  // A migration whose batch, once it has said it is done (null or nothing), fails if it is asked
  // again: a change that does not stop at the end fails at once.
  const once = (migration: DataMigration): DataMigration => {
    let ended = false;
    return {
      id: migration.id,
      async batch(input) {
        if (ended) throw new Error(`The migration ${migration.id} was asked again after its end.`);
        const last = await migration.batch(input);
        ended = last === null || last === undefined;
        return last;
      },
    };
  };

  // Sets `istDay` on each row, a batch at a time, in `_id` order.
  const addDay = (id: string, seen: number[]): DataMigration =>
    once({
      id,
      async batch({ db: database, after, size }) {
        const batch = await database
          .collection<{ _id: number }>('rows')
          .find(after === null ? {} : { _id: { $gt: after as number } }, {
            sort: { _id: 1 },
            limit: size,
          })
          .toArray();
        if (batch.length === 0) return null;
        await database
          .collection<{ _id: number }>('rows')
          .updateMany(
            { _id: { $in: batch.map((row) => row._id) } },
            { $set: { istDay: '2026-11-26' } },
          );
        seen.push(batch.length);
        return batch.at(-1)?._id;
      },
    });

  setUpOnce(async () => {
    ({ client } = await connectTest('data'));
    db = testDatabase(client, 'data');
    await rows().insertMany(Array.from({ length: 120 }, (_, index) => ({ _id: index })));
  });

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  it('AC-PLATFORM-11: a migration goes a batch at a time, keeps how far it came, and is done once', async () => {
    const seen: number[] = [];
    const options = { clock, owner: 'a', batchSize: 50, opsPerSecond: 1_000_000 };
    // A lease of something else, there first: giving up the data lease leaves it.
    const other = { name: 'other-work', owner: 'z', now: clock.now(), ttlMs: 60 * 60_000 };
    expect(await acquireLease(db, other)).toBe(true);

    expect(await runDataMigrations(db, [addDay('2026-11-rows-ist-day', seen)], options)).toEqual({
      kind: 'done',
      ran: ['2026-11-rows-ist-day'],
    });
    expect(seen).toEqual([50, 50, 20]);
    expect(await rows().countDocuments({ istDay: '2026-11-26' })).toBe(120);
    expect(
      await db.collection('migrations').findOne({ _id: 'data:2026-11-rows-ist-day' as never }),
    ).toMatchObject({
      done: true,
      after: 119,
    });

    // Done: the next release does not run it again.
    expect(await runDataMigrations(db, [addDay('2026-11-rows-ist-day', seen)], options)).toEqual({
      kind: 'done',
      ran: [],
    });
    expect(seen).toEqual([50, 50, 20]);
    // It gave its lease up: the next instance need not wait for its time.
    const next = { name: 'release-data', owner: 'next', now: clock.now(), ttlMs: 60_000 };
    expect(await acquireLease(db, next)).toBe(true);
    await releaseLease(db, next);
    expect(await acquireLease(db, { ...other, owner: 'y' })).toBe(false);
    await releaseLease(db, other);
  });

  it('AC-PLATFORM-11: between two batches it waits as long as a batch takes at its speed', async () => {
    const lasts = [3, 7, null];
    const paced = once({ id: 'paced', batch: () => Promise.resolve(lasts.shift()) });

    expect(
      await runDataMigrations(db, [paced], {
        clock,
        owner: 'a',
        batchSize: 2,
        opsPerSecond: 1_000,
      }),
    ).toEqual({ kind: 'done', ran: ['paced'] });
    // Two documents at 1,000 a second: 2 ms after each batch that did some.
    expect(waits.pauses).toEqual([2, 2]);
  });

  it('AC-PLATFORM-11: a batch that gives back the _id it began after stops the run with an error, and gives the lease up', async () => {
    const lasts = [4, 4];
    const stuck = once({ id: 'stuck', batch: () => Promise.resolve(lasts.shift()) });

    await expect(
      runDataMigrations(db, [stuck], { clock, owner: 'a', batchSize: 2, opsPerSecond: 1_000 }),
    ).rejects.toThrow(
      new Error('The data migration stuck gave back the _id it began after: it does not move on.'),
    );
    // It kept how far its first batch came, and no more.
    expect(lasts).toEqual([]);
    expect(
      await db.collection(MIGRATIONS_COLLECTION).findOne({ _id: 'data:stuck' as never }),
    ).toMatchObject({ after: 4 });
    expect(
      await db.collection(MIGRATIONS_COLLECTION).findOne({ _id: 'data:stuck' as never }),
    ).not.toHaveProperty('done');
    const next = { name: 'release-data', owner: 'next', now: clock.now(), ttlMs: 60_000 };
    expect(await acquireLease(db, next)).toBe(true);
    await releaseLease(db, next);
  });

  it('AC-PLATFORM-11: a stop that came before the first batch runs none', async () => {
    const seen: number[] = [];
    const stop = new AbortController();
    stop.abort();

    expect(
      await runDataMigrations(db, [addDay('2026-11-rows-never', seen)], {
        clock,
        owner: 'a',
        signal: stop.signal,
      }),
    ).toEqual({ kind: 'stopped', at: '2026-11-rows-never', ran: [] });
    expect(seen).toEqual([]);
  });

  it('docs/ARCHITECTURE.md §10.2 rule 3: every read and write of the release step on its records has its time', async () => {
    const { client: watched, started } = await connectWatched('data-time');
    try {
      const watchedDb = watched.db(db.databaseName);
      const done = once({ id: 'timed', batch: () => Promise.resolve(null) });
      await runDataMigrations(watchedDb, [done], { clock, owner: 'a' });
      await releaseSchema(watchedDb, defineCollections('commerce', platform), {
        clock,
        owner: 'a',
      });

      const queries = queriesOf(started);
      expect(queries.map((event) => event.commandName)).toEqual(
        expect.arrayContaining(['find', 'update', 'delete']),
      );
      for (const query of queries) {
        expect(query.command['maxTimeMS'], JSON.stringify(query.command)).toBe(2_000);
      }
    } finally {
      await watched.close();
    }
  });

  it('AC-PLATFORM-11: a stop (SIGTERM) leaves it where it was, and the next start goes on from there', async () => {
    const seen: number[] = [];
    const stop = new AbortController();
    const first = addDay('2026-11-rows-again', seen);
    const stopping: DataMigration = {
      id: first.id,
      async batch(input) {
        const last = await first.batch(input);
        stop.abort();
        return last;
      },
    };

    expect(
      await runDataMigrations(db, [stopping], {
        clock,
        owner: 'a',
        batchSize: 50,
        opsPerSecond: 1,
        signal: stop.signal,
      }),
    ).toEqual({ kind: 'stopped', at: '2026-11-rows-again', ran: [] });
    expect(seen).toEqual([50]);
    // The wait of 50 s after the batch is given the stop, so the stop ends it at once.
    expect(waits.pauses).toEqual([50_000]);
    expect(waits.signals).toEqual([stop.signal]);

    expect(
      await runDataMigrations(db, [first], {
        clock,
        owner: 'b',
        batchSize: 50,
        opsPerSecond: 1_000_000,
      }),
    ).toEqual({ kind: 'done', ran: ['2026-11-rows-again'] });
    expect(seen).toEqual([50, 50, 20]);
  });

  it('AC-PLATFORM-6: only one instance runs them, and one that lost its lease stops', async () => {
    const seen: number[] = [];
    expect(
      await acquireLease(db, {
        name: 'release-data',
        owner: 'other',
        now: clock.now(),
        ttlMs: 60_000,
      }),
    ).toBe(true);

    expect(
      await runDataMigrations(db, [addDay('2026-11-rows-third', seen)], { clock, owner: 'a' }),
    ).toEqual({ kind: 'elsewhere' });
    await releaseLease(db, { name: 'release-data', owner: 'other' });

    // The lease goes to another between two batches: this one stops.
    const losing: DataMigration = {
      id: '2026-11-rows-third',
      async batch(input) {
        const last = await addDay('x', seen).batch(input);
        clock.advance(120_000);
        await acquireLease(db, {
          name: 'release-data',
          owner: 'thief',
          now: clock.now(),
          ttlMs: 60_000,
        });
        return last;
      },
    };
    expect(
      await runDataMigrations(db, [losing], {
        clock,
        owner: 'a',
        batchSize: 50,
        opsPerSecond: 1_000_000,
      }),
    ).toEqual({ kind: 'stopped', at: '2026-11-rows-third', ran: [] });
    await releaseLease(db, { name: 'release-data', owner: 'thief' });
  });

  it('CR-12: a migration id that is wrong or given twice, a batch size or a speed that is wrong, is refused', async () => {
    const one = addDay('ok-id', []);
    const call = (migrations: DataMigration[], extra: Document = {}) =>
      runDataMigrations(db, migrations, { clock, owner: 'a', ...extra });

    await expect(call([{ ...one, id: 'Bad Id' }])).rejects.toThrow(
      'The data migration Bad Id needs an id of small letters, digits and -.',
    );
    // The whole id is checked, not only its start, and it has at most 100 characters.
    await expect(call([{ ...one, id: 'ok id' }])).rejects.toThrow(
      'The data migration ok id needs an id of small letters, digits and -.',
    );
    await expect(call([{ ...one, id: 'a'.repeat(101) }])).rejects.toThrow(
      `The data migration ${'a'.repeat(101)} needs an id of small letters, digits and -.`,
    );
    await expect(call([one, one])).rejects.toThrow('The data migration ok-id is given twice.');
    await expect(call([one], { batchSize: 0 })).rejects.toThrow(
      'batchSize must be a whole number of 1 or more.',
    );
    await expect(call([one], { opsPerSecond: 0 })).rejects.toThrow(
      'opsPerSecond must be more than 0.',
    );
    // A batch of one is a size, and a batch that gives back nothing is the end, as null is.
    const none = (id: string, last: null | undefined): DataMigration =>
      once({ id, batch: () => Promise.resolve(last) });
    expect(await call([none('size-one', null)], { batchSize: 1 })).toEqual({
      kind: 'done',
      ran: ['size-one'],
    });
    expect(await call([none('no-return', undefined)])).toEqual({
      kind: 'done',
      ran: ['no-return'],
    });
  });
});
