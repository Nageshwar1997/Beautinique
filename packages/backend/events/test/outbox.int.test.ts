import {
  defineCollection,
  defineCollections,
  leasesCollection,
  QUERY_MAX_TIME_MS,
  queryPlanProblems,
  releaseSchema,
  withTransaction,
} from '@beautinique/backend-mongo';
import { EVENT_MAX_BYTES } from '@beautinique/shared-contracts';
import { ObjectId, type Db, type Document, type MongoClient } from 'mongodb';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { eventsCollections } from '../src/collections.ts';
import {
  createOutbox,
  OUTBOX_COLLECTION,
  retryDeadDelivery,
  type Delivery,
  type OutboxRecord,
} from '../src/outbox.ts';
import { aboutOrder, clockAt, orderConfirmed, orderPlaced } from './utils/fixtures.ts';
import { setUpOnce } from './utils/hooks.ts';
import {
  connectTest,
  connectWatched,
  endOpenTransactions,
  holdTtls,
  integrationRuns,
  MONGO_PORT,
  testDatabase,
} from './utils/mongo.ts';

const runs = await integrationRuns('outbox.int.test.ts', [MONGO_PORT]);

const orders = defineCollection({
  name: 'orders',
  retention: 'book',
  indexes: [],
  expiry: { never: 'A test collection.' },
  accountDelete: { none: 'A test collection.' },
});

