import {
  defineCollection,
  defineCollections,
  leasesCollection,
  QUERY_MAX_TIME_MS,
  releaseSchema,
  withTransaction,
} from '@beautinique/backend-mongo';
import { EVENT_MAX_BYTES } from '@beautinique/shared-contracts';
import { ObjectId, type Db, type Document, type MongoClient } from 'mongodb';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { eventsCollections } from '../src/collections.ts';
import {
  createInbox,
  DEAD_LETTERS_COLLECTION,
  onEvent,
  PROCESSED_EVENTS_COLLECTION,
  type DeadLetterRecord,
  type DeliveryRequest,
} from '../src/inbox.ts';
import { createOutbox, OUTBOX_COLLECTION, type OutboxRecord } from '../src/outbox.ts';
import {
  aboutOrder,
  clockAt,
  newId,
  orderConfirmed,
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
  failPoint,
  failPointOff,
  holdTtls,
  integrationRuns,
  MONGO_PORT,
  testDatabase,
} from './utils/mongo.ts';

const runs = await integrationRuns('inbox.int.test.ts', [MONGO_PORT]);

const effects = defineCollection({
  name: 'payment_orders',
  retention: 'book',
  indexes: [],
  expiry: { never: 'A test collection.' },
  accountDelete: { none: 'A test collection.' },
});

