// The dry run of an import (D-528 rule 3): what the file's rows are against each other, and what
// they would change in the master. Pure: the import reads the parts and the master, and keeps what
// this gives. One pass over each kind, with a Map of the codes (docs/RULES.md CR-40).
import {
  LOCATION_ERRORS_SHOWN,
  type LocationDistrictRow,
  type LocationDryRun,
  type LocationPart,
  type LocationPincodeRow,
  type LocationRowKind,
  type LocationStateRow,
  type LocationSubDistrictRow,
} from '@beautinique/shared-contracts';

import type { DistrictRecord, PincodeRecord, StateRecord, SubDistrictRecord } from './places.ts';
import {
  byState,
  dataByState,
  hasStateShape,
  primaryDiffers,
  type StateOf,
} from './state-primaries.ts';

/** A file's rows, put together from its parts. */
export interface LocationRows {
  states: LocationStateRow[];
  districts: LocationDistrictRow[];
  subDistricts: LocationSubDistrictRow[];
  pincodes: LocationPincodeRow[];
}

/** The rows of the parts, each kind in the parts' order. */
export function assembleParts(parts: readonly LocationPart[]): LocationRows {
  const rows: LocationRows = { states: [], districts: [], subDistricts: [], pincodes: [] };
  for (const part of parts) {
    // One kind's rows go on its own list; push in a loop, so a big part is no spread of arguments.
    const into = rows[part.kind] as unknown[];
    for (const row of part.rows) into.push(row);
  }
  return rows;
}

/** The master as it is, each record by its code: retired ones too, since an import may bring one back. */
export interface MasterNow {
  states: ReadonlyMap<number, StateRecord>;
  districts: ReadonlyMap<number, DistrictRecord>;
  subDistricts: ReadonlyMap<number, SubDistrictRecord>;
  pincodes: ReadonlyMap<string, PincodeRecord>;
}

/** How many rows of each kind the import said its file has. */
export interface RowCounts {
  states: number;
  districts: number;
  subDistricts: number;
  pincodes: number;
}

type Changes = LocationDryRun['states'];

/** What a row is against its record: new, changed (a retired one coming back is changed), or the same. */
function compare<R extends { retired: boolean }>(
  record: R | undefined,
  same: (record: R) => boolean,
  changes: Changes,
): void {
  if (record === undefined) changes.added += 1;
  else if (record.retired || !same(record)) changes.changed += 1;
  else changes.same += 1;
}

const sameList = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

const sameSubDistricts = (
  a: PincodeRecord['subDistricts'],
  b: LocationPincodeRow['subDistricts'],
): boolean =>
  a.length === b.length &&
  a.every((entry, i) => {
    const other = b[i];
    return entry.code === other?.code && entry.villages === other.villages;
  });

/**
 * Whether a pincode's place in the master is the row's: its states, its sub-districts, and the
 * data's primary in each state (D-531 rule 4), in the record's shape of D-531.
 */
export function samePincode(
  record: PincodeRecord,
  row: LocationPincodeRow,
  stateOf: StateOf,
): boolean {
  if (
    !hasStateShape(record) ||
    !sameList(record.states, row.states) ||
    !sameSubDistricts(record.subDistricts, row.subDistricts)
  ) {
    return false;
  }
  const kept = byState(record, stateOf);
  return dataByState(row.states, row.subDistricts, stateOf).every(
    (entry, i) => entry.dataPrimary === kept[i]?.dataPrimary,
  );
}

/**
 * Each sub-district's state: the file's, through its district, and the master's for a code the
 * file has not (its pincodes are an error of the dry run then).
 */
export function stateOfRows(rows: LocationRows, master: MasterNow): StateOf {
  const districtState = new Map(rows.districts.map((row) => [row.code, row.stateCode] as const));
  const inFile = new Map<number, number>();
  for (const row of rows.subDistricts) {
    const state = districtState.get(row.districtCode);
    if (state !== undefined) inFile.set(row.code, state);
  }
  return (code) => inFile.get(code) ?? master.subDistricts.get(code)?.stateCode;
}

/**
 * The dry run of a file's rows against the master (D-528 rule 3): each kind's new, changed, same and
 * missing rows; the errors (a row twice, a code its parent does not have, a primary that is not one
 * of the pincode's sub-districts, a count that is not the import's), the first
 * `LOCATION_ERRORS_SHOWN` of them; and the pincodes to look at.
 */
