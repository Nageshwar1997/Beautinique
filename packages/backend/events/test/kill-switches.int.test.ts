import {
  defineCollections,
  leasesCollection,
  QUERY_MAX_TIME_MS,
  releaseSchema,
  withTransaction,
} from '@beautinique/backend-mongo';
import {
  defineAuditActions,
  defineKillSwitch,
  type AuditActions,
  type KillSwitch,
} from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { eventsCollections } from '../src/collections.ts';
import {
  createKillSwitches,
  SETTINGS_COLLECTION,
  settingsCollection,
  type KillSwitches,
  type SettingRecord,
} from '../src/kill-switches.ts';
import { createOutbox, OUTBOX_COLLECTION, type Outbox, type OutboxRecord } from '../src/outbox.ts';
import { clockAt } from './utils/fixtures.ts';
import { setUpOnce } from './utils/hooks.ts';
import {
  connectTest,
  connectWatched,
  endOpenTransactions,
  integrationRuns,
  MONGO_PORT,
  testDatabase,
} from './utils/mongo.ts';

const runs = await integrationRuns('kill-switches.int.test.ts', [MONGO_PORT]);

const actor = {
  accountId: 'a'.repeat(24),
  personId: 'b'.repeat(24),
  role: 'master',
  app: 'master' as const,
  sessionId: 'c'.repeat(24),
};
const change = { actor, requestId: 'r-switch', ip: '203.0.113.9', browser: 'Firefox' };

