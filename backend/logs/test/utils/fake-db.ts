import { EventEmitter } from 'node:events';

import { ObjectId, type Db, type MongoClient } from 'mongodb';

type Doc = Record<string, unknown>;

// Dates by their time, ids by their hex (which sorts as the ids do).
const valueOf = (value: unknown): unknown => {
  if (value instanceof Date) return value.getTime();
  if (value instanceof ObjectId) return value.toHexString();
  return value;
};

// The few operators the service's queries use: equality, $gte, $gt, $lt, $lte and $or.
function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([key, wanted]) => {
    if (key === '$or') return (wanted as Doc[]).some((part) => matches(doc, part));
    const value = valueOf(doc[key]);
    if (
      wanted !== null &&
      typeof wanted === 'object' &&
      !(wanted instanceof Date) &&
      !(wanted instanceof ObjectId)
    ) {
      return Object.entries(wanted as Doc).every(([operator, bound]) => {
        const limit = valueOf(bound) as number;
        const given = value as number;
        if (operator === '$gte') return given >= limit;
        if (operator === '$gt') return given > limit;
        if (operator === '$lt') return given < limit;
        if (operator === '$lte') return given <= limit;
        throw new Error(`The fake database has no ${operator}.`);
      });
    }
    return value === valueOf(wanted);
  });
}

/** A collection in memory, with a unique key when told, and a switch to make its writes fail. */
export function fakeCollection(unique?: string) {
  const docs: Doc[] = [];
  const state = { failWrites: false };
  const insert = (doc: Doc): void => {
    if (state.failWrites) throw new Error('the database is out of reach');
    if (unique !== undefined && docs.some((kept) => kept[unique] === doc[unique])) {
      throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
    }
    docs.push({ ...doc });
  };
  const cursor = (matched: Doc[]) => {
    let found = [...matched];
    const chain = {
      sort: (spec: Readonly<Record<string, 1 | -1>>) => {
        found.sort((left, right) => {
          for (const [key, direction] of Object.entries(spec)) {
            const one = valueOf(left[key]) as number;
            const other = valueOf(right[key]) as number;
            if (one !== other) return (one < other ? -1 : 1) * direction;
          }
          return 0;
        });
        return chain;
      },
      limit: (count: number) => {
        found = found.slice(0, count);
        return chain;
      },
      maxTimeMS: () => chain,
      toArray: () => Promise.resolve(found),
      [Symbol.asyncIterator]: () => {
        let index = 0;
        return {
          next: () =>
            Promise.resolve(
              index < found.length
                ? { done: false as const, value: found[index++] as Doc }
                : { done: true as const, value: undefined },
            ),
        };
      },
    };
    return chain;
  };
  return {
    docs,
    state,
    insertOne: (doc: Doc) => {
      insert(doc);
      return Promise.resolve({ acknowledged: true });
    },
    insertMany: (list: Doc[]) => {
      for (const doc of list) insert(doc);
      return Promise.resolve({ acknowledged: true });
    },
    findOne: (filter: Doc) => Promise.resolve(docs.find((doc) => matches(doc, filter)) ?? null),
    find: (filter: Doc = {}) => cursor(docs.filter((doc) => matches(doc, filter))),
  };
}

export type FakeCollection = ReturnType<typeof fakeCollection>;

/** A database of fake collections, made as they are asked for; `unique` names a unique key. */
export function fakeDb(unique: Readonly<Record<string, string>> = {}) {
  const collections = new Map<string, FakeCollection>();
  const collection = (name: string): FakeCollection => {
    let found = collections.get(name);
    if (found === undefined) {
      found = fakeCollection(unique[name]);
      collections.set(name, found);
    }
    return found;
  };
  const db = {
    collection,
    command: () => Promise.resolve({ ok: 1 }),
  };
  // An emitter, as the driver's client is: a test tells it the pool's checkouts.
  const client: EventEmitter = Object.assign(new EventEmitter(), {
    db: () => db,
    connect: () => Promise.resolve(client),
    close: () => Promise.resolve(),
  });
  return { db: db as unknown as Db, client: client as unknown as MongoClient, collection };
}
