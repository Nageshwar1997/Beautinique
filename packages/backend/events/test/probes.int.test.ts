import {
  defineCollections,
  leasesCollection,
  QUERY_MAX_TIME_MS,
  queryPlanProblems,
  releaseSchema,
} from '@beautinique/backend-mongo';
import { ObjectId, type Db, type Document, type MongoClient } from 'mongodb';
import { afterAll, describe, expect, it } from 'vitest';

import { eventsCollections } from '../src/collections.ts';
import { DEAD_LETTERS_COLLECTION, openDeadLetters, type DeadLetterRecord } from '../src/inbox.ts';
import {
  OUTBOX_COLLECTION,
  outboxAgeSeconds,
  type Delivery,
  type OutboxRecord,
} from '../src/outbox.ts';
import { clockAt } from './utils/fixtures.ts';
import { setUpOnce } from './utils/hooks.ts';
import {
  connectTest,
  connectWatched,
  holdTtls,
  integrationRuns,
  MONGO_PORT,
  testDatabase,
} from './utils/mongo.ts';

const runs = await integrationRuns('probes.int.test.ts', [MONGO_PORT]);

describe.skipIf(!runs)(
  "the outbox's and the dead letters' part of the ops snapshot on the real MongoDB (D-494)",
  () => {
    let client: MongoClient;
    let db: Db;
    const clock = clockAt();
    const now = clock.now();
    const secondsAgo = (seconds: number) => new Date(now.getTime() - seconds * 1000);

    setUpOnce(async () => {
      ({ client } = await connectTest('probes'));
      db = testDatabase(client, 'probes');
      await releaseSchema(
        db,
        defineCollections('commerce', [...eventsCollections, leasesCollection]),
        { clock, owner: 'test' },
      );
      // The fake clock's records pass their TTL by the wall clock: only this file takes them.
      await holdTtls(db);
    });

    afterAll(async () => {
      await db.dropDatabase();
      await client.close();
    });

    const delivery = (status: Delivery['status'], nextAttemptAt: Date | null): Delivery => ({
      subscriber: 'payments',
      status,
      attempts: status === 'dead' ? 8 : 1,
      nextAttemptAt,
      deliveredAt: status === 'delivered' ? now : null,
      lastError: null,
    });
    const event = (occurredAt: Date, deliveries: Delivery[]): OutboxRecord => {
      const pending = deliveries.filter((one) => one.status === 'pending');
      return {
        _id: new ObjectId(),
        type: 'commerce.order.placed',
        producer: 'commerce',
        aggregateKey: `order:${new ObjectId().toHexString()}`,
        aggregateVersion: 1,
        occurredAt,
        payload: '{}',
        deliveries,
        pendingCount: pending.length,
        nextAttemptAt: pending[0]?.nextAttemptAt ?? null,
        doneAt: deliveries.every((one) => one.status === 'delivered') ? occurredAt : null,
      };
    };

    it('AC-LOGS-4: the age of the outbox is that of its oldest event with a pending delivery, in whole seconds', async () => {
      const records = db.collection<OutboxRecord>(OUTBOX_COLLECTION);
      expect(await outboxAgeSeconds(db, now)).toBe(0);

      // Written newest first: the index's order finds the oldest, not the order of the writes.
      await records.insertMany([
        event(secondsAgo(30), [delivery('pending', now)]),
        event(secondsAgo(95.5), [delivery('pending', secondsAgo(-60))]),
        event(secondsAgo(600), [delivery('delivered', null)]),
        event(secondsAgo(400), [delivery('dead', null)]),
      ]);

      // One that waits for its next try is still pending; a delivered or a dead one is not.
      expect(await outboxAgeSeconds(db, now)).toBe(95);
      // A clock behind the event's (another instance's) is an age of 0, never below.
      expect(await outboxAgeSeconds(db, secondsAgo(100))).toBe(0);

      const { client: watched, started } = await connectWatched('probes-outbox');
      try {
        expect(await outboxAgeSeconds(watched.db(db.databaseName), now)).toBe(95);
        expect(started.find((one) => one.commandName === 'find')?.command).toMatchObject({
          filter: { pendingCount: { $gt: 0 } },
          // The driver sends the sort as a map, in its order.
          sort: new Map([['occurredAt', 1]]),
          projection: { occurredAt: 1 },
          limit: 1,
          maxTimeMS: QUERY_MAX_TIME_MS,
        });
      } finally {
        await watched.close();
      }
    });

    it('RT-24: the age of the outbox reads its partial index, on a big outbox (CR-40)', async () => {
      const records = db.collection<OutboxRecord>(OUTBOX_COLLECTION);
      await records.insertMany(
        Array.from({ length: 10_000 }, (_, index) =>
          event(secondsAgo(index), [delivery(index % 3 === 0 ? 'pending' : 'delivered', now)]),
        ),
      );

      expect(
        await queryPlanProblems(db.collection(OUTBOX_COLLECTION), {
          name: 'outbox age',
          filter: { pendingCount: { $gt: 0 } },
          sort: { occurredAt: 1 },
          projection: { occurredAt: 1 },
          limit: 1,
        }),
      ).toEqual([]);
      const indexes = (await records.listIndexes().toArray()) as Document[];
      expect(indexes.find((index) => index['name'] === 'occurredAt_pending')).toMatchObject({
        key: { occurredAt: 1 },
        partialFilterExpression: { pendingCount: { $gt: 0 } },
      });
    });

    it('AC-LOGS-4: the dead letters of the snapshot are the ones not dealt with yet, from their index', async () => {
      const letters = db.collection<DeadLetterRecord>(DEAD_LETTERS_COLLECTION);
      const letter = (resolvedAt: Date | null): DeadLetterRecord => ({
        _id: `${new ObjectId().toHexString()}:payments`,
        eventId: new ObjectId().toHexString(),
        subscriber: 'payments',
        type: 'commerce.order.placed',
        producer: 'commerce',
        payload: '{}',
        error: { type: 'TypeError', message: 'The handler failed.' },
        attempts: 8,
        failedAt: now,
        resolvedAt,
      });
      expect(await openDeadLetters(db)).toBe(0);

      await letters.insertMany([
        letter(null),
        letter(null),
        ...Array.from({ length: 2_000 }, () => letter(now)),
      ]);

      expect(await openDeadLetters(db)).toBe(2);
      expect(
        await queryPlanProblems(db.collection(DEAD_LETTERS_COLLECTION), {
          name: 'open dead letters',
          filter: { resolvedAt: null },
        }),
      ).toEqual([]);
      const { client: watched, started } = await connectWatched('probes-dead-letters');
      try {
        expect(await openDeadLetters(watched.db(db.databaseName))).toBe(2);
        const count = started.find((one) => one.commandName === 'aggregate')?.command;
        const pipeline = count?.['pipeline'] as Document[] | undefined;
        expect(count?.['maxTimeMS']).toBe(QUERY_MAX_TIME_MS);
        expect(pipeline?.[0]).toEqual({ $match: { resolvedAt: null } });
      } finally {
        await watched.close();
      }
    });
  },
);
