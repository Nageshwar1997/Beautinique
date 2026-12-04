import { MongoServerError, type Db } from 'mongodb';
import { describe, expect, test } from 'vitest';

import { createAuditAnchors } from '../src/anchors.ts';

const anchor = { day: '2026-11-30', hash: 'a'.repeat(64), count: 4 };
const at = new Date('2026-12-01T18:40:00.000Z');

// A database whose one collection fails its insert with `failure`, and finds `kept`.
const dbFailing = (failure: Error, kept: object | null = null): Db =>
  ({
    collection: () => ({
      insertOne: () => Promise.reject(failure),
      findOne: () => Promise.resolve(kept),
    }),
  }) as unknown as Db;

const serverError = (code: number): MongoServerError =>
  new MongoServerError({ message: 'failed', code });

describe('the audit anchors (D-486 rule 8)', () => {
  test('an insert that fails for another reason goes up as it is', async () => {
    const down = new Error('connection closed');
    await expect(createAuditAnchors(dbFailing(down)).anchor(anchor, at)).rejects.toBe(down);

    const refused = serverError(13);
    await expect(createAuditAnchors(dbFailing(refused)).anchor(anchor, at)).rejects.toBe(refused);
  });

  test('a duplicate of a day that is gone again is a conflict, not the same anchor', async () => {
    await expect(
      createAuditAnchors(dbFailing(serverError(11000))).anchor(anchor, at),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  test('a duplicate with the same hash and count is the same anchor', async () => {
    await expect(
      createAuditAnchors(dbFailing(serverError(11000), anchor)).anchor(anchor, at),
    ).resolves.toBeUndefined();
  });
});