describe.skipIf(!runs)(
  'the inbox on the real MongoDB (docs/ARCHITECTURE.md §3 rules 4 and 6)',
  () => {
    let client: MongoClient;
    let appName: string;
    let producerClient: MongoClient;
    let db: Db;
    let producerDb: Db;
    const clock = clockAt();
    const logger = recordingLogger();
    const alert = recordingAlert();
    let failing: Error | undefined;
    const runs = new Map<string, number>();

    let outbox: ReturnType<typeof createOutbox>;
    // Made for each test, not while the file is collected: a change that makes it throw then
    // fails the test (docs/LESSONS.md §6).
    beforeEach(() => {
      outbox = createOutbox({
        service: 'commerce',
        subscriptions: { 'commerce.order.placed': ['payments'] },
        clock,
      });
    });
    const inbox = () =>
      createInbox({
        subscriber: 'payments',
        client,
        db,
        clock,
        logger,
        alert,
        handlers: [
          onEvent(orderPlaced, async (event, { db: own, session }) => {
            // No test here takes one order's event more than 10 times: a change that keeps taking
            // it (a transaction tried again for ever, as the clock here stands still) fails here.
            const run = (runs.get(event.data.orderId) ?? 0) + 1;
            runs.set(event.data.orderId, run);
            if (run > 10)
              throw new Error(`The order ${event.data.orderId} was taken ${String(run)} times.`);
            await own
              .collection<{ _id: string; seen: number }>('payment_orders')
              .updateOne(
                { _id: event.data.orderId },
                { $inc: { seen: 1 } },
                { upsert: true, session },
              );
            if (failing !== undefined) throw failing;
          }),
        ],
      });

    // An event as the producer wrote it, and a try of it.
    async function written(orderId = newId()): Promise<{ orderId: string; payload: string }> {
      const envelope = await withTransaction(
        producerClient,
        (session) => outbox.append(producerDb, session, orderPlaced, aboutOrder(orderId, 1)),
        { clock },
      );
      const record = await producerDb
        .collection<OutboxRecord>(OUTBOX_COLLECTION)
        .findOne({ type: 'commerce.order.placed', aggregateKey: `order:${orderId}` });
      expect(JSON.parse(record?.payload ?? '')).toEqual(envelope);
      return { orderId, payload: record?.payload ?? '' };
    }
    const attempt = (payload: string, number = 1): DeliveryRequest => ({
      subscriber: 'payments',
      payload,
      attempt: number,
      maxAttempts: 8,
    });
    const seen = async (orderId: string) =>
      (
        await db
          .collection<{ _id: string; seen: number }>('payment_orders')
          .findOne({ _id: orderId })
      )?.seen ?? 0;

    setUpOnce(async () => {
      ({ client, appName } = await connectTest('inbox'));
      ({ client: producerClient } = await connectTest('inbox-producer'));
      db = testDatabase(client, 'inbox');
      producerDb = testDatabase(producerClient, 'inbox_producer');
      const plan = defineCollections('payments', [...eventsCollections, leasesCollection, effects]);
      await releaseSchema(db, plan, { clock, owner: 'test' });
      await releaseSchema(
        producerDb,
        defineCollections('commerce', [...eventsCollections, leasesCollection]),
        {
          clock,
          owner: 'test',
        },
      );
      // The fake clock's records pass their TTL by the wall clock: only this file takes them.
      await holdTtls(db);
      await holdTtls(producerDb);
    });

    afterEach(async () => {
      failing = undefined;
      await failPointOff(client);
    });

    afterAll(async () => {
      await Promise.all([endOpenTransactions(client), endOpenTransactions(producerClient)]);
      await db.dropDatabase();
      await producerDb.dropDatabase();
      await client.close();
      await producerClient.close();
    });

    it('AC-PLATFORM-3: the same event 3 times: the effect once and one processed_events record', async () => {
      const { orderId, payload } = await written();
      const taking = inbox();

      const answers = [];
      for (let time = 1; time <= 3; time += 1)
        answers.push(await taking.receive(attempt(payload, time)));

      expect(answers).toEqual(['delivered', 'delivered', 'delivered']);
      expect(await seen(orderId)).toBe(1);
      const eventId = (JSON.parse(payload) as { eventId: string }).eventId;
      expect(await db.collection(PROCESSED_EVENTS_COLLECTION).find({ eventId }).toArray()).toEqual([
        {
          _id: `${eventId}:payments`,
          eventId,
          subscriber: 'payments',
          type: 'commerce.order.placed',
          processedAt: clock.now(),
        },
      ]);
    });

    it('AC-PLATFORM-3: the same event 3 times at once (a redelivery while the first runs): the effect once', async () => {
      const { orderId, payload } = await written();
      const taking = inbox();

      const answers = await Promise.all(
        [1, 2, 3].map((time) => taking.receive(attempt(payload, time))),
      );

      expect(answers).toEqual(['delivered', 'delivered', 'delivered']);
      expect(await seen(orderId)).toBe(1);
      const eventId = (JSON.parse(payload) as { eventId: string }).eventId;
      expect(await db.collection(PROCESSED_EVENTS_COLLECTION).countDocuments({ eventId })).toBe(1);
    });

    it('AC-PLATFORM-5: the handler\'s own error is "failed": nothing of it stays, and it is tried again', async () => {
      const { orderId, payload } = await written();
      failing = new TypeError('The order is not in the copy yet.');

      expect(await inbox().receive(attempt(payload, 1))).toBe('failed');
      expect(await seen(orderId)).toBe(0);
      const eventId = (JSON.parse(payload) as { eventId: string }).eventId;
      expect(await db.collection(PROCESSED_EVENTS_COLLECTION).countDocuments({ eventId })).toBe(0);
      expect(await db.collection(DEAD_LETTERS_COLLECTION).countDocuments({ eventId })).toBe(0);
      expect(logger.lines.at(-1)?.message).toBe('A handler failed on an event.');

      failing = undefined;
      expect(await inbox().receive(attempt(payload, 2))).toBe('delivered');
      expect(await seen(orderId)).toBe(1);
    });

    it("AC-PLATFORM-5: on the last try the handler's error is a dead letter and an ops alert; taken later, it is dealt with", async () => {
      const { orderId, payload } = await written();
      const eventId = (JSON.parse(payload) as { eventId: string }).eventId;
      failing = new TypeError('The order is gone, mail a@b.co about it.');
      const alerts = alert.raised.length;

      expect(await inbox().receive(attempt(payload, 8))).toBe('dead');

      const letter = await db
        .collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION)
        .findOne({ eventId });
      expect(letter).toMatchObject({
        _id: `${eventId}:payments`,
        subscriber: 'payments',
        type: 'commerce.order.placed',
        producer: 'commerce',
        payload,
        attempts: 8,
        failedAt: clock.now(),
        resolvedAt: null,
        error: { type: 'TypeError' },
      });
      // The message is kept short and with its patterns masked (SR-077).
      expect(letter?.error.message).not.toContain('a@b.co');
      expect(alert.raised.slice(alerts)).toEqual([
        {
          kind: 'events.deadLetter',
          severity: 2,
          service: 'payments',
          message: 'payments could not take commerce.order.placed after 8 tries.',
          details: { eventId, type: 'commerce.order.placed', subscriber: 'payments' },
        },
      ]);

      // Tried again from the Master app: taken, and its dead letter is dealt with in that transaction.
      failing = undefined;
      clock.advance(60_000);
      expect(await inbox().receive(attempt(payload, 1))).toBe('delivered');
      expect(await seen(orderId)).toBe(1);
      expect(
        (await db.collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION).findOne({ eventId }))
          ?.resolvedAt,
      ).toEqual(clock.now());
    });

    it('the alert of dead letters is put right with the last open one of its subscriber and event type', async () => {
      await db.collection(DEAD_LETTERS_COLLECTION).deleteMany({});
      const letters = db.collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION);
      const first = await written();
      const second = await written();
      failing = new TypeError('The order is gone.');
      for (const { payload } of [first, second]) {
        expect(await inbox().receive(attempt(payload, 8))).toBe('dead');
      }
      // Open ones of another type, or of another subscriber, are other alerts.
      const [letter] = await letters.find({}).toArray();
      for (const [_id, change] of [
        ['other-type', { type: 'commerce.order.confirmed' }],
        ['other-subscriber', { subscriber: 'catalog' }],
      ] as const) {
        await letters.insertOne({ ...(letter as DeadLetterRecord), ...change, _id });
      }
      failing = undefined;
      const from = alert.raised.length;
      expect(await inbox().receive(attempt(first.payload))).toBe('delivered');
      expect(alert.raised).toHaveLength(from);

      const from2 = logger.lines.length;
      expect(await inbox().receive(attempt(second.payload))).toBe('delivered');
      const over = {
        kind: 'events.deadLetter',
        severity: 2,
        over: true,
        service: 'payments',
        message: 'payments took every commerce.order.placed after all.',
        details: { type: 'commerce.order.placed', subscriber: 'payments' },
      };
      expect(alert.raised.slice(from)).toEqual([over]);
      expect(logger.lines.slice(from2)).toEqual([]);

      // Taken again, and an event that never was a dead letter: nothing to put right.
      expect(await inbox().receive(attempt(second.payload))).toBe('delivered');
      expect(await inbox().receive(attempt((await written()).payload))).toBe('delivered');
      expect(alert.raised).toHaveLength(from + 1);
    });

    it('docs/ARCHITECTURE.md §10.2 rule 3: the look for one more open dead letter has its time, and reads one id', async () => {
      const { payload } = await written();
      failing = new TypeError('The order is gone.');
      expect(await inbox().receive(attempt(payload, 8))).toBe('dead');
      failing = undefined;
      const { client: watched, started } = await connectWatched('inbox-watched');
      try {
        const taking = createInbox({
          subscriber: 'payments',
          client: watched,
          db: watched.db(db.databaseName),
          clock,
          logger,
          alert,
          handlers: [onEvent(orderPlaced, () => Promise.resolve())],
        });
        expect(await taking.receive(attempt(payload))).toBe('delivered');
        const looks = started.filter((event) => event.commandName === 'find');
        expect(looks.map((event) => event.command)).toMatchObject([
          {
            find: DEAD_LETTERS_COLLECTION,
            filter: { resolvedAt: null, subscriber: 'payments', type: 'commerce.order.placed' },
            projection: { _id: 1 },
            limit: 1,
            maxTimeMS: QUERY_MAX_TIME_MS,
          },
        ]);
      } finally {
        await watched.close();
      }
    });

    it('a "put right" that cannot be told is a warning: the event is taken all the same', async () => {
      const { payload } = await written();
      failing = new TypeError('The order is gone.');
      expect(await inbox().receive(attempt(payload, 8))).toBe('dead');
      failing = undefined;
      const from = logger.lines.length;
      const down = createInbox({
        subscriber: 'payments',
        client,
        db,
        clock,
        logger,
        alert: () => Promise.reject(new Error('notify is out of reach')),
        handlers: [onEvent(orderPlaced, () => Promise.resolve())],
      });
      expect(await down.receive(attempt(payload))).toBe('delivered');
      expect(logger.lines.slice(from)).toEqual([
        {
          level: 'warn',
          message: 'An alert that is over could not be put right.',
          fields: {
            alert: 'events.deadLetter',
            type: 'commerce.order.placed',
            subscriber: 'payments',
            err: new Error('notify is out of reach'),
          },
        },
      ]);
    });

    it('AC-PLATFORM-5: a database out of reach is "unavailable", even on the last try: no dead letter, no count', async () => {
      const { orderId, payload } = await written();
      const eventId = (JSON.parse(payload) as { eventId: string }).eventId;
      // The subscriber's database runs out of time (as Neon or a cluster that stopped).
      await failCommands(client, appName, 50, {
        failCommands: ['find', 'insert', 'update'],
        errorCode: 50,
      });

      expect(await inbox().receive(attempt(payload, 8))).toBe('unavailable');

      await failPointOff(client);
      expect(await seen(orderId)).toBe(0);
      expect(await db.collection(DEAD_LETTERS_COLLECTION).countDocuments({ eventId })).toBe(0);
    });

    it('AC-PLATFORM-5: a dead letter that cannot be written is "unavailable", so the last try is not lost', async () => {
      const { payload } = await written();
      const eventId = (JSON.parse(payload) as { eventId: string }).eventId;
      failing = new TypeError('A bug.');
      // The first update is the handler's own, in its transaction; every one after it (the dead
      // letter's) finds the database out of time.
      await failPoint(client, appName, { skip: 1 }, { failCommands: ['update'], errorCode: 50 });

      expect(await inbox().receive(attempt(payload, 8))).toBe('unavailable');

      await failPointOff(client);
      expect(await db.collection(DEAD_LETTERS_COLLECTION).countDocuments({ eventId })).toBe(0);
    });

    it('AC-PLATFORM-5: a dead letter that cannot be written for another reason is an error, not a delivery', async () => {
      const { payload } = await written();
      failing = new TypeError('A bug.');
      // The dead letter's update is refused outright (a bad value), not for being down.
      await failPoint(client, appName, { skip: 1 }, { failCommands: ['update'], errorCode: 2 });

      // The database's own refusal goes up, for the dispatcher to count the try.
      await expect(inbox().receive(attempt(payload, 8))).rejects.toMatchObject({ code: 2 });
      await failPointOff(client);
    });

    describe('a database that answers but refuses the inbox its writes', () => {
      const refused: unknown[] = [];
      const taking = (withWord = true) =>
        createInbox({
          subscriber: 'payments',
          client,
          db,
          clock,
          logger,
          alert,
          handlers: [
            onEvent(orderPlaced, () =>
              failing === undefined ? Promise.resolve() : Promise.reject(failing),
            ),
          ],
          ...(withWord
            ? {
                onRefusedWrite: (thrown: unknown) => {
                  refused.push(thrown);
                },
              }
            : {}),
        });
      const lettersOf = (payload: string) =>
        db
          .collection(DEAD_LETTERS_COLLECTION)
          .countDocuments({ eventId: (JSON.parse(payload) as { eventId: string }).eventId });

      beforeEach(() => {
        refused.length = 0;
      });

      it.each([
        ['its record of the event', { failCommands: ['insert'], errorCode: 8000 }],
        ['the commit', { failCommands: ['commitTransaction'], errorCode: 2 }],
      ])(
        '%s: with a word of its own the subscriber is told, and no try counts, not even the last',
        async (_name, refusal) => {
          const { payload } = await written();
          await failCommands(client, appName, 50, refusal);

          expect(await taking().receive(attempt(payload, 1))).toBe('unavailable');
          expect(await taking().receive(attempt(payload, 8))).toBe('unavailable');
          expect(refused).toEqual([
            expect.objectContaining({ code: refusal.errorCode }),
            expect.objectContaining({ code: refusal.errorCode }),
          ]);
          // Without one, as it was: the try counts.
          expect(await taking(false).receive(attempt(payload, 1))).toBe('failed');
          expect(refused).toHaveLength(2);

          await failPointOff(client);
          expect(await lettersOf(payload)).toBe(0);
          expect(await taking().receive(attempt(payload, 8))).toBe('delivered');
        },
      );

      it("the dead letter: the subscriber is told, and the try does not count; the handler's own error is still its own", async () => {
        const { payload } = await written();
        failing = new TypeError('A bug.');
        expect(await taking().receive(attempt(payload, 1))).toBe('failed');
        await failCommands(client, appName, 50, { failCommands: ['update'], errorCode: 8000 });

        expect(await taking().receive(attempt(payload, 8))).toBe('unavailable');
        expect(refused).toEqual([expect.objectContaining({ code: 8000 })]);

        await failPointOff(client);
        expect(await taking().receive(attempt(payload, 8))).toBe('dead');
        expect(refused).toHaveLength(1);
      });
    });

    it('AC-PLATFORM-5: an alert that cannot be raised is logged; the dead letter stays', async () => {
      const { payload } = await written();
      const eventId = (JSON.parse(payload) as { eventId: string }).eventId;
      failing = new TypeError('A bug.');
      const taking = createInbox({
        subscriber: 'payments',
        client,
        db,
        clock,
        logger,
        alert: () => Promise.reject(new Error('The push service is down.')),
        handlers: [onEvent(orderPlaced, () => Promise.reject(new TypeError('A bug.')))],
      });

      expect(await taking.receive(attempt(payload, 8))).toBe('dead');
      expect(await db.collection(DEAD_LETTERS_COLLECTION).countDocuments({ eventId })).toBe(1);
      expect(logger.lines.at(-1)).toMatchObject({
        level: 'error',
        fields: { eventId, type: 'commerce.order.placed', subscriber: 'payments' },
        message: 'The alert of a dead letter could not be raised.',
      });
      expect(logger.lines.at(-1)?.fields['err']).toEqual(new Error('The push service is down.'));
    });

    it('AC-PLATFORM-5: a dead letter keeps the code of the error, and the log says each step', async () => {
      const { payload } = await written();
      const eventId = (JSON.parse(payload) as { eventId: string }).eventId;
      failing = Object.assign(new TypeError('The template is not there.'), {
        code: 'E_NO_TEMPLATE',
      });
      const before = logger.lines.length;

      expect(await inbox().receive(attempt(payload, 8))).toBe('dead');

      const letter = await db
        .collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION)
        .findOne({ eventId });
      expect(letter?.error).toMatchObject({ type: 'TypeError', code: 'E_NO_TEMPLATE' });
      const details = { eventId, type: 'commerce.order.placed', subscriber: 'payments' };
      expect(logger.lines.slice(before)).toEqual([
        {
          level: 'warn',
          fields: { ...details, attempt: 8, err: failing },
          message: 'A handler failed on an event.',
        },
        {
          level: 'error',
          fields: { ...details, err: failing },
          message: 'An event went to the dead letters.',
        },
      ]);
    });

    it('AC-PLATFORM-5: a dead letter is dealt with only when its event is taken, in that transaction', async () => {
      const { payload } = await written();
      const eventId = (JSON.parse(payload) as { eventId: string }).eventId;
      const letters = db.collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION);
      failing = new TypeError('A bug.');
      expect(await inbox().receive(attempt(payload, 8))).toBe('dead');
      failing = undefined;
      const others = await letters.find({ _id: { $ne: `${eventId}:payments` } }).toArray();

      // The commit of the try fails: the letter stays as it was.
      await failCommands(client, appName, 1, { failCommands: ['commitTransaction'], errorCode: 2 });
      expect(await inbox().receive(attempt(payload, 1))).toBe('failed');
      await failPointOff(client);
      expect((await letters.findOne({ _id: `${eventId}:payments` }))?.resolvedAt).toBeNull();

      clock.advance(60_000);
      expect(await inbox().receive(attempt(payload, 2))).toBe('delivered');
      expect((await letters.findOne({ _id: `${eventId}:payments` }))?.resolvedAt).toEqual(
        clock.now(),
      );
      // The other letters are as they were.
      expect(others.length).toBeGreaterThan(0);
      expect(await letters.find({ _id: { $ne: `${eventId}:payments` } }).toArray()).toEqual(others);
    });

    it('AC-PLATFORM-3: an event of 16 KB exactly is taken', async () => {
      const sized = async (padding: number) =>
        withTransaction(
          producerClient,
          (session) =>
            outbox.append(producerDb, session, orderPlaced, {
              ...aboutOrder(newId(), 1),
              data: { orderId: 'p'.repeat(padding), lines: 1 },
            }),
          { clock },
        ).then(async (envelope) => {
          const record = await producerDb
            .collection<OutboxRecord>(OUTBOX_COLLECTION)
            .findOne({ _id: ObjectId.createFromHexString(envelope.eventId) });
          return record?.payload ?? '';
        });
      const first = await sized(1);
      const payload = await sized(1 + EVENT_MAX_BYTES - Buffer.byteLength(first));

      expect(Buffer.byteLength(payload)).toBe(EVENT_MAX_BYTES);
      expect(await inbox().receive(attempt(payload))).toBe('delivered');
    });

    it('SR-071: the database takes a processed record and a dead letter only of their shapes', async () => {
      const processedOk = () => ({
        _id: `${newId()}:payments`,
        eventId: newId(),
        subscriber: 'payments',
        type: 'commerce.order.placed',
        processedAt: clock.now(),
      });
      const processed = db.collection(PROCESSED_EVENTS_COLLECTION);
      await processed.insertOne(processedOk() as Document);
      const wrongProcessed: Record<string, unknown> = {
        _id: 7,
        eventId: 7,
        subscriber: 7,
        type: 7,
        processedAt: '2026-11-27',
      };
      for (const [field, value] of Object.entries(wrongProcessed)) {
        await expect(
          processed.insertOne({ ...processedOk(), [field]: value } as Document),
          `processed.${field}`,
        ).rejects.toMatchObject({ code: 121 });
      }
      const letterOk = () => ({
        _id: `${newId()}:payments`,
        eventId: newId(),
        subscriber: 'payments',
        type: 'commerce.order.placed',
        producer: 'commerce',
        payload: '{}',
        error: { type: 'TypeError', message: 'A bug.' },
        attempts: 8,
        failedAt: clock.now(),
        resolvedAt: null,
      });
      const letters = db.collection(DEAD_LETTERS_COLLECTION);
      await letters.insertOne(letterOk() as Document);
      const wrongLetter: Record<string, unknown> = {
        _id: 7,
        eventId: 7,
        subscriber: 7,
        type: 7,
        payload: 7,
        attempts: 0,
        failedAt: '2026-11-27',
        resolvedAt: 'never',
      };
      for (const [field, value] of Object.entries(wrongLetter)) {
        await expect(
          letters.insertOne({ ...letterOk(), [field]: value } as Document),
          `dead_letters.${field}`,
        ).rejects.toMatchObject({ code: 121 });
      }
    });

    it('AC-PLATFORM-3: an event that no handler takes, or that does not match its contract, is failed (dead on the last try)', async () => {
      const taking = inbox();
      const { payload } = await written();
      const other = JSON.stringify({ ...JSON.parse(payload), type: 'commerce.order.confirmed' });

      expect(await taking.receive(attempt(other, 1))).toBe('failed');
      expect(await taking.receive(attempt('not json', 1))).toBe('failed');
      expect(await taking.receive(attempt('{"type":1}', 1))).toBe('failed');
      expect(await taking.receive(attempt('"text"', 1))).toBe('failed');

      const broken = JSON.stringify({ ...JSON.parse(payload), data: { orderId: 7 } });
      expect(await taking.receive(attempt(broken, 1))).toBe('failed');
      expect(await taking.receive(attempt(broken, 8))).toBe('dead');
      const eventId = (JSON.parse(payload) as { eventId: string }).eventId;
      expect(
        (await db.collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION).findOne({ eventId }))?.error
          .type,
      ).toBe('ZodError');
    });

    it('AC-PLATFORM-5: an event that no handler takes is a dead letter and an ops alert on its last try, so it is seen', async () => {
      const { payload } = await written();
      const eventId = (JSON.parse(payload) as { eventId: string }).eventId;
      const other = JSON.stringify({ ...JSON.parse(payload), version: 2 });
      const alerts = alert.raised.length;
      const taking = inbox();

      expect(await taking.receive(attempt(other, 7))).toBe('failed');
      expect(
        await db.collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION).findOne({ eventId }),
      ).toBeNull();
      expect(await taking.receive(attempt(other, 8))).toBe('dead');

      expect(
        await db.collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION).findOne({ eventId }),
      ).toMatchObject({
        _id: `${eventId}:payments`,
        type: 'commerce.order.placed',
        producer: 'commerce',
        payload: other,
        attempts: 8,
        resolvedAt: null,
        error: { type: 'RangeError', message: 'No handler takes commerce.order.placed@2.' },
      });
      expect(alert.raised.slice(alerts)).toEqual([
        {
          kind: 'events.deadLetter',
          severity: 2,
          service: 'payments',
          message: 'payments could not take commerce.order.placed after 8 tries.',
          details: { eventId, type: 'commerce.order.placed', subscriber: 'payments' },
        },
      ]);
      expect(logger.lines.at(-2)).toMatchObject({
        level: 'error',
        fields: { subscriber: 'payments', type: 'commerce.order.placed', version: 2 },
        message: 'An event came that no handler takes.',
      });
    });

    it('SR-071: two handlers of one event and version are refused at boot; a wrong subscriber name too', () => {
      const handle = () => Promise.resolve();
      expect(() =>
        createInbox({
          subscriber: 'payments',
          client,
          db,
          clock,
          logger,
          alert,
          handlers: [onEvent(orderPlaced, handle), onEvent(orderPlaced, handle)],
        }),
      ).toThrow('payments has two handlers of commerce.order.placed@1.');
      expect(() =>
        createInbox({ subscriber: 'shop', client, db, clock, logger, alert, handlers: [] }),
      ).toThrow(RangeError);
      const taking = createInbox({
        subscriber: 'payments',
        client,
        db,
        clock,
        logger,
        alert,
        handlers: [onEvent(orderPlaced, handle), onEvent(orderConfirmed, handle)],
      });
      expect([...taking.takes].sort()).toEqual([
        'commerce.order.confirmed@1',
        'commerce.order.placed@1',
      ]);
    });
  },
);
