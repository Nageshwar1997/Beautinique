import type { IdempotencyId } from '@beautinique/backend-server-kit';
import { MongoServerError, type Db } from 'mongodb';
import { describe, expect, it } from 'vitest';

import { createMongoIdempotencyStore, type IdempotencyRecord } from '../src/idempotency.ts';

const NOW = new Date('2026-11-26T10:00:00.000Z');
const id: IdempotencyId = { caller: 'acc-1', routeId: 'commerce.order.place', key: 'key-1' };
const claim = { fingerprint: 'f1', leaseUntil: new Date(NOW.getTime() + 30_000) };
const duplicate = () => new MongoServerError({ errmsg: 'E11000 duplicate key', code: 11000 });

// The race of `begin` that a real database gives only by chance: the upsert finds the key taken,
// and the read after it finds each of `reads` in turn (the record gone, or out of its time).
function racingDb(reads: (Partial<IdempotencyRecord> | null)[], upserts: ('taken' | 'ok')[]) {
  const calls = { upserts: 0, reads: 0 };
  const collection = {
    updateOne: () => {
      calls.upserts += 1;
      return (upserts.shift() ?? 'taken') === 'taken'
        ? Promise.reject(duplicate())
        : Promise.resolve({});
    },
    findOne: () => {
      calls.reads += 1;
      return Promise.resolve(reads.shift() ?? null);
    },
  };
  return { db: { collection: () => collection } as unknown as Db, calls };
}

describe('the idempotency store, when the record changes under begin', () => {
  it('SR-045: a record that is gone by the time it is read is begun again, a few times at most', async () => {
    const { db, calls } = racingDb([null, null, null], ['taken', 'taken', 'taken']);

    await expect(createMongoIdempotencyStore(db).begin(id, claim, NOW)).rejects.toThrow(
      new Error('The idempotency record kept changing while the request began.'),
    );
    expect(calls).toEqual({ upserts: 3, reads: 3 });
  });

  it('SR-045: the next try starts it, once the record that was in the way is gone', async () => {
    const { db, calls } = racingDb([null], ['taken', 'ok']);

    expect(await createMongoIdempotencyStore(db).begin(id, claim, NOW)).toEqual({
      kind: 'started',
    });
    expect(calls).toEqual({ upserts: 2, reads: 1 });
  });

  it('SR-045: a record whose time ends at now, or before, is not in force: it is begun again', async () => {
    const out = { fingerprint: 'f2', response: null, leaseUntil: NOW };
    const { db, calls } = racingDb(
      [
        { ...out, expiresAt: NOW },
        { ...out, expiresAt: new Date(NOW.getTime() - 1) },
      ],
      ['taken', 'taken', 'ok'],
    );

    expect(await createMongoIdempotencyStore(db).begin(id, claim, NOW)).toEqual({
      kind: 'started',
    });
    expect(calls).toEqual({ upserts: 3, reads: 2 });
  });
});
