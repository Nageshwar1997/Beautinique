import {
  acquireLease,
  defineCollection,
  defineCollections,
  leasesCollection,
  QUERY_MAX_TIME_MS,
  releaseSchema,
  withTransaction,
} from '@beautinique/backend-mongo';
import { ObjectId, type Db, type MongoClient } from 'mongodb';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { eventsCollections } from '../src/collections.ts';
import { inProcessDelivery, type DeliveryTransport } from '../src/delivery.ts';
import {
  BLOCKED_RECHECK_MS,
  createDispatcher,
  DISPATCH_POLL_MS,
  DISPATCHER_LEASE,
  DISPATCHER_LEASE_MS,
} from '../src/dispatcher.ts';
import {
  createInbox,
  DEAD_LETTERS_COLLECTION,
  onEvent,
  PROCESSED_EVENTS_COLLECTION,
  type DeadLetterRecord,
  type DeliveryStatus,
  type ProcessedEventRecord,
} from '../src/inbox.ts';
import {
  createOutbox,
  deliveryStage,
  OUTBOX_COLLECTION,
  retryDeadDelivery,
  summaryStages,
  type Delivery,
  type OutboxRecord,
} from '../src/outbox.ts';
import { MAX_ATTEMPTS, retryDelay, UNAVAILABLE_RETRY_MS } from '../src/retry.ts';
import {
  aboutOrder,
  clockAt,
  newId,
  orderPlaced,
  recordingAlert,
  recordingLogger,
} from './utils/fixtures.ts';
import { setUpOnce } from './utils/hooks.ts';
import {
  connectTest,
  connectWatched,
  endOpenTransactions,
  failCommands,
  failPointOff,
  holdTtls,
  integrationRuns,
  MONGO_PORT,
  testDatabase,
} from './utils/mongo.ts';
import { createWaits } from './utils/wait.ts';

// Every wait of this file: at most WAIT_MS, and none once one has run out.
const { waitUntil } = createWaits();

const runs = await integrationRuns('dispatcher.int.test.ts', [MONGO_PORT]);

const seenLog = defineCollection({
  name: 'seen',
  retention: 'tech',
  indexes: [],
  expiry: { never: 'A test collection.' },
  accountDelete: { none: 'A test collection.' },
});

const SUBSCRIPTIONS = { 'commerce.order.placed': ['payments', 'notify'] };

