import {
  LOCATION_ERRORS_SHOWN,
  LOCATION_PLACES_SHOWN,
  type AreaLevel,
  type LocationPincodeRow,
} from '@beautinique/shared-contracts';
import { ObjectId } from 'mongodb';
import { describe, expect, it } from 'vitest';

import {
  assembleParts,
  dryRun,
  placesInUseHit,
  samePincode,
  type LocationRows,
  type MasterNow,
} from '../src/dry-run.ts';
import type { PincodeRecord } from '../src/places.ts';

const importId = new ObjectId();
const at = new Date('2026-12-01T00:00:00.000Z');
const place = { formerNames: [], retired: false, importId, updatedAt: at };

/** A small file: one state, one district, two sub-districts, two pincodes. */
function rows(): LocationRows {
  return {
    states: [{ code: 27, name: 'Maharashtra' }],
    districts: [{ code: 490, name: 'Pune', stateCode: 27 }],
    subDistricts: [
      { code: 4185, name: 'Haveli', districtCode: 490 },
      { code: 4186, name: 'Mulshi', districtCode: 490 },
    ],
    pincodes: [
      {
        pincode: '411001',
        states: [27],
        subDistricts: [{ code: 4185, villages: 12 }],
        primary: 4185,
      },
      {
        pincode: '412108',
        states: [27],
        subDistricts: [
          { code: 4185, villages: 3 },
          { code: 4186, villages: 9 },
        ],
        primary: 4186,
      },
    ],
  };
}

const counts = (of: LocationRows) => ({
  states: of.states.length,
  districts: of.districts.length,
  subDistricts: of.subDistricts.length,
  pincodes: of.pincodes.length,
});

const empty = (): MasterNow => ({
  states: new Map(),
  districts: new Map(),
  subDistricts: new Map(),
  pincodes: new Map(),
});

function pincodeRecord(row: LocationPincodeRow, extra: Partial<PincodeRecord> = {}): PincodeRecord {
  return {
    _id: row.pincode,
    states: row.states,
    subDistricts: row.subDistricts,
    dataPrimary: row.primary,
    primary: row.primary,
    primaryBy: 'data',
    review: row.subDistricts.length > 1,
    retired: false,
    importId,
    updatedAt: at,
    ...extra,
  };
}

/** The master as the small file would leave it. */
function masterOf(file: LocationRows): MasterNow {
  return {
    states: new Map(
      file.states.map((row) => [row.code, { _id: row.code, name: row.name, ...place }]),
    ),
    districts: new Map(
      file.districts.map((row) => [
        row.code,
        { _id: row.code, name: row.name, stateCode: row.stateCode, ...place },
      ]),
    ),
    subDistricts: new Map(
      file.subDistricts.map((row) => [
        row.code,
        { _id: row.code, name: row.name, districtCode: row.districtCode, stateCode: 27, ...place },
      ]),
    ),
    pincodes: new Map(file.pincodes.map((row) => [row.pincode, pincodeRecord(row)])),
  };
}

describe('assembleParts', () => {
  it('puts each kind’s rows together in the parts’ order', () => {
    const file = rows();
    const assembled = assembleParts([
      { kind: 'states', rows: file.states },
      { kind: 'subDistricts', rows: file.subDistricts.slice(0, 1) },
      { kind: 'districts', rows: file.districts },
      { kind: 'subDistricts', rows: file.subDistricts.slice(1) },
      { kind: 'pincodes', rows: file.pincodes },
    ]);
    expect(assembled).toEqual(file);
  });

  it('takes a part of many rows without spreading them', () => {
    const many = Array.from({ length: 200_000 }, (_, i) => ({
      code: i + 1,
      name: `Place ${String(i + 1)}`,
      districtCode: 1,
    }));
    expect(assembleParts([{ kind: 'subDistricts', rows: many }]).subDistricts).toHaveLength(
      200_000,
    );
  });
});

