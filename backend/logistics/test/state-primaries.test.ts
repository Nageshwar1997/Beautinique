import { ObjectId } from 'mongodb';
import { describe, expect, it } from 'vitest';

import type { PincodeRecord, StatePrimary } from '../src/places.ts';
import {
  byState,
  dataByState,
  hasStateShape,
  importedByState,
  primaryDiffers,
  stateUpdate,
} from '../src/state-primaries.ts';

// Haveli and Mulshi in Maharashtra (27); Khanapur and Hukkeri in Karnataka (29).
const STATE = new Map([
  [4185, 27],
  [4186, 27],
  [5501, 29],
  [5502, 29],
]);
const stateOf = (code: number) => STATE.get(code);

const entry = (state: number, extra: Partial<StatePrimary> = {}): StatePrimary => ({
  state,
  dataPrimary: null,
  primary: null,
  primaryBy: 'data',
  review: false,
  ...extra,
});

const record = (extra: Partial<PincodeRecord>): PincodeRecord => ({
  _id: '416001',
  states: [27, 29],
  subDistricts: [
    { code: 4185, villages: 3 },
    { code: 4186, villages: 9 },
    { code: 5501, villages: 20 },
  ],
  dataPrimary: 5501,
  primary: 5501,
  primaryBy: 'data',
  review: true,
  retired: false,
  importId: new ObjectId(),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  ...extra,
});

describe('dataByState', () => {
  it('gives each state the primary of its own sub-districts, and a look where it has several', () => {
    expect(dataByState([27, 29], record({}).subDistricts, stateOf)).toEqual([
      entry(27, { dataPrimary: 4186, primary: 4186, review: true }),
      entry(29, { dataPrimary: 5501, primary: 5501 }),
    ]);
  });

  it('takes the lower code when the villages are the same', () => {
    const even = [
      { code: 4186, villages: 4 },
      { code: 4185, villages: 4 },
    ];
    expect(dataByState([27], even, stateOf)[0]?.primary).toBe(4185);
  });

  it('has no primary in a state with no sub-district, and leaves out one it cannot place', () => {
    expect(
      dataByState(
        [27, 29],
        [
          { code: 4185, villages: 1 },
          { code: 9999, villages: 50 },
        ],
        stateOf,
      ),
    ).toEqual([entry(27, { dataPrimary: 4185, primary: 4185 }), entry(29)]);
  });
});

describe('byState', () => {
  it('reads one state from the top fields', () => {
    const one = record({ states: [27], primary: 4185, primaryBy: 'admin', review: false });
    expect(hasStateShape(one)).toBe(true);
    expect(byState(one, stateOf)).toEqual([
      entry(27, { dataPrimary: 5501, primary: 4185, primaryBy: 'admin' }),
    ]);
  });

  it('reads the other states from `others`, in the order of the states', () => {
    const others = [entry(29, { dataPrimary: 5501, primary: 5502, primaryBy: 'admin' })];
    const two = record({ dataPrimary: 4186, primary: 4186, others });
    expect(byState(two, stateOf)).toEqual([
      entry(27, { dataPrimary: 4186, primary: 4186, review: true }),
      ...others,
    ]);
  });

  it('reads a record from before its migration from its own sub-districts', () => {
    const old = record({});
    expect(hasStateShape(old)).toBe(false);
    expect(byState(old, stateOf)).toEqual([
      entry(27, { dataPrimary: 4186, primary: 4186, review: true }),
      entry(29, { dataPrimary: 5501, primary: 5501 }),
    ]);
  });

  it('keeps an Admin’s primary of such a record in the state it is in', () => {
    const old = record({ primary: 4185, primaryBy: 'admin', review: false });
    expect(byState(old, stateOf)).toEqual([
      entry(27, { dataPrimary: 4186, primary: 4185, primaryBy: 'admin' }),
      entry(29, { dataPrimary: 5501, primary: 5501 }),
    ]);
  });

  it('does not read a record with no state', () => {
    expect(() => byState(record({ states: [], others: [] }), stateOf)).toThrow(RangeError);
  });
});

describe('stateUpdate', () => {
  const two = [entry(27, { primary: 4185 }), entry(29, { primary: 5501 })];

  it('writes the first state at the top and the rest in `others`', () => {
    expect(stateUpdate(two, { retired: false })).toEqual({
      $set: {
        dataPrimary: null,
        primary: 4185,
        primaryBy: 'data',
        review: false,
        others: [two[1]],
        retired: false,
      },
    });
  });

  it('drops `others` only from a record that had it and has one state now', () => {
    const one = two.slice(0, 1);
    expect(stateUpdate(one)).not.toHaveProperty('$unset');
    expect(stateUpdate(one, {}, true)).toHaveProperty('$unset', { others: '' });
    expect(stateUpdate(two, {}, true)).not.toHaveProperty('$unset');
  });

  it('does not write a pincode with no state', () => {
    expect(() => stateUpdate([])).toThrow(RangeError);
  });
});

describe('importedByState', () => {
  const row = {
    pincode: '416001',
    states: [27, 29],
    subDistricts: record({}).subDistricts,
    primary: 5501,
  };
  const others = [entry(29, { dataPrimary: 5501, primary: 5501 })];

  it('takes the data for a new pincode', () => {
    expect(importedByState(undefined, row, stateOf)).toEqual(
      dataByState(row.states, row.subDistricts, stateOf),
    );
  });

  it('brings a look back only in the state whose sub-districts change', () => {
    const looked = record({
      dataPrimary: 4186,
      primary: 4185,
      primaryBy: 'admin',
      review: false,
      others,
    });
    const grown = {
      ...row,
      subDistricts: [...row.subDistricts, { code: 5502, villages: 30 }],
      primary: 5502,
    };
    expect(importedByState(looked, grown, stateOf)).toEqual([
      entry(27, { dataPrimary: 4186, primary: 4185, primaryBy: 'admin' }),
      entry(29, { dataPrimary: 5502, primary: 5502, review: true }),
    ]);
  });

  it('starts a state that comes in from the data', () => {
    const one = record({
      states: [27],
      subDistricts: row.subDistricts.slice(0, 2),
      dataPrimary: 4186,
      primary: 4185,
      primaryBy: 'admin',
      review: false,
    });
    expect(importedByState(one, row, stateOf)).toEqual([
      entry(27, { dataPrimary: 4186, primary: 4185, primaryBy: 'admin' }),
      ...others,
    ]);
  });
});

describe('primaryDiffers', () => {
  const row = {
    pincode: '416001',
    states: [27, 29],
    subDistricts: record({}).subDistricts,
    primary: 5501,
  };

  it('is an Admin’s primary, in any state, that the data would not give', () => {
    const base = { dataPrimary: 4186, primary: 4186 };
    const at = (extra: Partial<StatePrimary>) =>
      record({ ...base, others: [entry(29, { dataPrimary: 5501, primary: 5501, ...extra })] });
    expect(primaryDiffers(at({}), row, stateOf)).toBe(false);
    expect(primaryDiffers(at({ primaryBy: 'admin' }), row, stateOf)).toBe(false);
    expect(primaryDiffers(at({ primary: 5502 }), row, stateOf)).toBe(false);
    expect(primaryDiffers(at({ primary: 5502, primaryBy: 'admin' }), row, stateOf)).toBe(true);
  });
});
