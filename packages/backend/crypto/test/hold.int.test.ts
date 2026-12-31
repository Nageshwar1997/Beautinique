import { createOutbox, OUTBOX_COLLECTION, outboxCollection } from '@beautinique/backend-events';
import {
  defineCollection,
  defineCollections,
  leasesCollection,
  releaseSchema,
  withTransaction,
} from '@beautinique/backend-mongo';
import { createFakeClock } from '@beautinique/shared-clock';
import { defineEvent } from '@beautinique/shared-contracts';
import { BSON, ObjectId, type Db, type Document, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { string } from 'zod';

import { createBlindIndex } from '../src/blind-index.ts';
import { generateSealingKeyPair, openSealed, parseOpeningKey } from '../src/break-glass.ts';
import { createFieldCipher } from '../src/field-cipher.ts';
import { createHold, SEALED_RECORDS_COLLECTION, sealedRecordsCollection } from '../src/mongo.ts';
import { createSealer, parseSealingKey } from '../src/sealing.ts';
import { keyringOf } from './utils/keys.ts';
import {
  connectTest,
  endOpenTransactions,
  HELD_TTL_SECONDS,
  holdTtls,
  integrationRuns,
  testDatabase,
} from './utils/mongo.ts';

const runs = await integrationRuns('hold.int.test.ts');

const NOW = new Date('2026-11-27T06:00:00.000Z');
const ERASE_AT = new Date('2027-05-26T06:00:00.000Z');

const users = defineCollection({
  name: 'users',
  retention: 'account',
  indexes: [{ name: 'panIndex', key: { panIndex: 1 } }],
  expiry: { never: 'A test collection.' },
  accountDelete: { none: 'A test collection.' },
});

const userErased = defineEvent({
  type: 'identity.user.erased',
  version: 1,
  description: 'A user was erased.',
  data: { userId: string('userId is required.') },
});

// Personal data as it looks in the product: none of it may be in the database in the clear.
const PAN = 'ABCPE1234F';
const NAME = 'Asha Verma';
const PHONE = '+919876543210';
// Looked for as they are: a short pattern could turn up by chance in random base64url.
const PLAINTEXT = [PAN, NAME, PHONE.slice(3)];

describe.skipIf(!runs)('held copies and encrypted fields on the real MongoDB', () => {
  let client: MongoClient;
  let db: Db;
  let releasedTtls: Record<string, number> = {};
  const clock = createFakeClock(NOW);
  const outbox = createOutbox({
    service: 'identity',
    subscriptions: { 'identity.user.erased': ['commerce'] },
    clock,
  });
  let pair: ReturnType<typeof generateSealingKeyPair>;
  let hold: ReturnType<typeof createHold>;
  let cipher: ReturnType<typeof createFieldCipher>;
  let blind: ReturnType<typeof createBlindIndex>;
  // The collections, the keys and the code of this package, made for each test, not while the file
  // is collected or in a `beforeAll`: a change that makes them throw then fails the test
  // (docs/LESSONS.md §6). The schema is released once; for the next tests it is the same.
  beforeEach(async () => {
    const collections = defineCollections('identity', [
      // Only what the erase writes: the laptop's MongoDB is shared by the tests of every package.
      outboxCollection,
      leasesCollection,
      sealedRecordsCollection,
      users,
    ]);
    const released = await releaseSchema(db, collections, { clock, owner: 'test' });
    // A held copy goes at its eraseAt by the wall clock: only a test takes this file's copies. Held
    // once, when the release ran, so that the TTLs kept are the release's.
    if (released.kind === 'ran') releasedTtls = await holdTtls(db);
    pair = generateSealingKeyPair('h1');
    const sealer = createSealer({
      service: 'identity',
      key: parseSealingKey(pair.publicKey, 'IDENTITY_HOLD_KEY'),
    });
    hold = createHold({ sealer, collections, clock });
    cipher = createFieldCipher({
      service: 'identity',
      keys: keyringOf('IDENTITY_FIELD_KEYS', 'k1'),
    });
    blind = createBlindIndex({
      service: 'identity',
      keys: keyringOf('IDENTITY_BLIND_KEYS', 'k1'),
    });
  });
  const panAt = (recordId: string) => ({ collection: 'users', field: 'pan', recordId });

  /** A user with an encrypted PAN and its blind index, a name and a phone. */
  async function newUser(): Promise<string> {
    const id = new ObjectId();
    const recordId = id.toHexString();
    await db.collection('users').insertOne({
      _id: id,
      status: 'active',
      name: NAME,
      phone: PHONE,
      pan: cipher.encrypt(PAN, panAt(recordId)),
      panIndex: blind.indexOf(PAN, { collection: 'users', field: 'pan' }),
    });
    return recordId;
  }

  /** The erase: the fields go, their sealed copy and the event are written, in one transaction. */
  function erase(recordId: string, fail = false) {
    const _id = ObjectId.createFromHexString(recordId);
    return withTransaction(
      client,
      async (session) => {
        const user = await db.collection('users').findOne({ _id }, { session });
        await db
          .collection('users')
          .updateOne(
            { _id },
            { $unset: { name: '', phone: '' }, $set: { status: 'erased' } },
            { session },
          );
        await hold.hold(db, session, {
          collection: 'users',
          recordId,
          accountId: _id,
          fields: { name: user?.['name'], phone: user?.['phone'] },
          eraseAt: ERASE_AT,
        });
        await outbox.append(db, session, userErased, {
          aggregate: { type: 'user', id: recordId, version: 1 },
          actor: { type: 'system', id: 'test' },
          correlationId: `corr-${recordId}`,
          causationId: `cause-${recordId}`,
          data: { userId: recordId },
        });
        if (fail) throw new TypeError('The erase stopped half way.');
      },
      { clock },
    );
  }

  beforeAll(async () => {
    client = await connectTest('crypto');
    db = testDatabase(client, 'crypto');
  });

  afterAll(async () => {
    await endOpenTransactions(client);
    await db.dropDatabase();
    await client.close();
  });

  it('AC-PLATFORM-11: an erase takes the fields out, and writes their sealed copy and its event, in one transaction', async () => {
    const recordId = await newUser();

    await erase(recordId);

    const user = await db
      .collection('users')
      .findOne({ _id: ObjectId.createFromHexString(recordId) });
    expect(user).not.toHaveProperty('name');
    expect(user).not.toHaveProperty('phone');
    expect(user?.['status']).toBe('erased');
    const copy = await db
      .collection(SEALED_RECORDS_COLLECTION)
      .findOne({ collection: 'users', recordId });
    expect(copy).toMatchObject({ keyId: 'h1', sealedAt: NOW, eraseAt: ERASE_AT });
    expect(
      openSealed(copy?.['sealed'] as string, parseOpeningKey(pair.privateKey), {
        service: 'identity',
        collection: 'users',
        recordId,
      }),
    ).toEqual({ name: NAME, phone: PHONE });
    expect(
      await db.collection(OUTBOX_COLLECTION).countDocuments({ aggregateKey: `user:${recordId}` }),
    ).toBe(1);
  });

  it('AC-PLATFORM-11: an erase that does not commit leaves the fields, and neither a copy nor an event', async () => {
    const recordId = await newUser();

    await expect(erase(recordId, true)).rejects.toThrow('The erase stopped half way.');

    const user = await db
      .collection('users')
      .findOne({ _id: ObjectId.createFromHexString(recordId) });
    expect(user).toMatchObject({ name: NAME, phone: PHONE, status: 'active' });
    expect(await db.collection(SEALED_RECORDS_COLLECTION).countDocuments({ recordId })).toBe(0);
    expect(
      await db.collection(OUTBOX_COLLECTION).countDocuments({ aggregateKey: `user:${recordId}` }),
    ).toBe(0);
  });

  describe('holdFound: every record that a filter finds', () => {
    const inOne = <T>(work: Parameters<typeof withTransaction<T>>[1]) =>
      withTransaction(client, work, { clock });
    const copiesOf = (accountId: ObjectId) =>
      db.collection(SEALED_RECORDS_COLLECTION).find({ accountId }).sort({ _id: 1 }).toArray();
    const openedOf = (copy: Document) =>
      openSealed(copy['sealed'] as string, parseOpeningKey(pair.privateKey), {
        service: 'identity',
        collection: 'users',
        recordId: copy['recordId'] as string,
      });

    it('AC-PLATFORM-11: a copy of each, with all its fields but its id and those left out', async () => {
      const accountId = new ObjectId();
      const since = new Date('2026-11-01T00:00:00.000Z');
      const named = `text-${accountId.toHexString()}`;
      const made = new ObjectId();
      await db
        .collection<{ _id: ObjectId | string; [field: string]: unknown }>('users')
        .insertMany([
          { _id: made, owner: accountId, name: NAME, since, auth: 'secret-1' },
          { _id: named, owner: accountId, name: 'Meena', auth: 'secret-2' },
          { _id: new ObjectId(), owner: new ObjectId(), name: 'Another' },
        ]);
      const wrote = await inOne((session) =>
        hold.holdFound(db, session, {
          collection: 'users',
          filter: { owner: accountId },
          accountId,
          leaveOut: ['auth'],
          eraseAt: ERASE_AT,
        }),
      );
      expect(wrote).toBe(2);
      const copies = await copiesOf(accountId);
      expect(copies.map(({ recordId }) => recordId as string).toSorted()).toEqual(
        [made.toHexString(), named].toSorted(),
      );
      for (const copy of copies) {
        expect(copy).toMatchObject({
          collection: 'users',
          keyId: 'h1',
          sealedAt: NOW,
          eraseAt: ERASE_AT,
        });
      }
      const owner = accountId.toHexString();
      expect(copies.map(openedOf)).toEqual([
        { owner, name: NAME, since: since.toISOString() },
        { owner, name: 'Meena' },
      ]);
      // The records are the erase's to delete.
      expect(await db.collection('users').countDocuments({ owner: accountId })).toBe(2);
    });

    it('nothing found is no copy; one with no account is held without it', async () => {
      const id = new ObjectId();
      const input = { collection: 'users', filter: { _id: id }, eraseAt: ERASE_AT };
      expect(await inOne((session) => hold.holdFound(db, session, input))).toBe(0);
      await db.collection('users').insertOne({ _id: id, name: NAME });
      expect(await inOne((session) => hold.holdFound(db, session, input))).toBe(1);
      const copy = await db
        .collection(SEALED_RECORDS_COLLECTION)
        .findOne({ recordId: id.toHexString() });
      expect(copy).not.toBeNull();
      expect(copy).not.toHaveProperty('accountId');
    });

    it('AC-PLATFORM-11: it reads and writes in the transaction: what is undone leaves no copy', async () => {
      const id = new ObjectId();
      let wrote = 0;
      await expect(
        inOne(async (session) => {
          await db.collection('users').insertOne({ _id: id, name: NAME }, { session });
          const input = { collection: 'users', filter: { _id: id }, eraseAt: ERASE_AT };
          wrote = await hold.holdFound(db, session, input);
          throw new Error('The erase stopped.');
        }),
      ).rejects.toThrow('The erase stopped.');
      expect(wrote).toBe(1);
      const copies = db.collection(SEALED_RECORDS_COLLECTION);
      expect(await copies.countDocuments({ recordId: id.toHexString() })).toBe(0);
    });

    it('it says no as one copy does: outside a transaction, of another collection, with a time that is over', async () => {
      const input = { collection: 'users', filter: {}, eraseAt: ERASE_AT };
      const session = client.startSession();
      await expect(hold.holdFound(db, session, input)).rejects.toThrow(
        'must be written in the transaction of its erase',
      );
      await session.endSession();
      await expect(
        inOne((open) => hold.holdFound(db, open, { ...input, collection: 'leases' })),
      ).rejects.toThrow('is of the tech class');
      await expect(
        inOne((open) => hold.holdFound(db, open, { ...input, collection: 'nothing' })),
      ).rejects.toThrow('is not a collection of identity that is held');
      await expect(
        inOne((open) => hold.holdFound(db, open, { ...input, eraseAt: NOW })),
      ).rejects.toThrow('must be a date after now');
    });
  });

  it('AC-PLATFORM-10: an encrypted value copied to another record in the database does not open, and its index finds it', async () => {
    const a = await newUser();
    const b = await newUser();
    const recordA = await db.collection('users').findOne({ _id: ObjectId.createFromHexString(a) });
    await db
      .collection('users')
      .updateOne({ _id: ObjectId.createFromHexString(b) }, { $set: { pan: recordA?.['pan'] } });
    const recordB = await db.collection('users').findOne({ _id: ObjectId.createFromHexString(b) });

    expect(cipher.decrypt(recordA?.['pan'] as string, panAt(a))).toBe(PAN);
    expect(() => cipher.decrypt(recordB?.['pan'] as string, panAt(b))).toThrow(
      'Could not open identity.users.pan',
    );
    // Every user of this file has the same PAN: only these two are counted.
    const found = await db.collection('users').countDocuments({
      _id: { $in: [a, b].map((id) => ObjectId.createFromHexString(id)) },
      panIndex: { $in: blind.lookupValues(PAN, { collection: 'users', field: 'pan' }) },
    });
    expect(found).toBe(2);
  });

  it('AC-PLATFORM-10: after the erases, no personal data is anywhere in the database in the clear', async () => {
    const erased = await newUser();
    await erase(erased);
    // The users not erased still hold a name and a phone in the clear by design; the PAN is
    // never in the clear, in any collection.
    for (const { name } of await db.listCollections().toArray()) {
      for (const doc of await db.collection(name).find().toArray()) {
        const text = BSON.EJSON.stringify(doc);
        expect(text).not.toContain(PAN);
        if (name !== 'users' || doc['status'] === 'erased') {
          for (const plain of PLAINTEXT) expect(text).not.toContain(plain);
        }
      }
    }
  });

  it('SR-097: the database takes a held copy only in its sealed form, and removes it at its eraseAt', async () => {
    await expect(
      db.collection(SEALED_RECORDS_COLLECTION).insertOne({
        collection: 'users',
        recordId: 'x1',
        keyId: 'h1',
        sealed: `{"name":"${NAME}"}`,
        sealedAt: NOW,
        eraseAt: ERASE_AT,
      }),
    ).rejects.toThrow(/validation/i);
    const indexes = await db.collection(SEALED_RECORDS_COLLECTION).listIndexes().toArray();
    expect(indexes).toContainEqual(
      expect.objectContaining({
        name: 'eraseAt_ttl',
        key: { eraseAt: 1 },
        expireAfterSeconds: HELD_TTL_SECONDS,
      }),
    );
    expect(releasedTtls[`${SEALED_RECORDS_COLLECTION}.eraseAt_ttl`]).toBe(0);
  });

  it('SR-097: the database takes each field of a held copy only of its type, needs each but the account, and indexes only the copies with an account', async () => {
    const copies = db.collection(SEALED_RECORDS_COLLECTION);
    const good = () => ({
      _id: new ObjectId(),
      collection: 'users',
      recordId: 'x2',
      accountId: new ObjectId(),
      keyId: 'h1',
      sealed: 's1.h1.x',
      sealedAt: NOW,
      eraseAt: ERASE_AT,
    });
    await copies.insertOne(good());
    const wrong: Record<string, unknown> = {
      _id: 'x2',
      collection: 7,
      recordId: 7,
      accountId: 'account-1',
      keyId: 7,
      sealedAt: '2026-11-27',
      eraseAt: '2027-05-26',
    };
    for (const [field, value] of Object.entries(wrong)) {
      await expect(copies.insertOne({ ...good(), [field]: value }), field).rejects.toThrow(
        /validation/i,
      );
    }
    // A copy without its eraseAt would never go (D-250), and one without the rest could not be
    // found or opened. The driver gives a missing _id one of its own.
    const without = (field: string) =>
      Object.fromEntries(Object.entries(good()).filter(([key]) => key !== field));
    for (const field of ['collection', 'recordId', 'keyId', 'sealed', 'sealedAt', 'eraseAt']) {
      await expect(copies.insertOne(without(field)), field).rejects.toThrow(/validation/i);
    }
    await copies.insertOne(without('accountId'));

    const indexes = await copies.listIndexes().toArray();
    expect(indexes).toContainEqual(
      expect.objectContaining({
        name: 'accountId',
        key: { accountId: 1 },
        partialFilterExpression: { accountId: { $exists: true } },
      }),
    );
  });
});