describe.skipIf(!runs)(
  'the dispatcher on the real MongoDB (docs/ARCHITECTURE.md §3 rules 2 to 6)',
  () => {
    let producer: { client: MongoClient; appName: string };
    let consumer: { client: MongoClient; appName: string };
    let commerce: Db;
    let payments: Db;
    let notify: Db;
    const clock = clockAt();
    const logger = recordingLogger();
    const alert = recordingAlert();
    // The orders whose events the payments handler fails on, for now.
    const failingOrders = new Set<string>();
    // What happens while the payments handler runs (a test's way to move time in a pass).
    let whileHandling: (() => Promise<void>) | undefined;
    let outbox: ReturnType<typeof createOutbox>;
    // Made for each test, not while the file is collected: a change that makes it throw then
    // fails the test (docs/LESSONS.md §6).
    beforeEach(() => {
      outbox = createOutbox({ service: 'commerce', subscriptions: SUBSCRIPTIONS, clock });
    });

    // The times each subscriber took each event. No test here takes one more than 9 times (each of
    // its tries, and once more after the last): a change that keeps taking it (a transaction tried
    // again for ever, as the clock here stands still) fails at the 21st, not at the test's time limit.
    const runs = new Map<string, number>();
    // The events a subscriber's handler ran for once more after it had taken them.
    const takenAgain: string[] = [];
    // Each subscriber writes, in its transaction, the order it took the events in.
    const handlerOf = (subscriber: 'payments' | 'notify') =>
      onEvent(orderPlaced, async (event, { db, session }) => {
        const key = `${subscriber}:${event.eventId}`;
        const run = (runs.get(key) ?? 0) + 1;
        runs.set(key, run);
        if (run > 20) {
          throw new Error(`${subscriber} took the event ${event.eventId} ${String(run)} times.`);
        }
        // A handler runs only in the transaction that wrote its event's processed record, so no
        // other record of it is there yet (AC-PLATFORM-3). A change that runs it for an event taken
        // already (each of its tries in a transaction the duplicate key ended) is told at once.
        const taken = await db
          .collection<ProcessedEventRecord>(PROCESSED_EVENTS_COLLECTION)
          .findOne({ _id: `${event.eventId}:${subscriber}` });
        if (taken !== null) {
          takenAgain.push(key);
          throw new Error(`${subscriber} took the event ${event.eventId} again.`);
        }
        if (subscriber === 'payments') await whileHandling?.();
        if (subscriber === 'payments' && failingOrders.has(event.data.orderId)) {
          throw new TypeError(`The order ${event.data.orderId} is not in the copy yet.`);
        }
        await db
          .collection<{ _id: string; events: string[] }>('seen')
          .updateOne(
            { _id: event.data.orderId },
            { $push: { events: event.eventId } },
            { upsert: true, session },
          );
      });
    const transport = () =>
      inProcessDelivery([
        createInbox({
          subscriber: 'payments',
          client: consumer.client,
          db: payments,
          clock,
          logger,
          alert,
          handlers: [handlerOf('payments')],
        }),
        createInbox({
          subscriber: 'notify',
          client: consumer.client,
          db: notify,
          clock,
          logger,
          alert,
          handlers: [handlerOf('notify')],
        }),
      ]);
    const dispatcher = (owner = 'instance-a', batchSize?: number) =>
      createDispatcher({
        db: commerce,
        clock,
        owner,
        subscriptions: SUBSCRIPTIONS,
        transport: transport(),
        logger,
        ...(batchSize === undefined ? {} : { batchSize }),
      });

    async function place(orderId: string, version: number): Promise<string> {
      const envelope = await withTransaction(
        producer.client,
        (session) => outbox.append(commerce, session, orderPlaced, aboutOrder(orderId, version)),
        { clock },
      );
      return envelope.eventId;
    }
    const seenBy = async (db: Db, orderId: string): Promise<string[]> =>
      (await db.collection<{ _id: string; events: string[] }>('seen').findOne({ _id: orderId }))
        ?.events ?? [];
    const deliveryOf = async (eventId: string, subscriber: string) =>
      (
        await commerce
          .collection<OutboxRecord>(OUTBOX_COLLECTION)
          .findOne({ _id: ObjectId.createFromHexString(eventId) })
      )?.deliveries.find((delivery) => delivery.subscriber === subscriber);
    const recordOf = (eventId: string) =>
      commerce
        .collection<OutboxRecord>(OUTBOX_COLLECTION)
        .findOne({ _id: ObjectId.createFromHexString(eventId) });

    setUpOnce(async () => {
      producer = await connectTest('dispatcher-commerce');
      consumer = await connectTest('dispatcher-consumer');
      commerce = testDatabase(producer.client, 'dispatch_commerce');
      payments = testDatabase(consumer.client, 'dispatch_payments');
      notify = testDatabase(consumer.client, 'dispatch_notify');
      const options = { clock, owner: 'test' };
      await releaseSchema(
        commerce,
        defineCollections('commerce', [...eventsCollections, leasesCollection]),
        options,
      );
      await releaseSchema(
        payments,
        defineCollections('payments', [...eventsCollections, leasesCollection, seenLog]),
        options,
      );
      await releaseSchema(
        notify,
        defineCollections('notify', [...eventsCollections, leasesCollection, seenLog]),
        options,
      );
      // The fake clock's records pass their TTL by the wall clock: only this file takes them.
      for (const db of [commerce, payments, notify]) await holdTtls(db);
    });

    beforeEach(async () => {
      // Each test from an empty outbox and no lease, and a minute later than the last.
      await commerce.collection(OUTBOX_COLLECTION).deleteMany({});
      await commerce.collection('leases').deleteMany({});
      clock.advance(DISPATCHER_LEASE_MS * 2);
    });

    afterEach(async () => {
      failingOrders.clear();
      takenAgain.length = 0;
      whileHandling = undefined;
      await failPointOff(consumer.client);
    });

    afterAll(async () => {
      await Promise.all([
        endOpenTransactions(producer.client),
        endOpenTransactions(consumer.client),
      ]);
      await Promise.all([commerce.dropDatabase(), payments.dropDatabase(), notify.dropDatabase()]);
      await producer.client.close();
      await consumer.client.close();
    });

    it('AC-PLATFORM-4: a failed event holds up only the later events of its order for that subscriber; others go on', async () => {
      const orderA = newId();
      const orderB = newId();
      const a1 = await place(orderA, 1);
      const a2 = await place(orderA, 2);
      const b1 = await place(orderB, 1);
      failingOrders.add(orderA);
      const one = dispatcher();

      const first = await one.pass();

      expect(first).toMatchObject({ held: true, failed: 1, heldUp: 1 });
      expect(await seenBy(payments, orderA)).toEqual([]);
      expect(await seenBy(payments, orderB)).toEqual([b1]);
      // The other subscriber of the same order is not held up.
      expect(await seenBy(notify, orderA)).toEqual([a1, a2]);
      expect(await deliveryOf(a1, 'payments')).toMatchObject({
        status: 'pending',
        attempts: 1,
        lastError: 'The subscriber failed.',
      });
      const heldUp = await deliveryOf(a2, 'payments');
      expect(heldUp).toMatchObject({ status: 'pending', attempts: 0 });
      // It waits for the first one's next try.
      expect(heldUp?.nextAttemptAt?.getTime()).toBe(clock.now().getTime() + retryDelay(1));

      // Not due yet: nothing goes, nothing jumps the queue.
      expect(await one.pass()).toMatchObject({ delivered: 0, failed: 0 });
      expect(await seenBy(payments, orderA)).toEqual([]);

      // The cause is mended; at its next try the first goes, and then the second, in order.
      failingOrders.clear();
      clock.advance(retryDelay(1));
      expect(await one.pass()).toMatchObject({ delivered: 2 });
      expect(await seenBy(payments, orderA)).toEqual([a1, a2]);
      expect(await recordOf(a2)).toMatchObject({
        pendingCount: 0,
        nextAttemptAt: null,
        doneAt: clock.now(),
      });
    });

    it("AC-PLATFORM-5: the handler's own error, 8 tries with a longer wait each, then dead: a dead letter and an ops alert", async () => {
      const order = newId();
      const first = await place(order, 1);
      const later = await place(order, 2);
      failingOrders.add(order);
      const one = dispatcher();
      const alerts = alert.raised.length;

      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
        const result = await one.pass();
        expect(result[attempt === MAX_ATTEMPTS ? 'dead' : 'failed']).toBe(1);
        const delivery = await deliveryOf(first, 'payments');
        expect(delivery?.attempts).toBe(attempt);
        if (attempt < MAX_ATTEMPTS) {
          expect(delivery?.nextAttemptAt).toEqual(
            new Date(clock.now().getTime() + retryDelay(attempt)),
          );
          // Not before its time.
          clock.advance(retryDelay(attempt) - 1);
          expect((await one.pass()).failed).toBe(0);
          clock.advance(1);
        }
      }

      expect(await deliveryOf(first, 'payments')).toMatchObject({
        status: 'dead',
        attempts: 8,
        nextAttemptAt: null,
      });
      expect(await recordOf(first)).toMatchObject({
        pendingCount: 0,
        nextAttemptAt: null,
        doneAt: null,
      });
      const letter = await payments
        .collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION)
        .findOne({ eventId: first });
      expect(letter).toMatchObject({ subscriber: 'payments', attempts: 8, resolvedAt: null });
      expect(alert.raised.slice(alerts).map((raised) => raised.kind)).toEqual([
        'events.deadLetter',
      ]);
      // The later event of the order waits for the dead one, and is looked at again after a while.
      const waiting = await deliveryOf(later, 'payments');
      expect(waiting).toMatchObject({ status: 'pending', attempts: 0 });
      expect(waiting?.nextAttemptAt?.getTime()).toBe(clock.now().getTime() + BLOCKED_RECHECK_MS);
      clock.advance(BLOCKED_RECHECK_MS);
      expect(await one.pass()).toMatchObject({ delivered: 0, heldUp: 1 });
      expect(await seenBy(payments, order)).toEqual([]);

      // Tried again from the Master app, once mended: both go, in order, and the dead letter is dealt with.
      failingOrders.clear();
      expect(
        await retryDeadDelivery(commerce, {
          eventId: first,
          subscriber: 'payments',
          now: clock.now(),
        }),
      ).toBe(true);
      expect(
        await retryDeadDelivery(commerce, {
          eventId: first,
          subscriber: 'payments',
          now: clock.now(),
        }),
      ).toBe(false);
      expect(await one.pass()).toMatchObject({ delivered: 2 });
      expect(await seenBy(payments, order)).toEqual([first, later]);
      expect(
        (
          await payments
            .collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION)
            .findOne({ eventId: first })
        )?.resolvedAt,
      ).toEqual(clock.now());
    });

    it('AC-PLATFORM-5: a subscriber whose database is down is tried again, and the count does not go up', async () => {
      const order = newId();
      const event = await place(order, 1);
      const one = dispatcher();
      // The subscriber's database runs out of time on every command (as Neon that stopped).
      await failCommands(consumer.client, consumer.appName, 1_000, {
        failCommands: ['find', 'insert', 'update'],
        errorCode: 50,
      });

      for (let time = 0; time < 3; time += 1) {
        expect(await one.pass()).toMatchObject({ unavailable: 2 });
        const delivery = await deliveryOf(event, 'payments');
        expect(delivery).toMatchObject({ status: 'pending', attempts: 0 });
        expect(delivery?.nextAttemptAt).toEqual(
          new Date(clock.now().getTime() + UNAVAILABLE_RETRY_MS),
        );
        clock.advance(UNAVAILABLE_RETRY_MS);
      }

      await failPointOff(consumer.client);
      expect(await one.pass()).toMatchObject({ delivered: 2 });
      expect(await deliveryOf(event, 'payments')).toMatchObject({
        status: 'delivered',
        attempts: 1,
      });
    });

    it('AC-PLATFORM-6: of two instances only the lease holder dispatches; after its lease another takes over', async () => {
      const event = await place(newId(), 1);
      const a = dispatcher('instance-a');
      const b = dispatcher('instance-b');
      expect(
        await acquireLease(commerce, {
          name: DISPATCHER_LEASE,
          owner: 'instance-a',
          now: clock.now(),
          ttlMs: DISPATCHER_LEASE_MS,
        }),
      ).toBe(true);

      expect(await b.pass()).toMatchObject({ held: false, delivered: 0 });
      expect((await deliveryOf(event, 'payments'))?.status).toBe('pending');
      expect(await a.pass()).toMatchObject({ held: true, delivered: 2 });

      await place(newId(), 1);
      clock.advance(DISPATCHER_LEASE_MS);
      expect(await b.pass()).toMatchObject({ held: true, delivered: 2 });
      expect(await a.pass()).toMatchObject({ held: false });
    });

    it("AC-PLATFORM-3: two instances in a lease's handover at once: every event goes, each effect once", async () => {
      const orders = Array.from({ length: 10 }, () => newId());
      const events = [];
      for (const order of orders) events.push(await place(order, 1));
      const a = dispatcher('instance-a');
      const b = dispatcher('instance-b');
      // Both believe they hold it: a lease that ran out while a pass went on.
      await commerce.collection('leases').deleteMany({});
      await Promise.all([
        a.pass(),
        (async () => {
          await commerce.collection('leases').deleteMany({});
          return b.pass();
        })(),
      ]);
      // Whatever is left goes on the next pass.
      clock.advance(DISPATCHER_LEASE_MS);
      await a.pass();

      for (const order of orders) {
        expect((await seenBy(payments, order)).length).toBe(1);
        expect((await seenBy(notify, order)).length).toBe(1);
      }
      expect(
        await commerce.collection(OUTBOX_COLLECTION).countDocuments({ pendingCount: { $gt: 0 } }),
      ).toBe(0);
      // The instance that came second found each event taken, and its handler never ran for it.
      expect(takenAgain).toEqual([]);
    });

    it('AC-PLATFORM-4: a pass takes only its batch, the soonest first, and the next pass the rest', async () => {
      const orders = Array.from({ length: 5 }, () => newId());
      for (const order of orders) await place(order, 1);
      const small = dispatcher('instance-a', 2);

      expect(await small.pass()).toMatchObject({ delivered: 4 });
      expect(await seenBy(payments, orders[0] as string)).toHaveLength(1);
      expect(await seenBy(payments, orders[4] as string)).toHaveLength(0);
      expect(await small.pass()).toMatchObject({ delivered: 4 });
      expect(await small.pass()).toMatchObject({ delivered: 2 });
      expect(await small.pass()).toMatchObject({ delivered: 0 });
    });

    it('AC-PLATFORM-2: started, it dispatches at once; a nudge after a commit sends the event without the poll', async () => {
      const one = createDispatcher({
        db: commerce,
        clock,
        owner: 'instance-loop',
        subscriptions: SUBSCRIPTIONS,
        transport: transport(),
        logger,
        // A poll far off: only the nudge can send it in time.
        pollMs: 60 * 60_000,
      });
      const order = newId();
      await place(order, 1);
      one.start();
      one.start();
      await waitUntil(async () => {
        expect(await seenBy(payments, order)).toHaveLength(1);
      });

      const next = newId();
      await place(next, 1);
      one.nudge();
      await waitUntil(async () => {
        expect(await seenBy(payments, next)).toHaveLength(1);
      });
      await one.stop();
      await one.stop();
      // Stopped, it gave its lease up: another instance takes it at once.
      expect(
        await acquireLease(commerce, {
          name: DISPATCHER_LEASE,
          owner: 'instance-b',
          now: clock.now(),
          ttlMs: 1_000,
        }),
      ).toBe(true);
    });

    it('SR-071: a subscriber with no way in is refused at boot; a transport that throws is "down"', async () => {
      expect(() =>
        createDispatcher({
          db: commerce,
          clock,
          owner: 'x',
          subscriptions: { 'commerce.order.placed': ['finance'] },
          transport: transport(),
          logger,
        }),
      ).toThrow('The subscriber finance of commerce.order.placed has no way in (transport).');

      const event = await place(newId(), 1);
      const throwing = createDispatcher({
        db: commerce,
        clock,
        owner: 'instance-a',
        subscriptions: SUBSCRIPTIONS,
        transport: {
          subscribers: new Set(['payments', 'notify']),
          deliver: () => Promise.reject(new Error('boom')),
        },
        logger,
      });
      expect(await throwing.pass()).toMatchObject({ unavailable: 2 });
      expect(await deliveryOf(event, 'payments')).toMatchObject({ status: 'pending', attempts: 0 });
    });

    it('AC-PLATFORM-6: a pass that ran past its lease and lost it to another instance stops', async () => {
      const first = newId();
      const second = newId();
      await place(first, 1);
      await place(second, 1);
      const one = dispatcher('instance-a');
      // The first delivery takes longer than the lease, and instance b takes the lease meanwhile.
      whileHandling = async () => {
        whileHandling = undefined;
        clock.advance(DISPATCHER_LEASE_MS + 1);
        await acquireLease(commerce, {
          name: DISPATCHER_LEASE,
          owner: 'instance-b',
          now: clock.now(),
          ttlMs: DISPATCHER_LEASE_MS,
        });
      };

      const result = await one.pass();

      // It finished the delivery it was in, and took no other.
      expect(result.delivered).toBe(1);
      expect((await seenBy(payments, first)).length + (await seenBy(payments, second)).length).toBe(
        1,
      );
    });

    it('AC-PLATFORM-6: a pass that fails is told, and the loop goes on', async () => {
      const { client: closed } = await connectTest('dispatcher-closed');
      await closed.close();
      const broken = createDispatcher({
        db: closed.db('closed'),
        clock,
        owner: 'instance-closed',
        subscriptions: {},
        transport: transport(),
        logger,
        pollMs: 60 * 60_000,
      });
      const before = logger.lines.length;

      broken.start();
      await waitUntil(() => {
        expect(logger.lines.slice(before).map((line) => line.message)).toContain(
          'A pass of the dispatcher failed.',
        );
      });
      await broken.stop();
      const failed = logger.lines
        .slice(before)
        .find((line) => line.message === 'A pass of the dispatcher failed.');
      expect(failed?.fields['err']).toBeInstanceOf(Error);
    });

    // Sets when the deliveries of an event are next due (as another pass or instance left them).
    async function dueAt(eventId: string, at: Date, subscriber?: string): Promise<void> {
      await commerce
        .collection(OUTBOX_COLLECTION)
        .updateOne({ _id: ObjectId.createFromHexString(eventId) }, [
          deliveryStage(subscriber ?? 'payments', { nextAttemptAt: at }),
          ...(subscriber === undefined ? [deliveryStage('notify', { nextAttemptAt: at })] : []),
          ...summaryStages(clock.now()),
        ]);
    }
    const setDelivery = (eventId: string, subscriber: string, changes: Partial<Delivery>) =>
      commerce
        .collection(OUTBOX_COLLECTION)
        .updateOne({ _id: ObjectId.createFromHexString(eventId) }, [
          deliveryStage(subscriber, changes),
          ...summaryStages(clock.now()),
        ]);

    it('AC-PLATFORM-4: the events of an order go in the order of their versions, whatever order they were written in', async () => {
      const order = newId();
      const v2 = await place(order, 2);
      const v1 = await place(order, 1);

      expect(await dispatcher().pass()).toMatchObject({ delivered: 4, heldUp: 0 });
      expect(await seenBy(payments, order)).toEqual([v1, v2]);
      expect(await seenBy(notify, order)).toEqual([v1, v2]);
    });

    it('AC-PLATFORM-4: two events of an order at one version go in the order they were written, whatever their times', async () => {
      const order = newId();
      const first = await place(order, 3);
      const second = await place(order, 3);
      // The second is due sooner, so the pass reads it first.
      await dueAt(second, new Date(clock.now().getTime() - 1_000));

      expect(await dispatcher().pass()).toMatchObject({ delivered: 4, heldUp: 0 });
      expect(await seenBy(payments, order)).toEqual([first, second]);
      expect(await seenBy(notify, order)).toEqual([first, second]);
    });

    it('AC-PLATFORM-4: an event waits for an earlier one that failed, until its next try', async () => {
      const order = newId();
      const first = await place(order, 1);
      failingOrders.add(order);
      const one = dispatcher();
      await one.pass();
      const later = await place(order, 2);

      expect(await one.pass()).toMatchObject({ delivered: 1, heldUp: 1 });
      expect(await seenBy(notify, order)).toEqual([first, later]);
      expect((await deliveryOf(later, 'payments'))?.nextAttemptAt).toEqual(
        (await deliveryOf(first, 'payments'))?.nextAttemptAt,
      );
    });

    it('AC-PLATFORM-4: an event that waits for one due already waits a poll, not a moment', async () => {
      const order = newId();
      const first = await place(order, 1);
      const later = await place(order, 2);
      // Both are overdue, the later one more: a pass of one takes it, and not the first.
      await dueAt(first, new Date(clock.now().getTime() - 1_000));
      await dueAt(later, new Date(clock.now().getTime() - 10_000));

      expect(await dispatcher('instance-a', 1).pass()).toMatchObject({ delivered: 0, heldUp: 2 });
      expect((await deliveryOf(later, 'payments'))?.nextAttemptAt?.getTime()).toBe(
        clock.now().getTime() + DISPATCH_POLL_MS,
      );
    });

    it('AC-PLATFORM-4: the rest of an order wait for an earlier event not due yet, and only the rest', async () => {
      const order = newId();
      const ids: string[] = [];
      for (let version = 1; version <= 4; version += 1) ids.push(await place(order, version));
      const [v1, v2, v3, v4] = ids as [string, string, string, string];
      await dueAt(v2, new Date(clock.now().getTime() + 2 * 60 * 60_000), 'payments');

      // payments: v1 goes, and v3 and v4 wait for v2; notify: all four go.
      expect(await dispatcher().pass()).toMatchObject({ delivered: 5, heldUp: 2 });
      expect(await seenBy(payments, order)).toEqual([v1]);
      expect(await seenBy(notify, order)).toEqual([v1, v2, v3, v4]);
    });

    it('AC-PLATFORM-4: three events behind a failed one all wait; another order out of the batch is not touched', async () => {
      const order = newId();
      const ids: string[] = [];
      for (let version = 1; version <= 3; version += 1) ids.push(await place(order, version));
      const other = newId();
      const placedAt = clock.now();
      const elsewhere = await place(other, 1);
      failingOrders.add(order);
      const small = dispatcher('instance-a', 3);

      expect(await small.pass()).toMatchObject({ failed: 1, heldUp: 2 });
      expect((await deliveryOf(elsewhere, 'payments'))?.nextAttemptAt).toEqual(placedAt);
      expect(await small.pass()).toMatchObject({ delivered: 2 });
      expect(await seenBy(payments, other)).toEqual([elsewhere]);
    });

    it('AC-PLATFORM-3: a try that another instance wrote first is not written over', async () => {
      const order = newId();
      const event = await place(order, 1);
      whileHandling = async () => {
        whileHandling = undefined;
        await setDelivery(event, 'payments', { attempts: 3, lastError: 'The subscriber failed.' });
      };

      await dispatcher().pass();

      expect(await deliveryOf(event, 'payments')).toMatchObject({ status: 'pending', attempts: 3 });
    });

    it('AC-PLATFORM-3: a hold-up moves only a delivery that is still pending and due', async () => {
      const order = newId();
      const ids: string[] = [];
      for (let version = 1; version <= 3; version += 1) ids.push(await place(order, version));
      const [, v2, v3] = ids as [string, string, string];
      const later = new Date(clock.now().getTime() + 2 * 60 * 60_000);
      failingOrders.add(order);
      // While the first one fails, another instance delivered v2, and moved v3 on.
      whileHandling = async () => {
        whileHandling = undefined;
        await setDelivery(v2, 'payments', { status: 'delivered', nextAttemptAt: null });
        await setDelivery(v3, 'payments', { nextAttemptAt: later });
      };

      expect(await dispatcher().pass()).toMatchObject({ failed: 1, heldUp: 2 });
      expect((await deliveryOf(v2, 'payments'))?.nextAttemptAt).toBeNull();
      expect((await deliveryOf(v3, 'payments'))?.nextAttemptAt).toEqual(later);
    });

    it('AC-PLATFORM-3: an event that another instance delivered during the pass is tried, and its record kept', async () => {
      const order = newId();
      const first = await place(order, 1);
      const second = await place(order, 2);
      whileHandling = async () => {
        whileHandling = undefined;
        await setDelivery(second, 'payments', { status: 'delivered', nextAttemptAt: null });
      };

      expect(await dispatcher().pass()).toMatchObject({ delivered: 4 });
      expect(await seenBy(payments, order)).toEqual([first, second]);
    });

    it('AC-PLATFORM-6: a pass keeps its lease, and renews it only past a third of its time', async () => {
      const order = newId();
      await place(order, 1);
      await place(order, 2);
      const start = clock.now().getTime();
      whileHandling = () => {
        whileHandling = undefined;
        clock.advance(DISPATCHER_LEASE_MS / 3);
        return Promise.resolve();
      };

      await dispatcher().pass();

      expect(await commerce.collection('leases').findOne({ _id: 'dispatcher' as never })).toEqual({
        _id: 'dispatcher',
        owner: 'instance-a',
        until: new Date(start + DISPATCHER_LEASE_MS),
      });
    });

    // A transport whose answers a test gives: what the subscriber says, try by try.
    function scripted(answers: Record<string, (attempt: number) => DeliveryStatus>) {
      const calls: string[] = [];
      const fake: DeliveryTransport = {
        subscribers: new Set(['payments', 'notify']),
        deliver: ({ subscriber, attempt }) => {
          calls.push(`${subscriber}:${String(attempt)}`);
          const answer = answers[subscriber];
          if (answer === undefined) return Promise.reject(new TypeError('The transport broke.'));
          return Promise.resolve(answer(attempt));
        },
      };
      return { fake, calls };
    }
    const dispatcherOver = (fake: DeliveryTransport) =>
      createDispatcher({
        db: commerce,
        clock,
        owner: 'instance-a',
        subscriptions: SUBSCRIPTIONS,
        transport: fake,
        logger,
      });

    it('AC-PLATFORM-5: a subscriber that says dead at once, or fails its last try, makes the delivery dead', async () => {
      const early = await place(newId(), 1);
      const last = await place(newId(), 1);
      await setDelivery(last, 'payments', { attempts: MAX_ATTEMPTS - 1 });
      const { fake } = scripted({
        payments: (attempt) => (attempt === 1 ? 'dead' : 'failed'),
        notify: () => 'delivered',
      });
      const before = logger.lines.length;

      expect(await dispatcherOver(fake).pass()).toMatchObject({ dead: 2, delivered: 2 });
      expect(await deliveryOf(early, 'payments')).toMatchObject({
        status: 'dead',
        attempts: 1,
        nextAttemptAt: null,
        lastError: 'Dead after its last try.',
      });
      expect(await deliveryOf(last, 'payments')).toMatchObject({
        status: 'dead',
        attempts: MAX_ATTEMPTS,
      });
      expect(logger.lines.slice(before)).toContainEqual({
        level: 'warn',
        fields: { eventId: early, subscriber: 'payments', attempts: 1 },
        message: 'A delivery is dead.',
      });
    });

    it('AC-PLATFORM-5: a transport that throws is told with its error and the subscriber', async () => {
      await place(newId(), 1);
      const { fake } = scripted({ notify: () => 'delivered' });
      const before = logger.lines.length;

      expect(await dispatcherOver(fake).pass()).toMatchObject({ unavailable: 1, delivered: 1 });
      const threw = logger.lines.slice(before).find((line) => line.message === 'A delivery threw.');
      expect(threw).toMatchObject({ level: 'error', fields: { subscriber: 'payments' } });
      expect(threw?.fields['err']).toBeInstanceOf(TypeError);
    });

    it('AC-PLATFORM-5: a delivery of an event that is due is not tried before its own time', async () => {
      const event = await place(newId(), 1);
      const { fake, calls } = scripted({
        payments: () => 'failed',
        notify: () => 'unavailable',
      });
      const one = dispatcherOver(fake);

      await one.pass();
      clock.advance(retryDelay(1));
      await one.pass();
      // notify is due again a minute on; payments only after its 5 minutes.
      clock.advance(UNAVAILABLE_RETRY_MS);
      await one.pass();

      expect(calls).toEqual(['payments:1', 'notify:1', 'payments:2', 'notify:1', 'notify:1']);
      expect((await deliveryOf(event, 'payments'))?.attempts).toBe(2);
    });

    it('docs/ARCHITECTURE.md §10.2 rule 3: the queries of a pass: each with its time, the heads of its orders only', async () => {
      const { client: watched, started } = await connectWatched('dispatcher-watched');
      try {
        const one = createDispatcher({
          db: watched.db(commerce.databaseName),
          clock,
          owner: 'instance-a',
          subscriptions: SUBSCRIPTIONS,
          transport: transport(),
          logger,
        });
        // Nothing due: only the lease and the look for due events.
        await one.pass();
        expect(started.map((event) => event.commandName)).toEqual(['update', 'find']);

        const order = newId();
        await place(order, 1);
        await place(order, 2);
        started.length = 0;
        await one.pass();

        const names = started.map((event) => event.commandName);
        // The heads once, and again between the two events of each subscriber.
        expect(names.filter((name) => name === 'aggregate')).toHaveLength(3);
        for (const event of started) {
          expect(event.command['maxTimeMS'], event.commandName).toBe(QUERY_MAX_TIME_MS);
        }
        const due = started.find((event) => event.commandName === 'find')?.command;
        expect(due?.['projection']).toEqual({
          aggregateKey: 1,
          aggregateVersion: 1,
          payload: 1,
          deliveries: 1,
        });
        // The driver sends a sort as a map, in its order.
        expect([...(due?.['sort'] as Map<string, number>)]).toEqual([
          ['nextAttemptAt', 1],
          ['_id', 1],
        ]);
        const heads = started.find((event) => event.commandName === 'aggregate')?.command;
        expect((heads?.['pipeline'] as unknown[])[0]).toEqual({
          $match: { aggregateKey: { $in: [`order:${order}`] }, doneAt: null },
        });

        // A hold-up has its time too.
        const failingOrder = newId();
        failingOrders.add(failingOrder);
        await place(failingOrder, 1);
        await place(failingOrder, 2);
        started.length = 0;
        expect(await one.pass()).toMatchObject({ failed: 1, heldUp: 1 });
        const holdUp = started.filter((event) => event.commandName === 'update').at(-1)?.command;
        expect(holdUp?.['updates']).toBeDefined();
        for (const event of started) {
          expect(event.command['maxTimeMS'], event.commandName).toBe(QUERY_MAX_TIME_MS);
        }
      } finally {
        await watched.close();
      }
    });

    it('AC-PLATFORM-2: a nudge before the start does nothing; a second start makes no second loop; the poll is as given', async () => {
      const one = createDispatcher({
        db: commerce,
        clock,
        owner: 'instance-a',
        subscriptions: SUBSCRIPTIONS,
        transport: transport(),
        logger,
        pollMs: 1_234,
      });
      // A lease of something else, there first: giving up the dispatcher's leaves it.
      const other = { name: 'other-work', owner: 'z', now: clock.now(), ttlMs: 60 * 60_000 };
      expect(await acquireLease(commerce, other)).toBe(true);
      one.nudge();
      const timers = vi.spyOn(globalThis, 'setTimeout');
      try {
        one.start();
        one.start();
        expect(timers.mock.calls.filter(([, ms]) => ms === 0)).toHaveLength(1);
        await waitUntil(() => {
          expect(timers.mock.calls.some(([, ms]) => ms === 1_234)).toBe(true);
        });
      } finally {
        timers.mockRestore();
      }
      expect(
        await commerce.collection('leases').findOne({ _id: 'dispatcher' as never }),
      ).toMatchObject({ owner: 'instance-a' });

      await one.stop();
      // It gave its lease up: the next instance need not wait for its time.
      expect(
        await commerce.collection('leases').findOne({ _id: 'dispatcher' as never }),
      ).toBeNull();
      expect(
        await commerce.collection('leases').findOne({ _id: 'other-work' as never }),
      ).toMatchObject({ owner: 'z' });
    });
  },
);
