import { defineCollection, type Collections } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import type { ClientSession, Db, Document, Filter, ObjectId } from 'mongodb';

import type { Sealer } from './sealing.ts';

// `@beautinique/backend-crypto/mongo`: the held copies of a MongoDB service, in its own
// `sealed_records` (docs/ARCHITECTURE.md §10.2 table, §10.3 rules 3 and 4). An erase takes the
// fields out and writes their sealed copy and its event in one transaction (AC-PLATFORM-11). A
// service without MongoDB (finance) uses only the main entry.

export const SEALED_RECORDS_COLLECTION = 'sealed_records';

/** One held copy: the record it is of, and its sealed fields. Only ids are in the clear. */
export interface SealedRecord {
  _id: ObjectId;
  collection: string;
  recordId: string;
  /** The account the data was of, so a legal request about an account finds every copy. */
  accountId?: ObjectId;
  /** The id of the sealing key: which private key opens it. */
  keyId: string;
  sealed: string;
  sealedAt: Date;
  /** When the copy goes, from the hold setting (180 days now, D-250); its TTL index removes it. */
  eraseAt: Date;
}

export const sealedRecordsCollection = defineCollection({
  name: SEALED_RECORDS_COLLECTION,
  retention: 'case',
  schema: {
    bsonType: 'object',
    required: ['_id', 'collection', 'recordId', 'keyId', 'sealed', 'sealedAt', 'eraseAt'],
    properties: {
      _id: { bsonType: 'objectId' },
      collection: { bsonType: 'string' },
      recordId: { bsonType: 'string' },
      accountId: { bsonType: 'objectId' },
      keyId: { bsonType: 'string' },
      sealed: { bsonType: 'string', pattern: '^s1\\.' },
      sealedAt: { bsonType: 'date' },
      eraseAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'eraseAt_ttl', key: { eraseAt: 1 }, expireAfterSeconds: 0 },
    // The break-glass command finds the copies of one record, or of one account.
    { name: 'collection_recordId', key: { collection: 1, recordId: 1 } },
    {
      name: 'accountId',
      key: { accountId: 1 },
      partialFilterExpression: { accountId: { $exists: true } },
    },
  ],
  expiry: { ttlIndex: 'eraseAt_ttl' },
  accountDelete: {
    none: 'A held copy stays until its eraseAt, after the account is deleted too: that is the legal hold (D-250).',
  },
});

export interface HoldOptions {
  /** The service's sealer, with its public `hold` key. */
  sealer: Sealer;
  /** The service's collections: the registry says which ones are held. */
  collections: Collections;
  clock: Clock;
}

export interface HoldInput {
  collection: string;
  recordId: string;
  accountId?: ObjectId;
  /**
   * The fields taken out of the record, as JSON keeps them: a date comes back as its ISO text, an
   * ObjectId as its hex; a value JSON would change or leave out (a Map, NaN) is refused.
   */
  fields: Readonly<Record<string, unknown>>;
  eraseAt: Date;
}

/** The records of one collection that an erase deletes. */
export interface HoldFoundInput {
  collection: string;
  filter: Filter<Document>;
  accountId?: ObjectId;
  /** Fields that no copy has: a key or a secret that proves nothing. */
  leaveOut?: readonly string[];
  eraseAt: Date;
}

export interface Hold {
  /**
   * Seals the fields taken out of a record and writes the copy, in the transaction that takes them
   * out (outside one it is refused). A record of a `tech` collection is not held (D-321).
   */
  hold(db: Db, session: ClientSession, input: HoldInput): Promise<ObjectId>;
  /**
   * The same for every record that the filter finds, a copy of each with all its fields, in one
   * read and one write however many there are. It deletes none: the erase does, in the same
   * transaction. How many copies it wrote.
   */
  holdFound(db: Db, session: ClientSession, input: HoldFoundInput): Promise<number>;
}

export function createHold({ sealer, collections, clock }: HoldOptions): Hold {
  const { service } = collections;
  if (sealer.service !== service) {
    throw new RangeError(`The sealer is of ${sealer.service}, and the collections of ${service}.`);
  }

  /** Says no to a copy that may not be made, before anything is read or written. */
  function check(session: ClientSession, collection: string, eraseAt: Date): void {
    const where = `${service}.${collection}`;
    if (!session.inTransaction()) {
      throw new RangeError(
        `The held copy of ${where} must be written in the transaction of its erase.`,
      );
    }
    const spec = collections.specs.get(collection);
    if (spec === undefined || collection === SEALED_RECORDS_COLLECTION) {
      throw new RangeError(`${where} is not a collection of ${service} that is held.`);
    }
    if (spec.retention === 'tech') {
      throw new RangeError(`${where} is of the tech class: its records are not held (D-321).`);
    }
    if (!(eraseAt instanceof Date) || !(eraseAt.getTime() > clock.now().getTime())) {
      throw new RangeError(`The eraseAt of the held copy of ${where} must be a date after now.`);
    }
  }

  const copyOf = ({
    collection,
    recordId,
    accountId,
    fields,
    eraseAt,
  }: HoldInput): Omit<SealedRecord, '_id'> => ({
    collection,
    recordId,
    ...(accountId === undefined ? {} : { accountId }),
    keyId: sealer.keyId,
    sealed: sealer.seal(fields, { collection, recordId }),
    sealedAt: clock.now(),
    eraseAt,
  });
  const copiesOf = (db: Db) => db.collection<Omit<SealedRecord, '_id'>>(SEALED_RECORDS_COLLECTION);

  return Object.freeze({
    async hold(db: Db, session: ClientSession, input: HoldInput) {
      check(session, input.collection, input.eraseAt);
      const { insertedId } = await copiesOf(db).insertOne(copyOf(input), { session });
      return insertedId;
    },

    async holdFound(db: Db, session: ClientSession, input: HoldFoundInput) {
      const { filter, leaveOut = [], ...of } = input;
      check(session, of.collection, of.eraseAt);
      const found = await db.collection(of.collection).find(filter, { session }).toArray();
      if (found.length === 0) return 0;
      const left = new Set(['_id', ...leaveOut]);
      const copies = found.map((record) =>
        copyOf({
          ...of,
          recordId: String(record._id),
          fields: Object.fromEntries(Object.entries(record).filter(([field]) => !left.has(field))),
        }),
      );
      await copiesOf(db).insertMany(copies, { session });
      return copies.length;
    },
  });
}
