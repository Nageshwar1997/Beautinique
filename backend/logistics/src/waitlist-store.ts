// The waitlist's records (TASK 10 §3.5, D-046, D-541): who waits for which pincode. An entry is an
// account, a pincode and the state it chose; it goes when its person leaves it, or when they are
// told that the pincode is served. Here are the collection, the counts the areas' pages show, the
// timer that a change which can make a pincode live sets, and the entries' states after an import.
import { scheduleTimer } from '@beautinique/backend-events';
import { defineCollection, timeOf, type CollectionSpec } from '@beautinique/backend-mongo';
import {
  WAITLIST_OPEN_MINUTES,
  WAITLIST_PINCODES_MAX,
  WAITLIST_RECENT_DAYS,
} from '@beautinique/shared-contracts';
import type { ClientSession, Db, ObjectId } from 'mongodb';

import { stateOfRecords, subDistrictsByCode } from './pincode-reads.ts';
import { PINCODES, type PincodeRecord } from './places.ts';
import { byState } from './state-primaries.ts';

export const WAITLIST = 'waitlist';

export interface WaitlistRecord {
  _id: ObjectId;
  accountId: string;
  pincode: string;
  /** The state it was asked for: a pincode of two states is served in each on its own (D-531). */
  stateCode: number;
  /** 1 to `WAITLIST_PINCODES_MAX`, unique in the account: the limit holds for joins at once too. */
  slot: number;
  joinedAt: Date;
}

