// The reads of pincodes that the areas share with the pincodes' own routes (D-531, D-534): each
// sub-district's state, and how many pincodes of a sub-district's data still "Need a look".
import type { ClientSession, Db } from 'mongodb';

import { PINCODES, SUB_DISTRICTS, type PincodeRecord, type SubDistrictRecord } from './places.ts';
import { byState, hasStateShape, type StateOf } from './state-primaries.ts';

const s = (session?: ClientSession) => (session === undefined ? {} : { session });

/** The pincodes of these sub-districts' data, in force: its own index (`subDistricts_1`). */
export const pincodesOfData = (codes: readonly number[]) => ({
  'subDistricts.code': { $in: [...codes] },
  retired: false,
});

/** The pincodes of a sub-district's data and those it serves in its state: an index each. */
export const pincodesOfPlace = (code: number, state: number) => ({
  retired: false,
  $or: [
    { 'subDistricts.code': code },
    { primary: code },
    { others: { $elemMatch: { state, primary: code } } },
  ],
});

/** The pincodes that may have no primary in a state: at the top, or among their others. */
export const pincodesUnmapped = (state: number) => ({
  retired: false,
  $or: [{ primary: null, states: state }, { others: { $elemMatch: { state, primary: null } } }],
});

/** The sub-districts of these codes, by code: one read. */
export async function subDistrictsByCode(
  db: Db,
  codes: Iterable<number>,
  session?: ClientSession,
): Promise<Map<number, SubDistrictRecord>> {
  const list = [...new Set(codes)];
  if (list.length === 0) return new Map();
  const records = await db
    .collection<SubDistrictRecord>(SUB_DISTRICTS)
    .find({ _id: { $in: list } }, s(session))
    .toArray();
  return new Map(records.map((record) => [record._id, record]));
}

/** The states the master has a pincode in; null for one it does not have, or has retired. */
export async function statesOfPincode(db: Db, pincode: string): Promise<number[] | null> {
  const record = await db
    .collection<PincodeRecord>(PINCODES)
    .findOne({ _id: pincode, retired: false }, { projection: { states: 1 } });
  return record?.states ?? null;
}

/**
 * The state of each sub-district a record of several states from before D-531 names, for reading
 * it until its migration (`byState`); a record of D-531's shape needs none, so most reads read none.
 */
export async function stateOfRecords(
  db: Db,
  records: readonly PincodeRecord[],
  session?: ClientSession,
): Promise<StateOf> {
  const old = records.filter((record) => !hasStateShape(record));
  const codes = old.flatMap((record) => [
    ...record.subDistricts.map((entry) => entry.code),
    ...(record.primary === null ? [] : [record.primary]),
  ]);
  const places = await subDistrictsByCode(db, codes, session);
  return (code) => places.get(code)?.stateCode;
}

/**
 * How many pincodes of each sub-district's data still "Need a look" in its state (D-531 rule 7):
 * a sub-district's switch goes on only at none. One read of their pincodes.
 */
export async function pincodesToLook(
  db: Db,
  places: readonly Pick<SubDistrictRecord, '_id' | 'stateCode'>[],
  session?: ClientSession,
): Promise<Map<number, number>> {
  const counts = new Map(places.map((place) => [place._id, 0]));
  if (places.length === 0) return counts;
  const stateOfPlace = new Map(places.map((place) => [place._id, place.stateCode]));
  const records = await db
    .collection<PincodeRecord>(PINCODES)
    .find(pincodesOfData(places.map((place) => place._id)), s(session))
    .toArray();
  const stateOf = await stateOfRecords(db, records, session);
  for (const record of records) {
    const toLook = new Set(
      byState(record, stateOf)
        .filter((entry) => entry.review)
        .map((entry) => entry.state),
    );
    if (toLook.size === 0) continue;
    for (const { code } of record.subDistricts) {
      const state = stateOfPlace.get(code);
      if (state !== undefined && toLook.has(state)) counts.set(code, (counts.get(code) ?? 0) + 1);
    }
  }
  return counts;
}