describe('dryRun', () => {
  it('counts a first import as all new, with its pincodes to look at', () => {
    const file = rows();
    const result = dryRun(file, empty(), counts(file));
    expect(result).toEqual({
      states: { added: 1, changed: 0, same: 0, missing: 0 },
      districts: { added: 1, changed: 0, same: 0, missing: 0 },
      subDistricts: { added: 2, changed: 0, same: 0, missing: 0 },
      pincodes: { added: 2, changed: 0, same: 0, missing: 0 },
      invalid: 0,
      errors: [],
      primaryDiffers: 0,
      unmapped: 0,
      review: 1,
      twoStates: 0,
    });
  });

  it('counts the same file again as the same', () => {
    const file = rows();
    const result = dryRun(file, masterOf(file), counts(file));
    expect(result.states).toEqual({ added: 0, changed: 0, same: 1, missing: 0 });
    expect(result.subDistricts).toEqual({ added: 0, changed: 0, same: 2, missing: 0 });
    expect(result.pincodes).toEqual({ added: 0, changed: 0, same: 2, missing: 0 });
    expect(result.invalid).toBe(0);
  });

  it('counts a new name, a move, a retired record back and the records the file has not', () => {
    const before = rows();
    const master = masterOf(before);
    const retired = master.subDistricts.get(4186);
    if (retired === undefined) throw new Error('fixture');
    (master.subDistricts as Map<number, typeof retired>).set(4186, { ...retired, retired: true });
    (master.pincodes as Map<string, PincodeRecord>).set(
      '411002',
      pincodeRecord({ pincode: '411002', states: [27], subDistricts: [], primary: null }),
    );
    const file = rows();
    file.states[0] = { code: 27, name: 'Maharashtra State' };
    const moved = file.pincodes[0];
    if (moved === undefined) throw new Error('fixture');
    file.pincodes[0] = { ...moved, subDistricts: [{ code: 4185, villages: 13 }] };

    const result = dryRun(file, master, counts(file));
    expect(result.states).toEqual({ added: 0, changed: 1, same: 0, missing: 0 });
    expect(result.subDistricts).toEqual({ added: 0, changed: 1, same: 1, missing: 0 });
    expect(result.pincodes).toEqual({ added: 0, changed: 1, same: 1, missing: 1 });
  });

  it('counts an Admin’s primary that the file’s differs from', () => {
    const file = rows();
    const master = masterOf(file);
    const several = file.pincodes[1];
    if (several === undefined) throw new Error('fixture');
    (master.pincodes as Map<string, PincodeRecord>).set(
      several.pincode,
      pincodeRecord(several, { primary: 4185, primaryBy: 'admin', review: false }),
    );
    const result = dryRun(file, master, counts(file));
    expect(result.primaryDiffers).toBe(1);
    // The data's primary is the same, so the place is too: an Admin's choice is no change.
    expect(result.pincodes.same).toBe(2);
  });

  it('counts the pincodes with no sub-district and in two states', () => {
    const file = rows();
    file.states.push({ code: 29, name: 'Karnataka' });
    file.pincodes.push(
      { pincode: '411099', states: [27], subDistricts: [], primary: null },
      {
        pincode: '413999',
        states: [27, 29],
        subDistricts: [{ code: 4185, villages: 1 }],
        primary: 4185,
      },
    );
    const result = dryRun(file, empty(), counts(file));
    expect(result.invalid).toBe(0);
    // 413999 has no sub-district in Karnataka: unmapped there (D-531 rule 4).
    expect(result.unmapped).toBe(2);
    expect(result.twoStates).toBe(1);
    // One sub-district in each state it has one in: nothing to look at there.
    expect(result.review).toBe(1);
  });

  it('finds the rows that are wrong, each once', () => {
    const file = rows();
    file.states.push({ code: 27, name: 'Twice' });
    file.districts.push({ code: 491, name: 'Nowhere', stateCode: 99 });
    file.districts.push({ code: 490, name: 'Pune again', stateCode: 27 });
    file.subDistricts.push({ code: 4185, name: 'Haveli again', districtCode: 490 });
    file.subDistricts.push({ code: 5000, name: 'Lost', districtCode: 777 });
    const pincode = (
      row: Partial<LocationPincodeRow> & { pincode: string },
    ): LocationPincodeRow => ({
      states: [27],
      subDistricts: [{ code: 4185, villages: 1 }],
      primary: 4185,
      ...row,
    });
    file.pincodes.push(
      pincode({ pincode: '411001' }),
      pincode({ pincode: '400001', states: [27, 27] }),
      pincode({ pincode: '400002', states: [34] }),
      pincode({
        pincode: '400003',
        subDistricts: [
          { code: 4185, villages: 1 },
          { code: 4185, villages: 2 },
        ],
      }),
      pincode({ pincode: '400004', subDistricts: [{ code: 5000, villages: 1 }], primary: 5000 }),
      pincode({ pincode: '400005', subDistricts: [], primary: 4185 }),
      pincode({ pincode: '400006', primary: null }),
      pincode({ pincode: '400007', primary: 4186 }),
    );
    file.states.push({ code: 33, name: 'Tamil Nadu' });
    file.districts.push({ code: 600, name: 'Chennai', stateCode: 33 });
    file.subDistricts.push({ code: 6000, name: 'Egmore', districtCode: 600 });
    file.pincodes.push(
      pincode({ pincode: '400008', subDistricts: [{ code: 6000, villages: 1 }], primary: 6000 }),
    );

    const result = dryRun(file, empty(), counts(file));
    expect(result.errors.map(({ kind, key }) => `${kind}:${key}`)).toEqual([
      'states:27',
      'districts:491',
      'districts:490',
      'subDistricts:4185',
      'subDistricts:5000',
      'pincodes:411001',
      'pincodes:400001',
      'pincodes:400002',
      'pincodes:400003',
      'pincodes:400004',
      'pincodes:400005',
      'pincodes:400006',
      'pincodes:400007',
      'pincodes:400008',
    ]);
    expect(result.errors.map(({ message }) => message)).toEqual([
      'This state is in the file twice.',
      'Its state 99 is not in the file.',
      'This district is in the file twice.',
      'This sub-district is in the file twice.',
      'Its district 777 is not in the file.',
      'This pincode is in the file twice (D-016 rule 6).',
      'A state is in its list twice.',
      'Its state 34 is not in the file.',
      'A sub-district is in its list twice.',
      'Its sub-district 5000 is not in the file.',
      'It has a primary but no sub-district.',
      'It has sub-districts but no primary.',
      'Its primary is not one of its sub-districts.',
      'Its sub-district 6000 is in a state it does not list.',
    ]);
    expect(result.invalid).toBe(14);
  });

  it('finds a count that is not the import’s', () => {
    const file = rows();
    const result = dryRun(file, empty(), { ...counts(file), pincodes: 3 });
    expect(result.invalid).toBe(1);
    expect(result.errors).toEqual([
      { kind: 'pincodes', key: '', message: 'The file has 2 rows, not 3.' },
    ]);
  });

  it('shows the first errors only, and counts them all', () => {
    const file = rows();
    for (let i = 0; i < LOCATION_ERRORS_SHOWN + 20; i += 1) {
      file.districts.push({ code: 1000 + i, name: `District ${String(i)}`, stateCode: 99 });
    }
    const result = dryRun(file, empty(), counts(file));
    expect(result.invalid).toBe(LOCATION_ERRORS_SHOWN + 20);
    expect(result.errors).toHaveLength(LOCATION_ERRORS_SHOWN);
  });

  it('runs over the whole of India in one pass', () => {
    const file: LocationRows = {
      states: [{ code: 1, name: 'State' }],
      districts: [{ code: 1, name: 'District', stateCode: 1 }],
      subDistricts: Array.from({ length: 7_200 }, (_, i) => ({
        code: i + 1,
        name: `Sub-district ${String(i + 1)}`,
        districtCode: 1,
      })),
      pincodes: Array.from({ length: 20_000 }, (_, i) => ({
        pincode: String(100_000 + i),
        states: [1],
        subDistricts: [{ code: (i % 7_200) + 1, villages: 1 }],
        primary: (i % 7_200) + 1,
      })),
    };
    const began = performance.now();
    const result = dryRun(file, empty(), counts(file));
    expect(result.invalid).toBe(0);
    expect(result.pincodes.added).toBe(20_000);
    expect(performance.now() - began).toBeLessThan(2_000);
  });
});

