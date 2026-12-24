import { ObjectId, type Document } from 'mongodb';
import { describe, expect, it } from 'vitest';

import type { LocationRows, MasterNow } from '../src/dry-run.ts';
import { APPLY_BATCH, applyPlan, type ApplyStep } from '../src/imports.ts';
import type {
  DistrictRecord,
  PincodeRecord,
  StateRecord,
  SubDistrictRecord,
} from '../src/places.ts';

const before = new ObjectId();
const importId = new ObjectId();
const then = new Date('2026-11-01T00:00:00.000Z');
const now = new Date('2026-12-20T10:00:00.000Z');
const kept = { formerNames: [], retired: false, importId: before, updatedAt: then };
const stamp = { retired: false, importId, updatedAt: now };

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

interface Master {
  states: Map<number, StateRecord>;
  districts: Map<number, DistrictRecord>;
  subDistricts: Map<number, SubDistrictRecord>;
  pincodes: Map<string, PincodeRecord>;
}

const empty = (): Master => ({
  states: new Map(),
  districts: new Map(),
  subDistricts: new Map(),
  pincodes: new Map(),
});

/** The master as the small file left it, at the import before. */
function masterOf(file: LocationRows): Master {
  return {
    states: new Map(
      file.states.map((row) => [row.code, { _id: row.code, name: row.name, ...kept }]),
    ),
    districts: new Map(
      file.districts.map((row) => [
        row.code,
        { _id: row.code, name: row.name, stateCode: row.stateCode, ...kept },
      ]),
    ),
    subDistricts: new Map(
      file.subDistricts.map((row) => [
        row.code,
        { _id: row.code, name: row.name, districtCode: row.districtCode, stateCode: 27, ...kept },
      ]),
    ),
    pincodes: new Map(
      file.pincodes.map((row) => [
        row.pincode,
        {
          _id: row.pincode,
          states: row.states,
          subDistricts: row.subDistricts,
          dataPrimary: row.primary,
          primary: row.primary,
          primaryBy: 'data' as const,
          review: row.subDistricts.length > 1,
          retired: false,
          importId: before,
          updatedAt: then,
        },
      ]),
    ),
  };
}

const plan = (file: LocationRows, master: MasterNow): ApplyStep[] =>
  applyPlan(file, master, importId, now);

/** The one update of a pincode in a plan. */
function pincodeUpdate(steps: ApplyStep[], pincode: string): Document | undefined {
  for (const step of steps) {
    for (const op of step.ops) {
      if ('updateOne' in op && op.updateOne.filter['_id'] === pincode) return op.updateOne.update;
    }
  }
  return undefined;
}