export function dryRun(rows: LocationRows, master: MasterNow, counts: RowCounts): LocationDryRun {
  const result: LocationDryRun = {
    states: { added: 0, changed: 0, same: 0, missing: 0 },
    districts: { added: 0, changed: 0, same: 0, missing: 0 },
    subDistricts: { added: 0, changed: 0, same: 0, missing: 0 },
    pincodes: { added: 0, changed: 0, same: 0, missing: 0 },
    invalid: 0,
    errors: [],
    primaryDiffers: 0,
    unmapped: 0,
    review: 0,
    twoStates: 0,
  };
  const fail = (kind: LocationRowKind, key: string | number, message: string): void => {
    result.invalid += 1;
    if (result.errors.length < LOCATION_ERRORS_SHOWN) {
      result.errors.push({ kind, key: String(key), message });
    }
  };

  for (const kind of ['states', 'districts', 'subDistricts', 'pincodes'] as const) {
    if (rows[kind].length !== counts[kind]) {
      fail(
        kind,
        '',
        `The file has ${String(rows[kind].length)} rows, not ${String(counts[kind])}.`,
      );
    }
  }

  const states = new Map<number, LocationStateRow>();
  for (const row of rows.states) {
    if (states.has(row.code)) {
      fail('states', row.code, 'This state is in the file twice.');
      continue;
    }
    states.set(row.code, row);
    compare(master.states.get(row.code), (record) => record.name === row.name, result.states);
  }

  const districts = new Map<number, LocationDistrictRow>();
  for (const row of rows.districts) {
    if (districts.has(row.code)) {
      fail('districts', row.code, 'This district is in the file twice.');
      continue;
    }
    districts.set(row.code, row);
    if (!states.has(row.stateCode)) {
      fail('districts', row.code, `Its state ${String(row.stateCode)} is not in the file.`);
      continue;
    }
    compare(
      master.districts.get(row.code),
      (record) => record.name === row.name && record.stateCode === row.stateCode,
      result.districts,
    );
  }

  /** Each sub-district's state, through its district. */
  const stateOfSubDistrict = new Map<number, number>();
  for (const row of rows.subDistricts) {
    if (stateOfSubDistrict.has(row.code)) {
      fail('subDistricts', row.code, 'This sub-district is in the file twice.');
      continue;
    }
    const district = districts.get(row.districtCode);
    if (district === undefined) {
      fail(
        'subDistricts',
        row.code,
        `Its district ${String(row.districtCode)} is not in the file.`,
      );
      continue;
    }
    stateOfSubDistrict.set(row.code, district.stateCode);
    compare(
      master.subDistricts.get(row.code),
      (record) =>
        record.name === row.name &&
        record.districtCode === row.districtCode &&
        record.stateCode === district.stateCode,
      result.subDistricts,
    );
  }

  const stateOf: StateOf = (code) => stateOfSubDistrict.get(code);
  const pincodes = new Set<string>();
  for (const row of rows.pincodes) {
    if (pincodes.has(row.pincode)) {
      fail('pincodes', row.pincode, 'This pincode is in the file twice (D-016 rule 6).');
      continue;
    }
    pincodes.add(row.pincode);
    const problem = pincodeProblem(row, states, stateOfSubDistrict);
    if (problem !== undefined) {
      fail('pincodes', row.pincode, problem);
      continue;
    }
    const record = master.pincodes.get(row.pincode);
    compare(record, (kept) => samePincode(kept, row, stateOf), result.pincodes);
    if (record !== undefined && primaryDiffers(record, row, stateOf)) result.primaryDiffers += 1;
    // In each state its own (D-531 rule 4): unmapped where it has no sub-district, "Needs a
    // look" where it has more than one.
    const fresh = dataByState(row.states, row.subDistricts, stateOf);
    if (fresh.some((entry) => entry.dataPrimary === null)) result.unmapped += 1;
    if (fresh.some((entry) => entry.review)) result.review += 1;
    if (row.states.length > 1) result.twoStates += 1;
  }

  result.states.missing = missing(master.states, states);
  result.districts.missing = missing(master.districts, districts);
  result.subDistricts.missing = missing(master.subDistricts, stateOfSubDistrict);
  result.pincodes.missing = missing(master.pincodes, pincodes);
  return result;
}

/** What is wrong with a pincode against the file's places, or nothing. */
function pincodeProblem(
  row: LocationPincodeRow,
  states: ReadonlyMap<number, LocationStateRow>,
  stateOfSubDistrict: ReadonlyMap<number, number>,
): string | undefined {
  const own = new Set(row.states);
  if (own.size !== row.states.length) return 'A state is in its list twice.';
  for (const state of row.states) {
    if (!states.has(state)) return `Its state ${String(state)} is not in the file.`;
  }
  const codes = new Set<number>();
  for (const { code } of row.subDistricts) {
    if (codes.has(code)) return 'A sub-district is in its list twice.';
    codes.add(code);
    const state = stateOfSubDistrict.get(code);
    if (state === undefined) return `Its sub-district ${String(code)} is not in the file.`;
    if (!own.has(state)) return `Its sub-district ${String(code)} is in a state it does not list.`;
  }
  if (row.subDistricts.length === 0) {
    return row.primary === null ? undefined : 'It has a primary but no sub-district.';
  }
  if (row.primary === null) return 'It has sub-districts but no primary.';
  return codes.has(row.primary) ? undefined : 'Its primary is not one of its sub-districts.';
}

/** The records still in force that the file does not have: they would be retired. */
function missing<K>(
  master: ReadonlyMap<K, { retired: boolean }>,
  inFile: { has(key: K): boolean },
): number {
  let gone = 0;
  for (const [key, record] of master) {
    if (!record.retired && !inFile.has(key)) gone += 1;
  }
  return gone;
}