export const waitlistCollection: CollectionSpec = defineCollection({
  name: WAITLIST,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: ['accountId', 'pincode', 'stateCode', 'slot', 'joinedAt'],
    properties: {
      accountId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      pincode: { bsonType: 'string', pattern: '^[1-9][0-9]{5}$' },
      stateCode: { bsonType: 'int', minimum: 1 },
      slot: { bsonType: 'int', minimum: 1, maximum: WAITLIST_PINCODES_MAX },
      joinedAt: { bsonType: 'date' },
    },
  },
  indexes: [
    // One entry of a pincode for an account (AC-LOGISTICS-13).
    { name: 'accountId_pincode', key: { accountId: 1, pincode: 1 }, unique: true },
    { name: 'accountId_slot', key: { accountId: 1, slot: 1 }, unique: true },
    // A state's waited pincodes, for its pages and for who is told.
    { name: 'stateCode_pincode', key: { stateCode: 1, pincode: 1 } },
  ],
  expiry: {
    never: 'An entry stays until its pincode is served and its person told, or they leave it.',
  },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db.collection(WAITLIST).deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

const DAY_MS = 24 * 60 * 60_000;

/** A pincode people wait for in a state, and where it goes: null with no mapping (D-531 rule 4). */
export interface WaitedPincode {
  pincode: string;
  stateCode: number;
  people: number;
  recent: number;
  subDistrictCode: number | null;
  districtCode: number | null;
}

export interface WaitedCount {
  /** Each person once, whatever the number of their pincodes here. */
  people: number;
  /** Those of them who came in the last `WAITLIST_RECENT_DAYS`. */
  recent: number;
  pincodes: number;
}

export interface Waiting {
  pincodes: readonly WaitedPincode[];
  /** The people by place: `keyOf` gives a pincode's place, or null for one that is in none. */
  countBy(keyOf: (pincode: WaitedPincode) => number | null): Map<number, WaitedCount>;
}

interface PincodeCount {
  _id: { state: number; pincode: string };
  people: number;
  recent: number;
}

/** How many people wait for just these pincodes of one state, of more than one. */
interface SharedCount {
  _id: { state: number; pins: { pincode: string; recent: boolean }[] };
  people: number;
}

const keyOfPincode = (state: number, pincode: string) => `${String(state)}:${pincode}`;

/**
 * Who waits, in these states or in all of them: the counts of each pincode, and those of the people
 * who wait for more than one in a state, so a place counts each person once. The database counts;
 * no person comes out of it.
 */
export async function readWaiting(
  db: Db,
  now: Date,
  stateCodes?: readonly number[],
): Promise<Waiting> {
  const waitlist = db.collection<WaitlistRecord>(WAITLIST);
  const match = stateCodes === undefined ? {} : { stateCode: { $in: [...stateCodes] } };
  const recent = { $gte: ['$joinedAt', new Date(now.getTime() - WAITLIST_RECENT_DAYS * DAY_MS)] };
  const [counts, shared] = await Promise.all([
    waitlist
      .aggregate<PincodeCount>(
        [
          { $match: match },
          {
            $group: {
              _id: { state: '$stateCode', pincode: '$pincode' },
              people: { $sum: 1 },
              recent: { $sum: { $cond: [recent, 1, 0] } },
            },
          },
        ],
        timeOf(),
      )
      .toArray(),
    waitlist
      .aggregate<SharedCount>(
        [
          { $match: match },
          { $sort: { pincode: 1 } },
          {
            $group: {
              _id: { account: '$accountId', state: '$stateCode' },
              pins: { $push: { pincode: '$pincode', recent } },
            },
          },
          { $match: { 'pins.1': { $exists: true } } },
          { $group: { _id: { state: '$_id.state', pins: '$pins' }, people: { $sum: 1 } } },
        ],
        timeOf(),
      )
      .toArray(),
  ]);

  const places = await mappingOf(
    db,
    counts.map(({ _id }) => _id),
  );
  const pincodes = counts.map(({ _id, people, recent: came }): WaitedPincode => {
    const place = places.get(keyOfPincode(_id.state, _id.pincode));
    return {
      pincode: _id.pincode,
      stateCode: _id.state,
      people,
      recent: came,
      subDistrictCode: place?.subDistrictCode ?? null,
      districtCode: place?.districtCode ?? null,
    };
  });
  const byKey = new Map(pincodes.map((one) => [keyOfPincode(one.stateCode, one.pincode), one]));

  return {
    pincodes,
    countBy(keyOf) {
      const totals = new Map<number, WaitedCount>();
      for (const one of pincodes) {
        const key = keyOf(one);
        if (key === null) continue;
        const total = totals.get(key) ?? { people: 0, recent: 0, pincodes: 0 };
        total.people += one.people;
        total.recent += one.recent;
        total.pincodes += 1;
        totals.set(key, total);
      }
      // Whoever waits for two pincodes of one place was counted twice there.
      for (const { _id, people } of shared) {
        const own = new Map<number, { all: number; recent: number }>();
        for (const pin of _id.pins) {
          const one = byKey.get(keyOfPincode(_id.state, pin.pincode));
          const key = one === undefined ? null : keyOf(one);
          if (key === null) continue;
          const seen = own.get(key) ?? { all: 0, recent: 0 };
          seen.all += 1;
          if (pin.recent) seen.recent += 1;
          own.set(key, seen);
        }
        for (const [key, seen] of own) {
          const total = totals.get(key);
          if (total === undefined) continue;
          total.people -= (seen.all - 1) * people;
          total.recent -= Math.max(0, seen.recent - 1) * people;
        }
      }
      return totals;
    },
  };
}

/** Where each of these pincodes goes in its state: its primary, of one the last import still has. */
async function mappingOf(
  db: Db,
  waited: readonly { state: number; pincode: string }[],
): Promise<Map<string, { subDistrictCode: number; districtCode: number }>> {
  if (waited.length === 0) return new Map();
  const records = await db
    .collection<PincodeRecord>(PINCODES)
    .find(
      { _id: { $in: [...new Set(waited.map((one) => one.pincode))] }, retired: false },
      timeOf(),
    )
    .toArray();
  const stateOf = await stateOfRecords(db, records);
  const primaries = new Map<string, number>();
  for (const record of records) {
    for (const entry of byState(record, stateOf)) {
      if (entry.primary !== null) {
        primaries.set(keyOfPincode(entry.state, record._id), entry.primary);
      }
    }
  }
  const places = await subDistrictsByCode(db, primaries.values());
  const mapping = new Map<string, { subDistrictCode: number; districtCode: number }>();
  for (const [key, code] of primaries) {
    const place = places.get(code);
    if (place !== undefined) {
      mapping.set(key, { subDistrictCode: code, districtCode: place.districtCode });
    }
  }
  return mapping;
}

/** The timer that tells who waited, once their pincode was live long enough (D-541 rule 3). */
export const WAITLIST_TIMER = 'logistics.waitlist.open';

/** How long after a change that may open pincodes the waitlist is looked at. */
export const WAITLIST_OPEN_MS = WAITLIST_OPEN_MINUTES * 60_000;

/**
 * What a change may open: a state's pincodes (a switch that went on), one pincode of a state (its
 * new primary), or any (an import). Each change has its own timer, so a later one never puts an
 * earlier one's news off.
 */
export type MayOpen =
  { stateCode: number; by: string } | { stateCode: number; pincode: string } | { importId: string };

export function waitlistRef(opened: MayOpen): string {
  if ('importId' in opened) return `import:${opened.importId}`;
  const state = String(opened.stateCode);
  return 'pincode' in opened ? `pincode:${state}:${opened.pincode}` : `state:${state}:${opened.by}`;
}

/** The entries a timer's change may open, as a filter. */
export function waitlistMatch(ref: string): { stateCode?: number; pincode?: string } {
  const [kind, state, pincode] = ref.split(':');
  if (kind === 'import') return {};
  const stateCode = Number(state);
  return kind === 'pincode' && pincode !== undefined ? { stateCode, pincode } : { stateCode };
}

/** Sets the look at the waitlist, in the transaction of the change that may open pincodes. */
export function scheduleWaitlist(
  db: Db,
  session: ClientSession,
  opened: MayOpen,
  now: Date,
): Promise<void> {
  return scheduleTimer(
    db,
    {
      kind: WAITLIST_TIMER,
      ref: waitlistRef(opened),
      dueAt: new Date(now.getTime() + WAITLIST_OPEN_MS),
    },
    { session },
  );
}

/**
 * In the last transaction of an import: an entry whose pincode has left its state follows it to the
 * one state it is in now, so its person is told when it is served there. Of several states they
 * chose none, so the entry stays as it is, as it does when the pincode is no longer in the file.
 */
export async function waitlistFollowsMaster(db: Db, session: ClientSession): Promise<void> {
  const waitlist = db.collection<WaitlistRecord>(WAITLIST);
  const waited = await waitlist
    .aggregate<{ _id: Pick<WaitlistRecord, 'stateCode' | 'pincode'> }>(
      [{ $group: { _id: { stateCode: '$stateCode', pincode: '$pincode' } } }],
      { session },
    )
    .toArray();
  if (waited.length === 0) return;
  const records = await db
    .collection<PincodeRecord>(PINCODES)
    .find(
      { _id: { $in: [...new Set(waited.map(({ _id }) => _id.pincode))] }, retired: false },
      { projection: { states: 1 }, session },
    )
    .toArray();
  const statesOf = new Map(records.map((record) => [record._id, record.states]));
  const moves = waited.flatMap(({ _id }) => {
    const [state, ...others] = statesOf.get(_id.pincode) ?? [];
    return state === undefined || others.length > 0 || state === _id.stateCode
      ? []
      : [{ updateMany: { filter: _id, update: { $set: { stateCode: state } } } }];
  });
  if (moves.length > 0) await waitlist.bulkWrite(moves, { session });
}