describe.skipIf(!runs)("a service's kill switches on the real MongoDB (SR-009, D-521)", () => {
  let client: MongoClient;
  let db: Db;
  const clock = clockAt(new Date('2026-12-18T04:30:00.000Z'));
  let checkout: KillSwitch;
  let refunds: KillSwitch;
  let audit: AuditActions<'commerce'>;
  let outbox: Outbox;
  let switches: KillSwitches;

  // First, so a set-up that failed fails each test with its own error.
  setUpOnce(async () => {
    ({ client } = await connectTest('kill-switches'));
    db = testDatabase(client, 'kill-switches');
    await releaseSchema(
      db,
      defineCollections('commerce', [...eventsCollections, leasesCollection, settingsCollection]),
      { clock, owner: 'test' },
    );
  });

  // Made for each test, not while the file is collected (docs/LESSONS.md §6).
  beforeEach(async () => {
    checkout = defineKillSwitch({
      key: 'commerce.checkout',
      title: 'Checkout',
      message: 'Checkout is paused right now. Your cart is saved.',
      description: 'No new order is placed.',
      code: 'COMMERCE_CHECKOUT_PAUSED',
    });
    refunds = defineKillSwitch({
      key: 'commerce.refunds',
      title: 'Refunds',
      message: 'Refunds are paused right now.',
      description: 'No refund starts.',
      code: 'COMMERCE_REFUNDS_PAUSED',
    });
    audit = defineAuditActions('commerce', {
      'killSwitch.changed': { description: 'A kill switch was turned on or off.', shown: ['on'] },
    });
    outbox = createOutbox({
      service: 'commerce',
      subscriptions: { 'commerce.audit.recorded': ['audit'] },
      clock,
    });
    switches = createKillSwitches({
      service: 'commerce',
      client,
      db,
      clock,
      outbox,
      audit,
      switches: [checkout, refunds],
    });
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

  it('every switch is off and unchanged until it is first changed, in the order of its list', async () => {
    expect(await switches.states()).toEqual([
      { key: 'commerce.checkout', on: false, changedAt: null, changedBy: null },
      { key: 'commerce.refunds', on: false, changedAt: null, changedBy: null },
    ]);
    expect(await switches.isOn(checkout)).toBe(false);
    await expect(switches.refuseIfOn(checkout)).resolves.toBeUndefined();
  });

  it('on: the setting, its audit event in the same transaction, and the flow answers its 503', async () => {
    const result = await switches.set('commerce.checkout', true, change);
    const state = {
      key: 'commerce.checkout',
      on: true,
      changedAt: '2026-12-18T04:30:00.000Z',
      changedBy: actor.accountId,
    };
    expect(result).toEqual({ changed: true, state });
    expect(await db.collection<SettingRecord>(SETTINGS_COLLECTION).find({}).toArray()).toEqual([
      {
        _id: 'commerce.checkout',
        value: true,
        changedAt: new Date('2026-12-18T04:30:00.000Z'),
        changedBy: actor.accountId,
      },
    ]);
    expect(await switches.isOn(checkout)).toBe(true);
    expect(await switches.isOn(refunds)).toBe(false);
    await expect(switches.refuseIfOn(checkout)).rejects.toMatchObject({
      status: 503,
      code: 'COMMERCE_CHECKOUT_PAUSED',
      message: 'Checkout is paused right now. Your cart is saved.',
    });
    expect((await switches.states())[0]).toEqual(state);

    const [event] = await events();
    expect(event).toMatchObject({
      type: 'commerce.audit.recorded',
      producer: 'commerce',
      aggregate: { type: 'killSwitch', id: 'commerce.checkout', version: 0 },
      actor: { type: 'account', id: actor.accountId },
      correlationId: 'r-switch',
      data: {
        action: 'commerce.killSwitch.changed',
        actor,
        target: { type: 'killSwitch', id: 'commerce.checkout' },
        scope: { type: 'global' },
        changes: [{ field: 'on', shown: true, before: false, after: true }],
        reason: null,
        result: 'succeeded',
        ip: '203.0.113.9',
        browser: 'Firefox',
        requestId: 'r-switch',
      },
    });
  });

  it('a switch already so is no change and no event; off again is a change and an event', async () => {
    await switches.set('commerce.checkout', true, change);
    clock.advance(60_000);
    const again = await switches.set('commerce.checkout', true, change);
    expect(again).toEqual({
      changed: false,
      state: {
        key: 'commerce.checkout',
        on: true,
        changedAt: '2026-12-18T04:30:00.000Z',
        changedBy: actor.accountId,
      },
    });
    expect(await events()).toHaveLength(1);
    const off = await switches.set('commerce.checkout', false, change);
    expect(off?.changed).toBe(true);
    expect(off?.state).toMatchObject({ on: false, changedAt: '2026-12-18T04:31:00.000Z' });
    expect(await switches.isOn(checkout)).toBe(false);
    const all = await events();
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({
      data: { changes: [{ field: 'on', shown: true, before: true, after: false }] },
    });
  });

  it('turning off a switch that was never on is a change too: who said off, and when', async () => {
    const result = await switches.set('commerce.refunds', false, change);
    expect(result?.changed).toBe(true);
    expect(await events()).toHaveLength(1);
    expect((await switches.states())[1]).toMatchObject({ on: false, changedBy: actor.accountId });
  });

  it('each switch is its own: one on does not make another on, nor stop its change', async () => {
    const first = clock.now();
    await switches.set('commerce.refunds', true, change);
    clock.advance(60_000);
    const result = await switches.set('commerce.checkout', true, change);
    expect(result?.changed).toBe(true);
    expect(
      await db.collection<SettingRecord>(SETTINGS_COLLECTION).find({}).sort({ _id: 1 }).toArray(),
    ).toEqual([
      {
        _id: 'commerce.checkout',
        value: true,
        changedAt: new Date(first.getTime() + 60_000),
        changedBy: actor.accountId,
      },
      {
        _id: 'commerce.refunds',
        value: true,
        changedAt: first,
        changedBy: actor.accountId,
      },
    ]);
    expect(await events()).toHaveLength(2);
  });

  it('RT-24: reads with a time limit and only what it needs; a change reads and writes in its transaction', async () => {
    const { client: watched, started } = await connectWatched('kill-switches');
    try {
      const store = createKillSwitches({
        service: 'commerce',
        client: watched,
        db: watched.db(db.databaseName),
        clock,
        outbox,
        audit,
        switches: [checkout, refunds],
      });
      await store.isOn(checkout);
      await store.states();
      const reads = started.filter((event) => event.commandName === 'find');
      expect(reads.map((event): unknown => event.command['filter'])).toEqual([
        { _id: 'commerce.checkout' },
        { _id: { $in: ['commerce.checkout', 'commerce.refunds'] } },
      ]);
      expect(reads[0]?.command['projection']).toEqual({ value: 1 });
      for (const event of reads) expect(event.command['maxTimeMS']).toBe(QUERY_MAX_TIME_MS);

      started.length = 0;
      await store.set('commerce.checkout', true, change);
      const inTransaction = started.filter(
        (event) => event.commandName === 'find' || event.commandName === 'update',
      );
      expect(inTransaction.map((event) => event.commandName)).toEqual(['find', 'update']);
      for (const event of inTransaction) {
        expect(event.command['txnNumber'], event.commandName).toBeDefined();
      }
      expect(inTransaction[0]?.command['filter']).toEqual({ _id: 'commerce.checkout' });
      expect(inTransaction[1]?.command['updates']).toMatchObject([
        { q: { _id: 'commerce.checkout' }, upsert: true },
      ]);
    } finally {
      await watched.close();
    }
  });

  it('a key that is not one of the service’s switches changes nothing', async () => {
    expect(await switches.set('commerce.coupons', true, change)).toBeUndefined();
    expect(await db.collection(SETTINGS_COLLECTION).countDocuments()).toBe(0);
    expect(await events()).toHaveLength(0);
  });

  it('an audit event that cannot be written leaves the switch as it was', async () => {
    const broken: Outbox = {
      ...outbox,
      append: () => Promise.reject(new Error('The outbox is down.')),
    };
    const failing = createKillSwitches({
      service: 'commerce',
      client,
      db,
      clock,
      outbox: broken,
      audit,
      switches: [checkout],
    });
    await expect(failing.set('commerce.checkout', true, change)).rejects.toThrow(
      'The outbox is down.',
    );
    expect(await switches.isOn(checkout)).toBe(false);
    expect(await db.collection(SETTINGS_COLLECTION).countDocuments()).toBe(0);
  });

  it('two that turn it on at once: one change and one audit event', async () => {
    const results = await Promise.all([
      switches.set('commerce.checkout', true, change),
      switches.set('commerce.checkout', true, change),
    ]);
    expect(results.map((result) => result?.changed).sort()).toEqual([false, true]);
    expect(await events()).toHaveLength(1);
  });

  it('the database takes a setting only of its shape', async () => {
    const settings = db.collection(SETTINGS_COLLECTION);
    await expect(
      settings.insertOne({
        _id: 'x' as never,
        value: true,
        changedAt: new Date(),
        changedBy: null,
      }),
    ).rejects.toThrow();
    await expect(
      settings.insertOne({
        _id: 'commerce.checkout' as never,
        value: true,
        changedAt: 'today',
        changedBy: null,
      }),
    ).rejects.toThrow();
    await expect(
      settings.insertOne({
        _id: 'commerce.checkout' as never,
        changedAt: new Date(),
        changedBy: null,
      }),
    ).rejects.toThrow();
    await withTransaction(
      client,
      async (session) => {
        await settings.insertOne(
          { _id: 'commerce.checkout' as never, value: 5, changedAt: new Date(), changedBy: null },
          { session },
        );
      },
      { clock },
    );
    // A value that is not `true` is off: only `true` stops the flow.
    expect(await switches.isOn(checkout)).toBe(false);
  });
});
