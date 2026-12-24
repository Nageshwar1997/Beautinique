import {
  defineCollections,
  leasesCollection,
  QUERY_MAX_TIME_MS,
  releaseSchema,
} from '@beautinique/backend-mongo';
import type { Actor } from '@beautinique/backend-server-kit';
import {
  defineAuditActions,
  definePermission,
  defineSetting,
  type AuditActions,
  type Setting,
} from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { int, type ZodInt } from 'zod';

import { eventsCollections } from '../src/collections.ts';
import {
  SETTINGS_COLLECTION,
  settingsCollection,
  type SettingRecord,
} from '../src/kill-switches.ts';
import { createOutbox, OUTBOX_COLLECTION, type Outbox, type OutboxRecord } from '../src/outbox.ts';
import { createSettings, type Settings, type SettingsOptions } from '../src/settings.ts';
import { clockAt, recordingLogger } from './utils/fixtures.ts';
import { setUpOnce } from './utils/hooks.ts';
import {
  connectTest,
  connectWatched,
  endOpenTransactions,
  integrationRuns,
  MONGO_PORT,
  testDatabase,
} from './utils/mongo.ts';
import { createWaits } from './utils/wait.ts';

// Every wait of this file: at most WAIT_MS, and none once one has run out.
const { within } = createWaits();

const runs = await integrationRuns('settings.int.test.ts', [MONGO_PORT]);

const AT = new Date('2026-12-18T04:30:00.000Z');

const actor: Actor = {
  accountId: 'a'.repeat(24),
  personId: 'b'.repeat(24),
  app: 'master',
  sessionId: 'c'.repeat(24),
  deviceId: 'd'.repeat(24),
  authenticator: true,
  // Fresh for the whole file: its clock moves a few minutes at most.
  stepUpUntil: AT.getTime() + 60 * 60_000,
  grants: [{ role: 'master', permission: 'commerce.settings.change', scope: { type: 'global' } }],
};
const change = {
  actor,
  requestId: 'r-setting',
  ip: '203.0.113.9',
  browser: 'Firefox',
  reason: 'Carts are kept longer for the sale.',
};