describe.skipIf(!runs)('the outbox on the real MongoDB (docs/ARCHITECTURE.md §3 rule 1)', () => {
  let client: MongoClient;
  let db: Db;
  const clock = clockAt();
  let outbox: ReturnType<typeof createOutbox>;
  // Made for each test, not while the file is collected: a change that makes it throw then
  // fails the test (docs/LESSONS.md §6).
  beforeEach(() => {
    outbox = createOutbox({
      service: 'commerce',
      subscriptions: { 'commerce.order.placed': ['payments', 'notify'] },
      clock,
    });
  });

  setUpOnce(async () => {
    ({ client } = await connectTest('outbox'));
    db = testDatabase(client, 'outbox');
    await releaseSchema(
      db,
      defineCollections('commerce', [...eventsCollections, leasesCollection, orders]),
      {
        clock,
        owner: 'test',
      },
    );
    // The fake clock's records pass their TTL by the wall clock: only this file takes them.
    await holdTtls(db);
  });

  afterAll(async () => {
    await endOpenTransactions(client);
    await db.dropDatabase();
    await client.close();
  });

  it('AC-PLATFORM-2: a transaction that does not commit leaves neither the change nor its event', async () => {
    const orderId = new ObjectId();

    await expect(
      withTransaction(
        client,
        async (session) => {
          await db.collection('orders').insertOne({ _id: orderId, status: 'placed' }, { session });
          await outbox.append(db, session, orderPlaced, aboutOrder(orderId.toHexString(), 1));
          throw new TypeError('The stock was not there.');
        },
        { clock },
      ),
    ).rejects.toThrow('The stock was not there.');

    expect(await db.collection('orders').countDocuments({ _id: orderId })).toBe(0);
    expect(
      await db
        .collection(OUTBOX_COLLECTION)
        .countDocuments({ aggregateKey: `order:${orderId.toHexString()}` }),
    ).toBe(0);
  });

  it('AC-PLATFORM-2: a commit writes both, and the event has a pending delivery for each subscriber', async () => {
    const orderId = new ObjectId().toHexString();

    const envelope = await withTransaction(
      client,
      async (session) => {
        await db.collection('orders').insertOne({ orderId, status: 'placed' }, { session });
        return outbox.append(db, session, orderPlaced, aboutOrder(orderId, 1, { lines: 3 }));
      },
      { clock },
    );

    const record = await db
      .collection<OutboxRecord>(OUTBOX_COLLECTION)
      .findOne({ _id: ObjectId.createFromHexString(envelope.eventId) });
    expect(record).toMatchObject({
      type: 'commerce.order.placed',
      producer: 'commerce',
      aggregateKey: `order:${orderId}`,
      aggregateVersion: 1,
      occurredAt: clock.now(),
      pendingCount: 2,
      nextAttemptAt: clock.now(),
      doneAt: null,
    });
    expect(
      record?.deliveries.map((delivery) => [
        delivery.subscriber,
        delivery.status,
        delivery.attempts,
      ]),
    ).toEqual([
      ['payments', 'pending', 0],
      ['notify', 'pending', 0],
    ]);
    // The payload is the checked envelope, byte for byte what each subscriber gets.
    expect(JSON.parse(record?.payload ?? '')).toEqual(envelope);
    expect(envelope).toMatchObject({
      type: 'commerce.order.placed',
      version: 1,
      producer: 'commerce',
      occurredAt: clock.now().toISOString(),
      data: { orderId, lines: 3 },
    });
    expect(envelope.eventId).toMatch(/^[0-9a-f]{24}$/);
  });

  it('AC-PLATFORM-2: an event no one takes is done at once, so it goes with the TTL', async () => {
    const envelope = await withTransaction(
      client,
      (session) =>
        outbox.append(db, session, orderConfirmed, {
          ...aboutOrder('B', 2),
          data: { orderId: 'B' },
        }),
      { clock },
    );
    const record = await db
      .collection<OutboxRecord>(OUTBOX_COLLECTION)
      .findOne({ _id: ObjectId.createFromHexString(envelope.eventId) });
    expect(record).toMatchObject({
      deliveries: [],
      pendingCount: 0,
      nextAttemptAt: null,
      doneAt: clock.now(),
    });
  });

  // A record of the outbox as the dispatcher leaves it, with its summary fields.
  function recordOf(key: string, version: number, deliveries: Delivery[]): OutboxRecord {
    const times = deliveries
      .filter((delivery) => delivery.status === 'pending')
      .map((delivery) => delivery.nextAttemptAt?.getTime() ?? 0);
    return {
      _id: new ObjectId(),
      type: 'commerce.order.placed',
      producer: 'commerce',
      aggregateKey: key,
      aggregateVersion: version,
      occurredAt: clock.now(),
      payload: '{}',
      deliveries,
      pendingCount: times.length,
      nextAttemptAt: times.length === 0 ? null : new Date(Math.min(...times)),
      doneAt: null,
    };
  }
  const deliveryTo = (
    subscriber: string,
    status: Delivery['status'],
    nextAttemptAt: Date | null,
  ): Delivery => ({
    subscriber,
    status,
    attempts: status === 'dead' ? 8 : 0,
    nextAttemptAt,
    deliveredAt: null,
    lastError: status === 'dead' ? 'Dead after its last try.' : null,
  });

  it('SR-071: the database takes an outbox record only of its shape, its deliveries too', async () => {
    const records = db.collection(OUTBOX_COLLECTION);
    const good = () =>
      recordOf(`order:${new ObjectId().toHexString()}`, 1, [
        deliveryTo('payments', 'pending', clock.now()),
      ]);
    await records.insertOne(good());
    const wrong: Record<string, unknown> = {
      _id: 'e1',
      type: 7,
      producer: 'shop',
      aggregateKey: 7,
      aggregateVersion: -1,
      occurredAt: '2026-11-27',
      payload: 'x'.repeat(EVENT_MAX_BYTES + 1),
      deliveries: 'none',
      pendingCount: -1,
      nextAttemptAt: '2026-11-27',
      doneAt: 'never',
    };
    for (const [field, value] of Object.entries(wrong)) {
      await expect(records.insertOne({ ...good(), [field]: value }), field).rejects.toMatchObject({
        code: 121,
      });
    }
    const wrongDelivery: Record<string, unknown> = {
      subscriber: 7,
      status: 'lost',
      attempts: -1,
      nextAttemptAt: 'soon',
    };
    for (const [field, value] of Object.entries(wrongDelivery)) {
      const delivery = { ...deliveryTo('payments', 'pending', clock.now()), [field]: value };
      await expect(
        records.insertOne({ ...good(), deliveries: [delivery] }),
        `deliveries.${field}`,
      ).rejects.toMatchObject({ code: 121 });
    }
    const indexes = (await records.listIndexes().toArray()) as Document[];
    expect(indexes.find((index) => index['partialFilterExpression'] !== undefined)).toMatchObject({
      partialFilterExpression: { pendingCount: { $gt: 0 } },
    });
  });

  it('AC-PLATFORM-5: a dead delivery tried again makes due at once only the later held events of its aggregate, for that subscriber', async () => {
    const now = clock.now();
    const hourLater = new Date(now.getTime() + 60 * 60_000);
    const hourBefore = new Date(now.getTime() - 60 * 60_000);
    const key = `order:${new ObjectId().toHexString()}`;
    const dead = recordOf(key, 1, [deliveryTo('payments', 'dead', null)]);
    const held = recordOf(key, 2, [deliveryTo('payments', 'pending', hourLater)]);
    const overdue = recordOf(key, 3, [deliveryTo('payments', 'pending', hourBefore)]);
    const otherSubscriber = recordOf(key, 4, [deliveryTo('notify', 'pending', hourLater)]);
    const otherOrder = recordOf(`order:${new ObjectId().toHexString()}`, 1, [
      deliveryTo('payments', 'pending', hourLater),
    ]);
    const records = db.collection<OutboxRecord>(OUTBOX_COLLECTION);
    await records.insertMany([dead, held, overdue, otherSubscriber, otherOrder]);
    const { client: watched, started } = await connectWatched('outbox-retry');
    try {
      expect(
        await retryDeadDelivery(watched.db(db.databaseName), {
          eventId: dead._id.toHexString(),
          subscriber: 'payments',
          now,
        }),
      ).toBe(true);
      for (const event of started) {
        expect(event.command['maxTimeMS'], event.commandName).toBe(QUERY_MAX_TIME_MS);
      }
      const found = started.find((event) => event.commandName === 'findAndModify')?.command;
      expect(found?.['fields']).toEqual({ aggregateKey: 1 });
    } finally {
      await watched.close();
    }

    const nextOf = async (record: OutboxRecord) =>
      (await records.findOne({ _id: record._id }))?.deliveries[0]?.nextAttemptAt;
    expect((await records.findOne({ _id: dead._id }))?.deliveries[0]).toMatchObject({
      status: 'pending',
      attempts: 0,
      nextAttemptAt: now,
    });
    expect(await nextOf(held)).toEqual(now);
    expect(await nextOf(overdue)).toEqual(hourBefore);
    expect(await nextOf(otherSubscriber)).toEqual(hourLater);
    expect(await nextOf(otherOrder)).toEqual(hourLater);
  });

  it("RT-24: the dispatcher's queries use their indexes, on a big outbox (CR-40)", async () => {
    const now = clock.now();
    const many = Array.from({ length: 10_000 }, (_, index) => ({
      _id: new ObjectId(),
      type: 'commerce.order.placed',
      producer: 'commerce' as const,
      aggregateKey: `order:big-${String(index % 500)}`,
      aggregateVersion: index,
      occurredAt: now,
      payload: '{}',
      deliveries: [],
      pendingCount: index % 3,
      nextAttemptAt: index % 3 === 0 ? null : now,
      doneAt: index % 3 === 0 ? now : null,
    }));
    await db.collection(OUTBOX_COLLECTION).insertMany(many);
    const outboxOf = db.collection(OUTBOX_COLLECTION);

    expect(
      await queryPlanProblems(outboxOf, {
        name: 'due events',
        filter: { pendingCount: { $gt: 0 }, nextAttemptAt: { $lte: now } },
        sort: { nextAttemptAt: 1, _id: 1 },
        limit: 100,
      }),
    ).toEqual([]);
    expect(
      await queryPlanProblems(outboxOf, {
        name: 'heads of aggregates',
        filter: { aggregateKey: { $in: ['order:big-1', 'order:big-2'] }, doneAt: null },
        sort: { aggregateKey: 1, aggregateVersion: 1, _id: 1 },
      }),
    ).toEqual([]);
  });
});
