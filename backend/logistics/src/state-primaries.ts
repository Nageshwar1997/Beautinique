// A pincode's primary in each of its states (D-531 rule 4): pure, for the import, the pages and the
// migration. A record keeps its first state's primary at the top (`dataPrimary`, `primary`,
// `primaryBy`, `review`) and its other states' in `others`, so a pincode of one state, nearly every
// one, keeps the shape it had; only a pincode of more than one state changes (Q-520's trade-off).
import type { LocationPincodeRow } from '@beautinique/shared-contracts';

import type { PincodeRecord, StatePrimary } from './places.ts';
import { primaryOf } from './prepare.ts';

/** A sub-district's state, by its code; none for a code the master does not have. */
export type StateOf = (subDistrictCode: number) => number | undefined;

type SubDistrictEntry = PincodeRecord['subDistricts'][number];

/**
 * What the data gives in each state (D-531 rules 4 and 7): the primary among the pincode's
 * sub-districts of that state (most villages, the lower code on a tie), none where it has none
 * there, and "Needs a look" where it has more than one there. In the order of `states`.
 */
export function dataByState(
  states: readonly number[],
  subDistricts: readonly SubDistrictEntry[],
  stateOf: StateOf,
): StatePrimary[] {
  const inState = new Map<number, SubDistrictEntry[]>(states.map((state) => [state, []]));
  for (const entry of subDistricts) {
    const state = stateOf(entry.code);
    if (state !== undefined) inState.get(state)?.push(entry);
  }
  return states.map((state) => {
    const own = inState.get(state) ?? [];
    const primary = primaryOf(own);
    return { state, dataPrimary: primary, primary, primaryBy: 'data', review: own.length > 1 };
  });
}

/** A record in the shape of D-531: one state, or its other states in `others`. */
export const hasStateShape = (record: Pick<PincodeRecord, 'states' | 'others'>): boolean =>
  record.states.length === 1 || record.others !== undefined;

/**
 * A record's primary in each of its states, in the order of `states`. A record of several states
 * from before D-531, until the migration reaches it, is read from its own sub-districts, an
 * Admin's primary kept in the state it is in (docs/ARCHITECTURE.md §10.4 rule 3: both shapes read).
 */
export function byState(record: PincodeRecord, stateOf: StateOf): StatePrimary[] {
  if (hasStateShape(record)) {
    const [first] = record.states;
    if (first === undefined) throw new RangeError(`The pincode ${record._id} has no state.`);
    return [
      {
        state: first,
        dataPrimary: record.dataPrimary,
        primary: record.primary,
        primaryBy: record.primaryBy,
        review: record.review,
      },
      ...(record.others ?? []),
    ];
  }
  const adminState =
    record.primaryBy === 'admin' && record.primary !== null ? stateOf(record.primary) : undefined;
  return dataByState(record.states, record.subDistricts, stateOf).map((entry) =>
    entry.state === adminState
      ? { ...entry, primary: record.primary, primaryBy: 'admin', review: record.review }
      : entry,
  );
}

/**
 * The update of a record to these primaries: its first state's at the top, the others' in
 * `others`. `hadOthers` is a record that has `others` now: one left with a single state drops them.
 */
export function stateUpdate(
  entries: readonly StatePrimary[],
  extra: Readonly<Record<string, unknown>> = {},
  hadOthers = false,
) {
  const [first, ...rest] = entries;
  if (first === undefined) throw new RangeError('A pincode has at least one state.');
  return {
    $set: {
      dataPrimary: first.dataPrimary,
      primary: first.primary,
      primaryBy: first.primaryBy,
      review: first.review,
      ...(rest.length === 0 ? {} : { others: rest }),
      ...extra,
    },
    ...(rest.length === 0 && hadOthers ? { $unset: { others: '' as const } } : {}),
  };
}

/** A pincode's sub-district codes in one state, in the order of its list. */
const codesIn = (subDistricts: readonly SubDistrictEntry[], state: number, stateOf: StateOf) =>
  subDistricts
    .filter((entry) => stateOf(entry.code) === state)
    .map((entry) => entry.code)
    .join(',');

/**
 * Whether a primary may stay after an import: the data's own is made again from the row, and an
 * Admin's stays while the file (`inFile`) has that sub-district in that state: a primary is a
 * place in force, in its own state (D-531 rules 2 and 3).
 */
export const mayStay = (entry: StatePrimary, inFile: StateOf): boolean =>
  entry.primaryBy !== 'admin' || (entry.primary !== null && inFile(entry.primary) === entry.state);

/**
 * A pincode's primaries after an import (D-528 rule 3, D-531): each state's data primary from the
 * row; an Admin's primary stays in its state while the file has it there, else the data's takes its
 * place and "Needs a look" is back; and that comes back too in a state where the pincode's
 * sub-districts change, or where its primary follows the data and is another now: what somebody
 * looked at is not there any more (D-544). `stateOf` knows the master's own places too, `inFile`
 * only the file's.
 */
export function importedByState(
  record: PincodeRecord | undefined,
  row: LocationPincodeRow,
  stateOf: StateOf,
  inFile: StateOf,
): StatePrimary[] {
  const fresh = dataByState(row.states, row.subDistricts, stateOf);
  if (record === undefined) return fresh;
  const kept = new Map(byState(record, stateOf).map((entry) => [entry.state, entry]));
  return fresh.map((entry) => {
    const was = kept.get(entry.state);
    if (was === undefined) return entry;
    // What the Admin chose is gone. With no sub-district of the data it is back in "No mapping".
    if (!mayStay(was, inFile)) return { ...entry, review: entry.primary !== null };
    const moved =
      codesIn(record.subDistricts, entry.state, stateOf) !==
        codesIn(row.subDistricts, entry.state, stateOf) ||
      (was.primaryBy === 'data' && was.primary !== entry.primary);
    return {
      ...entry,
      primary: was.primaryBy === 'admin' ? was.primary : entry.dataPrimary,
      primaryBy: was.primaryBy,
      review: moved ? entry.review : was.review,
    };
  });
}

/** An Admin's primary that the row's data would not give, in any state: the dry run's count. */
export function primaryDiffers(
  record: PincodeRecord,
  row: LocationPincodeRow,
  stateOf: StateOf,
): boolean {
  const fresh = new Map(
    dataByState(row.states, row.subDistricts, stateOf).map((entry) => [entry.state, entry]),
  );
  return byState(record, stateOf).some(
    (entry) =>
      entry.primaryBy === 'admin' &&
      entry.primary !== (fresh.get(entry.state)?.dataPrimary ?? null),
  );
}