describe('applyPlan', () => {
  it('writes every row of a first import, new records with an empty name history', () => {
    const steps = plan(rows(), empty());
    expect(steps.map(({ collection, rows: count }) => [collection, count])).toEqual([
      ['states', 1],
      ['districts', 1],
      ['sub_districts', 2],
      ['pincodes', 2],
    ]);
    expect(steps[0]?.ops).toEqual([
      {
        updateOne: {
          filter: { _id: 27 },
          update: { $set: { name: 'Maharashtra', ...stamp }, $setOnInsert: { formerNames: [] } },
          upsert: true,
        },
      },
    ]);
    // A sub-district keeps its state, through its district, for the lookups by state.
    expect(steps[2]?.ops[0]).toMatchObject({
      updateOne: { update: { $set: { districtCode: 490, stateCode: 27 } } },
    });
    expect(pincodeUpdate(steps, '412108')).toEqual({
      $set: {
        states: [27],
        subDistricts: [
          { code: 4185, villages: 3 },
          { code: 4186, villages: 9 },
        ],
        dataPrimary: 4186,
        primary: 4186,
        primaryBy: 'data',
        review: true,
        ...stamp,
      },
    });
  });

  it('writes a changed pincode only as the plan read it, so an Admin’s change after it stays', () => {
    const file = rows();
    const master = masterOf(file);
    file.pincodes[0] = {
      pincode: '411001',
      states: [27],
      subDistricts: [{ code: 4185, villages: 13 }],
      primary: 4185,
    };
    file.pincodes.push({ pincode: '411099', states: [27], subDistricts: [], primary: null });
    const steps = plan(file, master);
    expect(steps.map(({ collection, guarded }) => [collection, guarded])).toEqual([
      ['pincodes', true],
    ]);
    const filters = steps[0]?.ops.map((op) => ('updateOne' in op ? op.updateOne : undefined));
    expect(filters?.map((one) => [one?.filter, one?.upsert])).toEqual([
      [{ _id: '411001', updatedAt: then }, false],
      [{ _id: '411099' }, true],
    ]);
  });

  it('keeps a primary in each state of a pincode of two (D-531 rule 4)', () => {
    const file = rows();
    file.states.push({ code: 29, name: 'Karnataka' });
    file.districts.push({ code: 550, name: 'Belagavi', stateCode: 29 });
    file.subDistricts.push({ code: 5501, name: 'Khanapur', districtCode: 550 });
    file.pincodes[1] = {
      pincode: '412108',
      states: [27, 29],
      subDistricts: [
        { code: 4185, villages: 3 },
        { code: 5501, villages: 9 },
      ],
      primary: 5501,
    };
    const first = pincodeUpdate(plan(file, empty()), '412108');
    expect(first).toEqual({
      $set: {
        states: [27, 29],
        subDistricts: [
          { code: 4185, villages: 3 },
          { code: 5501, villages: 9 },
        ],
        dataPrimary: 4185,
        primary: 4185,
        primaryBy: 'data',
        review: false,
        others: [{ state: 29, dataPrimary: 5501, primary: 5501, primaryBy: 'data', review: false }],
        ...stamp,
      },
    });

    // The next file has it in one state again: its `others` go.
    const master = masterOf(rows());
    const record = master.pincodes.get('412108');
    if (record === undefined) throw new Error('fixture');
    master.pincodes.set('412108', {
      ...record,
      states: [27, 29],
      others: [{ state: 29, dataPrimary: null, primary: null, primaryBy: 'data', review: false }],
    });
    const again = pincodeUpdate(plan(rows(), master), '412108');
    expect(again?.['$set']).not.toHaveProperty('others');
    expect(again?.['$unset']).toEqual({ others: '' });
  });

  it('writes nothing for the same file again', () => {
    const file = rows();
    expect(plan(file, masterOf(file))).toEqual([]);
  });

  it('keeps the old name with its end when a name changes', () => {
    const file = rows();
    const master = masterOf(file);
    file.districts[0] = { code: 490, name: 'Pune City', stateCode: 27 };
    expect(plan(file, master)).toEqual([
      {
        collection: 'districts',
        rows: 1,
        guarded: false,
        ops: [
          {
            updateOne: {
              filter: { _id: 490 },
              update: {
                $set: { name: 'Pune City', stateCode: 27, ...stamp },
                $push: { formerNames: { name: 'Pune', until: now } },
              },
            },
          },
        ],
      },
    ]);
  });

  it('moves a sub-district with its district’s new state, without a name history', () => {
    const file = rows();
    const master = masterOf(file);
    file.states.push({ code: 36, name: 'Telangana' });
    file.districts[0] = { code: 490, name: 'Pune', stateCode: 36 };
    const steps = plan(file, master);
    const subDistricts = steps.find((step) => step.collection === 'sub_districts');
    expect(subDistricts?.rows).toBe(2);
    expect(subDistricts?.ops[0]).toEqual({
      updateOne: {
        filter: { _id: 4185 },
        update: { $set: { name: 'Haveli', districtCode: 490, stateCode: 36, ...stamp } },
      },
    });
  });

  it('brings a retired record back', () => {
    const file = rows();
    const master = masterOf(file);
    const state = master.states.get(27);
    if (state === undefined) throw new Error('fixture');
    master.states.set(27, { ...state, retired: true });
    expect(plan(file, master)).toEqual([
      {
        collection: 'states',
        rows: 1,
        guarded: false,
        ops: [
          {
            updateOne: { filter: { _id: 27 }, update: { $set: { name: 'Maharashtra', ...stamp } } },
          },
        ],
      },
    ]);
  });

  it('keeps an Admin’s primary and its look, unless the sub-districts change', () => {
    const file = rows();
    const master = masterOf(file);
    const several = master.pincodes.get('412108');
    if (several === undefined) throw new Error('fixture');
    master.pincodes.set('412108', { ...several, primary: 4185, primaryBy: 'admin', review: false });

    // Only a village count changes: the Admin's primary stays, and so does "Needs a look" being done.
    const counted = rows();
    counted.pincodes[1] = {
      pincode: '412108',
      states: [27],
      subDistricts: [
        { code: 4185, villages: 4 },
        { code: 4186, villages: 9 },
      ],
      primary: 4186,
    };
    const update = pincodeUpdate(plan(counted, master), '412108');
    expect(update?.['$set']).toMatchObject({
      dataPrimary: 4186,
      primary: 4185,
      primaryBy: 'admin',
      review: false,
    });

    // A sub-district comes in: it needs a look again, and the Admin's primary still stays.
    const grown = rows();
    grown.subDistricts.push({ code: 4187, name: 'Maval', districtCode: 490 });
    grown.pincodes[1] = {
      pincode: '412108',
      states: [27],
      subDistricts: [
        { code: 4185, villages: 3 },
        { code: 4186, villages: 9 },
        { code: 4187, villages: 1 },
      ],
      primary: 4186,
    };
    const again = pincodeUpdate(plan(grown, master), '412108');
    expect(again?.['$set']).toMatchObject({ primary: 4185, primaryBy: 'admin', review: true });
  });

  it('drops an Admin’s primary whose sub-district the file has not, or has in another state (D-531 rule 2)', () => {
    // Mulshi serves 411001, whose data has only Haveli, and 411099, which has no data at all.
    const file = rows();
    file.pincodes.push({ pincode: '411099', states: [27], subDistricts: [], primary: null });
    const chosen = (primary: number): Master => {
      const master = masterOf(file);
      for (const pincode of ['411001', '411099']) {
        const record = master.pincodes.get(pincode);
        if (record === undefined) throw new Error('fixture');
        master.pincodes.set(pincode, { ...record, primary, primaryBy: 'admin' });
      }
      return master;
    };
    expect(plan(file, chosen(4186))).toEqual([]);

    const gone: LocationRows = {
      ...file,
      subDistricts: file.subDistricts.slice(0, 1),
      pincodes: file.pincodes.filter((row) => row.pincode !== '412108'),
    };
    const elsewhere: LocationRows = {
      ...file,
      states: [...file.states, { code: 29, name: 'Karnataka' }],
      districts: [...file.districts, { code: 550, name: 'Belagavi', stateCode: 29 }],
      subDistricts: [
        { code: 4185, name: 'Haveli', districtCode: 490 },
        { code: 4186, name: 'Mulshi', districtCode: 550 },
      ],
      pincodes: file.pincodes.filter((row) => row.pincode !== '412108'),
    };
    for (const next of [gone, elsewhere]) {
      const steps = plan(next, chosen(4186));
      expect(pincodeUpdate(steps, '411001')?.['$set']).toMatchObject({
        dataPrimary: 4185,
        primary: 4185,
        primaryBy: 'data',
        review: true,
      });
      // With nothing in the data it is back in "No mapping".
      expect(pincodeUpdate(steps, '411099')?.['$set']).toMatchObject({
        dataPrimary: null,
        primary: null,
        primaryBy: 'data',
        review: false,
      });
    }
  });

  it('follows the data’s primary when no Admin chose one', () => {
    const file = rows();
    const master = masterOf(file);
    file.pincodes[1] = {
      pincode: '412108',
      states: [27],
      subDistricts: [
        { code: 4185, villages: 10 },
        { code: 4186, villages: 9 },
      ],
      primary: 4185,
    };
    expect(pincodeUpdate(plan(file, master), '412108')?.['$set']).toMatchObject({
      dataPrimary: 4185,
      primary: 4185,
      review: true,
    });
  });

  it('retires the records the file has not, after all the writes', () => {
    const file = rows();
    const master = masterOf(file);
    master.pincodes.set('411099', {
      _id: '411099',
      states: [27],
      subDistricts: [],
      dataPrimary: null,
      primary: null,
      primaryBy: 'data',
      review: false,
      retired: false,
      importId: before,
      updatedAt: then,
    });
    const district = master.districts.get(490);
    if (district === undefined) throw new Error('fixture');
    master.districts.set(491, { ...district, _id: 491, name: 'Old', retired: true });
    file.states[0] = { code: 27, name: 'Maharashtra State' };
    const steps = plan(file, master);
    expect(steps.map(({ collection }) => collection)).toEqual(['states', 'pincodes']);
    expect(steps[1]).toEqual({
      collection: 'pincodes',
      rows: 1,
      guarded: false,
      ops: [
        {
          updateMany: {
            filter: { _id: { $in: ['411099'] }, retired: false },
            update: { $set: { retired: true, updatedAt: now } },
          },
        },
      ],
    });
  });

  it('writes in batches, the whole of India in one plan', () => {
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
    const steps = plan(file, empty());
    expect(performance.now() - began).toBeLessThan(2_000);
    expect(steps.every((step) => step.ops.length <= APPLY_BATCH)).toBe(true);
    expect(steps.reduce((sum, step) => sum + step.rows, 0)).toBe(27_202);
    expect(steps.filter((step) => step.collection === 'pincodes')).toHaveLength(
      Math.ceil(20_000 / APPLY_BATCH),
    );
  });
});