describe('samePincode', () => {
  const row: LocationPincodeRow = {
    pincode: '412108',
    states: [27],
    subDistricts: [
      { code: 4185, villages: 3 },
      { code: 4186, villages: 9 },
    ],
    primary: 4186,
  };
  const stateOf = (code: number) => ({ 4185: 27, 4186: 27, 5501: 29 })[code];

  it('is the same when its states, sub-districts and data’s primary are', () => {
    expect(
      samePincode(pincodeRecord(row, { primary: 4185, primaryBy: 'admin' }), row, stateOf, stateOf),
    ).toBe(true);
  });

  it('is the same for two states when each state’s data primary is (D-531 rule 4)', () => {
    const two: LocationPincodeRow = {
      ...row,
      states: [27, 29],
      subDistricts: [...row.subDistricts, { code: 5501, villages: 20 }],
      primary: 5501,
    };
    const karnataka = {
      state: 29,
      dataPrimary: 5501,
      primary: 5501,
      primaryBy: 'data' as const,
      review: false,
    };
    const others = [karnataka];
    expect(
      samePincode(pincodeRecord(two, { dataPrimary: 4186, others }), two, stateOf, stateOf),
    ).toBe(true);
    // Before its migration it has no `others`: a change, which the apply writes in D-531's shape.
    expect(samePincode(pincodeRecord(two, { dataPrimary: 4186 }), two, stateOf, stateOf)).toBe(
      false,
    );
    expect(
      samePincode(
        pincodeRecord(two, { dataPrimary: 4186, others: [{ ...karnataka, dataPrimary: null }] }),
        two,
        stateOf,
        stateOf,
      ),
    ).toBe(false);
  });

  it('differs by a state, a sub-district, a village count or the data’s primary', () => {
    expect(samePincode(pincodeRecord({ ...row, states: [27, 29] }), row, stateOf, stateOf)).toBe(
      false,
    );
    expect(
      samePincode(
        pincodeRecord({ ...row, subDistricts: [{ code: 4185, villages: 3 }] }),
        row,
        stateOf,
        stateOf,
      ),
    ).toBe(false);
    expect(
      samePincode(
        pincodeRecord({
          ...row,
          subDistricts: [
            { code: 4185, villages: 3 },
            { code: 4186, villages: 8 },
          ],
        }),
        row,
        stateOf,
        stateOf,
      ),
    ).toBe(false);
    expect(samePincode(pincodeRecord(row, { dataPrimary: 4185 }), row, stateOf, stateOf)).toBe(
      false,
    );
  });

  it('differs when the file no longer has an Admin’s primary in that state, though its row is the same', () => {
    const chosen = pincodeRecord(row, { primary: 4185, primaryBy: 'admin' });
    const goneFrom = (code: number, now?: number) => (one: number) =>
      one === code ? now : stateOf(one);
    expect(samePincode(chosen, row, stateOf, goneFrom(4185))).toBe(false);
    expect(samePincode(chosen, row, stateOf, goneFrom(4185, 29))).toBe(false);
    // One that the data gave is made again from the row: nothing to look for.
    expect(samePincode(pincodeRecord(row), row, stateOf, goneFrom(4186))).toBe(true);
    // The other state's own is looked at too.
    const two: LocationPincodeRow = { ...row, states: [27, 29] };
    const mapped = pincodeRecord(two, {
      others: [{ state: 29, dataPrimary: null, primary: 5501, primaryBy: 'admin', review: false }],
    });
    expect(samePincode(mapped, two, stateOf, stateOf)).toBe(true);
    expect(samePincode(mapped, two, stateOf, goneFrom(5501))).toBe(false);
  });
});