describe.skipIf(!runs)("a service's settings on the real MongoDB (SR-043, D-522)", () => {
  let client: MongoClient;
  let db: Db;
  const clock = clockAt(AT);
  let cartDays: Setting<ZodInt>;
  let cartLines: Setting<ZodInt>;
  let audit: AuditActions<'commerce'>;
  let outbox: Outbox;
  let settings: Settings;

  // First, so a set-up that failed fails each test with its own error.
  setUpOnce(async () => {
    ({ client } = await connectTest('settings'));
    db = testDatabase(client, 'settings');
    await releaseSchema(
      db,
      defineCollections('commerce', [...eventsCollections, leasesCollection, settingsCollection]),
      { clock, owner: 'test' },
    );
  });

  const storeWith = (overrides: Partial<SettingsOptions<'commerce'>> = {}) =>
    createSettings({
      service: 'commerce',
      client,
      db,
      clock,
      outbox,
      audit,
      settings: [cartDays, cartLines],
      logger: recordingLogger(),
      ...overrides,
    });

  // Made for each test, not while the file is collected (docs/LESSONS.md §6).
  beforeEach(async () => {
    const changePermission = definePermission({
      name: 'commerce.settings.change',
      scope: 'global',
      authenticator: true,
      stepUp: true,
      subRoleAllowed: false,
    });
    cartDays = defineSetting({
      key: 'commerce.cartDays',
      title: 'Days a cart is kept',
      group: 'Carts',
      unit: 'days',
      schema: int('cartDays is a whole number.').min(1).max(90),
      defaultValue: 30,
      description: 'How long a cart no one touches stays.',
      change: changePermission,
    });
    cartLines = defineSetting({
      key: 'commerce.cartLines',
      title: 'Lines in one cart',
      group: 'Carts',
      unit: 'count',
      schema: int('cartLines is a whole number.').min(1).max(200),
      defaultValue: 50,
      description: 'The most products one cart holds.',
      change: changePermission,
    });
    audit = defineAuditActions('commerce', {
      'setting.changed': {
        description: 'A setting was changed, or sent back to its default.',
        shown: ['value', 'usesDefault'],
      },
    });
    outbox = createOutbox({
      service: 'commerce',
      subscriptions: { 'commerce.audit.recorded': ['audit'] },
      clock,
    });
    settings = storeWith();
    for (const name of [SETTINGS_COLLECTION, OUTBOX_COLLECTION]) {
      await db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    await endOpenTransactions(client);
    await db.dropDatabase();
    await client.close();
  });

  const events = async () =>
    (await db.collection<OutboxRecord>(OUTBOX_COLLECTION).find({}).sort({ _id: 1 }).toArray()).map(
      (record) => JSON.parse(record.payload) as Record<string, unknown>,
    );
  const records = () =>
    db.collection<SettingRecord>(SETTINGS_COLLECTION).find({}).sort({ _id: 1 }).toArray();

  const words = {
    group: 'Carts',
    title: 'Days a cart is kept',
    description: 'How long a cart no one touches stays.',
    unit: 'days',
    min: 1,
    max: 90,
  };

  it('every setting is its default and unchanged until it is first changed, in the order of its list', async () => {
    expect(await settings.states()).toEqual([
      {
        key: 'commerce.cartDays',
        ...words,
        value: 30,
        defaultValue: 30,
        source: 'default',
        changedAt: null,
        changedBy: null,
      },
      {
        key: 'commerce.cartLines',
        group: 'Carts',
        title: 'Lines in one cart',
        description: 'The most products one cart holds.',
        unit: 'count',
        min: 1,
        max: 200,
        value: 50,
        defaultValue: 50,
        source: 'default',
        changedAt: null,
        changedBy: null,
      },
    ]);
  });

  it('a change: the record, its audit event in the same transaction, and this process’s copy at once', async () => {
    const result = await settings.set('commerce.cartDays', 45, change);
    const state = {
      key: 'commerce.cartDays',
      ...words,
      value: 45,
      defaultValue: 30,
      source: 'set',
      changedAt: '2026-12-18T04:30:00.000Z',
      changedBy: actor.accountId,
    };
    expect(result).toEqual({ changed: true, state });
    expect(await records()).toEqual([
      { _id: 'commerce.cartDays', value: 45, changedAt: AT, changedBy: actor.accountId },
    ]);
    expect(settings.get(cartDays)).toBe(45);
    expect(settings.get(cartLines)).toBe(50);
    expect((await settings.states())[0]).toEqual(state);

    const [event] = await events();
    expect(event).toMatchObject({
      type: 'commerce.audit.recorded',
      producer: 'commerce',
      aggregate: { type: 'setting', id: 'commerce.cartDays', version: 0 },
      actor: { type: 'account', id: actor.accountId },
      correlationId: 'r-setting',
      data: {
        action: 'commerce.setting.changed',
        actor: {
          accountId: actor.accountId,
          personId: actor.personId,
          role: 'master',
          app: 'master',
          sessionId: actor.sessionId,
        },
        target: { type: 'setting', id: 'commerce.cartDays' },
        scope: { type: 'global' },
        changes: [
          { field: 'usesDefault', shown: true, before: true, after: false },
          { field: 'value', shown: true, before: 30, after: 45 },
        ],
        reason: 'Carts are kept longer for the sale.',
        result: 'succeeded',
        ip: '203.0.113.9',
        browser: 'Firefox',
        requestId: 'r-setting',
      },
    });
  });

  it('the same value again is no change and no event; "Use the default" keeps who and when', async () => {
    await settings.set('commerce.cartDays', 45, change);
    clock.advance(60_000);
    const again = await settings.set('commerce.cartDays', 45, change);
    expect(again).toMatchObject({
      changed: false,
      state: { value: 45, source: 'set', changedAt: '2026-12-18T04:30:00.000Z' },
    });
    expect(await events()).toHaveLength(1);

    const reset = await settings.set('commerce.cartDays', null, change);
    expect(reset).toMatchObject({
      changed: true,
      state: {
        value: 30,
        source: 'default',
        changedAt: '2026-12-18T04:31:00.000Z',
        changedBy: actor.accountId,
      },
    });
    expect(await records()).toEqual([
      {
        _id: 'commerce.cartDays',
        value: null,
        changedAt: new Date('2026-12-18T04:31:00.000Z'),
        changedBy: actor.accountId,
      },
    ]);
    expect(settings.get(cartDays)).toBe(30);
    const all = await events();
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({
      data: {
        changes: [
          { field: 'usesDefault', shown: true, before: false, after: true },
          { field: 'value', shown: true, before: 45, after: 30 },
        ],
      },
    });
    // Already the default: no change.
    expect((await settings.set('commerce.cartDays', null, change))?.changed).toBe(false);
    expect(await events()).toHaveLength(2);
  });

  it('the default’s own number is a change: the owner fixed it, and a new default leaves it so', async () => {
    const result = await settings.set('commerce.cartDays', 30, change);
    expect(result).toMatchObject({ changed: true, state: { value: 30, source: 'set' } });
    expect((await events())[0]).toMatchObject({
      data: {
        changes: [{ field: 'usesDefault', shown: true, before: true, after: false }],
      },
    });
  });

  it('a rule between two settings sees them as the change would leave them, and refuses it with a 422', async () => {
    const message = 'The days must be fewer than the lines.';
    const asked: string[] = [];
    const ruled = storeWith({
      check: (key, next) => {
        asked.push(key);
        return next(cartDays) < next(cartLines) ? undefined : message;
      },
    });
    const refused = {
      status: 422,
      code: 'UNPROCESSABLE',
      message,
      details: { issues: [{ path: 'value', message }] },
    };
    // Against the other's default, then against the other's kept value.
    await expect(ruled.set('commerce.cartDays', 50, change)).rejects.toMatchObject(refused);
    await ruled.set('commerce.cartDays', 20, change);
    await ruled.set('commerce.cartLines', 25, change);
    await expect(ruled.set('commerce.cartDays', 25, change)).rejects.toMatchObject(refused);
    // Back to the default is a change like any other: 30 days beside 25 lines.
    await expect(ruled.set('commerce.cartDays', null, change)).rejects.toMatchObject(refused);
    expect((await records()).map(({ _id, value }) => [_id, value])).toEqual([
      ['commerce.cartDays', 20],
      ['commerce.cartLines', 25],
    ]);
    expect(ruled.get(cartDays)).toBe(20);
    expect(await events()).toHaveLength(2);
    expect(new Set(asked)).toEqual(new Set(['commerce.cartDays', 'commerce.cartLines']));
  });

  it('another process’s change is in this one at its next read (D-522)', async () => {
    const other = storeWith();
    await other.start();
    try {
      await settings.set('commerce.cartLines', 120, change);
      expect(settings.get(cartLines)).toBe(120);
      expect(other.get(cartLines)).toBe(50);
      await other.refresh();
      expect(other.get(cartLines)).toBe(120);
    } finally {
      other.stop();
    }
  });

  it('a read that began before a change does not put the older value back', async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let reads = 0;
    let read!: () => void;
    const readDone = new Promise<void>((resolve) => {
      read = resolve;
    });
    // The read's records are taken before the change, and given after it.
    const slowDb = new Proxy(db, {
      get(target, name) {
        if (name !== 'collection') return Reflect.get(target, name) as unknown;
        return (collectionName: string) => {
          const collection = target.collection(collectionName);
          return new Proxy(collection, {
            get(inner, method) {
              if (method !== 'find') {
                const value = Reflect.get(inner, method) as unknown;
                return typeof value === 'function' ? (value.bind(inner) as unknown) : value;
              }
              return (...args: Parameters<typeof collection.find>) => ({
                toArray: async () => {
                  const found = await inner.find(...args).toArray();
                  reads += 1;
                  read();
                  // Only the refresh's read is held: one that the change makes goes on.
                  if (reads === 1) await held;
                  return found;
                },
              });
            },
          });
        };
      },
    });
    const store = storeWith({ db: slowDb });
    const refreshing = store.refresh();
    // A refresh that ends without its read fails here at once, not at the end of the wait.
    await within(Promise.race([readDone, refreshing]), 'The read of the settings');
    expect(reads).toBe(1);
    await store.set('commerce.cartDays', 45, change);
    release();
    await within(refreshing, 'The refresh of the settings');
    expect(store.get(cartDays)).toBe(45);
  });

  it('a kept value that no longer fits is its default, shown as such', async () => {
    const logger = recordingLogger();
    await db
      .collection<SettingRecord>(SETTINGS_COLLECTION)
      .insertOne({ _id: 'commerce.cartDays', value: 500, changedAt: AT, changedBy: null });
    const store = storeWith({ logger });
    await store.refresh();
    expect(store.get(cartDays)).toBe(30);
    expect((await store.states())[0]).toMatchObject({
      value: 30,
      source: 'fallback',
      changedAt: AT.toISOString(),
    });
    expect(logger.lines.map((line) => line.message)).toEqual([
      'A kept setting no longer fits; its default is used.',
    ]);
    // Setting it again puts it right.
    const fixed = await store.set('commerce.cartDays', 60, change);
    expect(fixed?.state).toMatchObject({ value: 60, source: 'set' });
    expect((await events())[0]).toMatchObject({
      data: {
        changes: [
          { field: 'usesDefault', shown: true, before: true, after: false },
          { field: 'value', shown: true, before: 30, after: 60 },
        ],
      },
    });
  });

  it('RT-24: reads with a time limit and only its keys; a change reads and writes in its transaction', async () => {
    const { client: watched, started } = await connectWatched('settings');
    try {
      const store = storeWith({ client: watched, db: watched.db(db.databaseName) });
      await store.refresh();
      await store.states();
      const reads = started.filter((event) => event.commandName === 'find');
      expect(reads.map((event): unknown => event.command['filter'])).toEqual([
        { _id: { $in: ['commerce.cartDays', 'commerce.cartLines'] } },
        { _id: { $in: ['commerce.cartDays', 'commerce.cartLines'] } },
      ]);
      for (const event of reads) expect(event.command['maxTimeMS']).toBe(QUERY_MAX_TIME_MS);

      started.length = 0;
      await store.set('commerce.cartDays', 45, change);
      const inTransaction = started.filter(
        (event) =>
          event.commandName === 'find' ||
          event.commandName === 'update' ||
          event.commandName === 'insert',
      );
      expect(inTransaction.map((event) => event.commandName)).toEqual(['find', 'update', 'insert']);
      for (const event of inTransaction) {
        expect(event.command['txnNumber'], event.commandName).toBeDefined();
      }
      expect(inTransaction[0]?.command['filter']).toEqual({ _id: 'commerce.cartDays' });
      expect(inTransaction[1]?.command['updates']).toMatchObject([
        { q: { _id: 'commerce.cartDays' }, upsert: true },
      ]);

      // A rule between two settings reads the others in the transaction too.
      started.length = 0;
      const ruled = storeWith({
        client: watched,
        db: watched.db(db.databaseName),
        check: () => undefined,
      });
      await ruled.set('commerce.cartLines', 60, change);
      const looks = started.filter((event) => event.commandName === 'find');
      expect(looks.map((event): unknown => event.command['filter'])).toEqual([
        { _id: 'commerce.cartLines' },
        { _id: { $in: ['commerce.cartDays', 'commerce.cartLines'] } },
      ]);
      // A read outside a transaction has no `autocommit`.
      expect(looks.map((event): unknown => event.command['autocommit'])).toEqual([false, false]);
    } finally {
      await watched.close();
    }
  });

  it('an audit event that cannot be written leaves the setting as it was', async () => {
    const broken: Outbox = {
      ...outbox,
      append: () => Promise.reject(new Error('The outbox is down.')),
    };
    const failing = storeWith({ outbox: broken });
    await expect(failing.set('commerce.cartDays', 45, change)).rejects.toThrow(
      'The outbox is down.',
    );
    expect(failing.get(cartDays)).toBe(30);
    expect(await db.collection(SETTINGS_COLLECTION).countDocuments()).toBe(0);
  });

  it('two that change it to the same at once: one change and one audit event', async () => {
    const results = await Promise.all([
      settings.set('commerce.cartDays', 45, change),
      settings.set('commerce.cartDays', 45, change),
    ]);
    expect(results.map((result) => result?.changed).sort()).toEqual([false, true]);
    expect(await events()).toHaveLength(1);
  });

  it('a refused change reaches no database', async () => {
    const { client: watched, started } = await connectWatched('settings');
    try {
      const store = storeWith({ client: watched, db: watched.db(db.databaseName) });
      await expect(
        store.set('commerce.cartDays', 45, { ...change, actor: { ...actor, grants: [] } }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(store.set('commerce.cartDays', 0, change)).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      });
      expect(started.map((event) => event.commandName)).toEqual([]);
    } finally {
      await watched.close();
    }
  });
});