describe('placesInUseHit', () => {
  /** Pune and Haveli in Maharashtra, and Belagavi with Khanapur in Karnataka. */
  const file = (): LocationRows => ({
    states: [
      { code: 27, name: 'Maharashtra' },
      { code: 29, name: 'Karnataka' },
    ],
    districts: [
      { code: 490, name: 'Pune', stateCode: 27 },
      { code: 491, name: 'Satara', stateCode: 27 },
      { code: 550, name: 'Belagavi', stateCode: 29 },
    ],
    subDistricts: [
      { code: 4185, name: 'Haveli', districtCode: 490 },
      { code: 4186, name: 'Mulshi', districtCode: 490 },
      { code: 5501, name: 'Khanapur', districtCode: 550 },
    ],
    pincodes: [],
  });
  const used = (level: AreaLevel, ...codes: number[]) => codes.map((code) => ({ level, code }));
  const all = [
    ...used('subDistrict', 5501, 4186, 4185),
    ...used('district', 550, 490),
    ...used('state', 29, 27),
  ];

  it('is nothing while the file has every place in use where it is', () => {
    expect(placesInUseHit(file(), masterOf(file()), all)).toBeUndefined();
    expect(placesInUseHit(file(), empty(), all)).toBeUndefined();
    // Names change, and places nobody uses move or go: nothing to say of either.
    const next = file();
    next.districts[0] = { code: 490, name: 'Pune City', stateCode: 27 };
    next.districts[1] = { code: 491, name: 'Satara', stateCode: 29 };
    next.subDistricts = next.subDistricts.filter((row) => row.code !== 4186);
    const unused = all.filter((place) => place.code !== 4186);
    expect(placesInUseHit(next, masterOf(file()), unused)).toBeUndefined();
  });

  it('names those the file has not first, then those it has elsewhere, from the widest level', () => {
    const next = file();
    next.states = [
      { code: 27, name: 'Maharashtra' },
      { code: 30, name: 'Goa' },
    ];
    next.districts = [
      { code: 491, name: 'Satara', stateCode: 27 },
      { code: 550, name: 'Belgaum', stateCode: 30 },
    ];
    next.subDistricts = [
      { code: 4185, name: 'Haveli', districtCode: 491 },
      { code: 5501, name: 'Khanapur', districtCode: 550 },
    ];
    expect(placesInUseHit(next, masterOf(file()), all)).toEqual({
      missing: 3,
      moved: 3,
      places: [
        { level: 'state', code: 29, name: 'Karnataka', before: '', now: null },
        { level: 'district', code: 490, name: 'Pune', before: 'Maharashtra', now: null },
        {
          level: 'subDistrict',
          code: 4186,
          name: 'Mulshi',
          before: 'Pune, Maharashtra',
          now: null,
        },
        { level: 'district', code: 550, name: 'Belagavi', before: 'Karnataka', now: 'Goa' },
        {
          level: 'subDistrict',
          code: 4185,
          name: 'Haveli',
          before: 'Pune, Maharashtra',
          now: 'Satara, Maharashtra',
        },
        {
          level: 'subDistrict',
          code: 5501,
          name: 'Khanapur',
          before: 'Belagavi, Karnataka',
          now: 'Belgaum, Goa',
        },
      ],
    });
  });

  it('says nothing again of one that is retired already, but of one that comes back elsewhere', () => {
    const master = masterOf(file());
    const mulshi = master.subDistricts.get(4186);
    if (mulshi === undefined) throw new Error('fixture');
    const retired: MasterNow = {
      ...master,
      subDistricts: new Map([...master.subDistricts, [4186, { ...mulshi, retired: true }]]),
    };
    const gone = file();
    gone.subDistricts = gone.subDistricts.filter((row) => row.code !== 4186);
    expect(placesInUseHit(gone, retired, used('subDistrict', 4186))).toBeUndefined();
    const back = file();
    back.subDistricts[1] = { code: 4186, name: 'Mulshi', districtCode: 491 };
    expect(placesInUseHit(back, retired, used('subDistrict', 4186))).toMatchObject({
      missing: 0,
      moved: 1,
      places: [{ code: 4186, now: 'Satara, Maharashtra' }],
    });
  });

  it('names a parent that the file does not have by its code: that is an error of the dry run', () => {
    const next = file();
    next.subDistricts[0] = { code: 4185, name: 'Haveli', districtCode: 999 };
    next.districts[2] = { code: 550, name: 'Belagavi', stateCode: 98 };
    expect(
      placesInUseHit(next, masterOf(file()), [
        ...used('subDistrict', 4185),
        ...used('district', 550),
      ])?.places.map(({ code, now }) => [code, now]),
    ).toEqual([
      [550, '98'],
      [4185, '999'],
    ]);
  });

  it('counts them all, and names the first', () => {
    const many = file();
    many.subDistricts = Array.from({ length: LOCATION_PLACES_SHOWN + 5 }, (_, i) => ({
      code: 100 + i,
      name: `Place ${String(i)}`,
      districtCode: 490,
    }));
    const next = file();
    const hit = placesInUseHit(
      next,
      masterOf(many),
      used('subDistrict', ...many.subDistricts.map((row) => row.code)),
    );
    expect(hit?.missing).toBe(LOCATION_PLACES_SHOWN + 5);
    expect(hit?.places).toHaveLength(LOCATION_PLACES_SHOWN);
    expect(hit?.places[0]?.code).toBe(100);
  });
});
