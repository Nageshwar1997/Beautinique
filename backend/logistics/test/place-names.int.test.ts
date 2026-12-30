import { createFakeClock } from '@beautinique/shared-clock';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  AREA_SWITCHES,
  WAREHOUSES,
  type SwitchRecord,
  type WarehouseRecord,
} from '../src/areas.ts';
import { logisticsFacade, PLACES_MAX } from '../src/facade.ts';
import { namedPlaces, placesInside, statesOfStore, type PlaceRef } from '../src/place-names.ts';
import { DISTRICTS, STATES, SUB_DISTRICTS } from '../src/places.ts';
import { openBench, type Bench } from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';
import { putPlaces } from './utils/parts.ts';

const runs = await integrationRuns('place-names.int.test.ts');
const NOW = new Date('2026-12-26T06:00:00.000Z');
const clock = createFakeClock(NOW);

describe.skipIf(!runs)("identity's question for the staff's places (D-545)", () => {
  let bench: Bench;
  const { input, output } = logisticsFacade.methods.placesOf;

  const ask = async (...places: PlaceRef[]) =>
    output.parse(await namedPlaces(bench.db, input.parse({ places }).places));

  beforeAll(async () => {
    bench = await openBench('place_names', clock);
    await putPlaces(bench.db, NOW, {
      states: [[27, 'Maharashtra']],
      districts: [
        [490, 'Pune', 27],
        // Its state is not in the master: a name above it is left out, never made up.
        [700, 'Lost', 99],
      ],
      subDistricts: [
        [4185, 'Haveli', 490, 27],
        [4186, 'Mulshi', 490, 27],
      ],
    });
    await bench.db
      .collection<{ _id: number }>(SUB_DISTRICTS)
      .updateOne({ _id: 4186 }, { $set: { retired: true } });
  });

  afterAll(async () => {
    await bench.close();
  });

  it('answers each place by name, where it is, and the area that a grant reaches it through', async () => {
    expect(
      await ask(
        { level: 'subDistrict', code: 4185 },
        { level: 'district', code: 490 },
        { level: 'state', code: 27 },
      ),
    ).toEqual([
      {
        level: 'subDistrict',
        code: 4185,
        name: 'Haveli',
        within: 'Pune, Maharashtra',
        retired: false,
        area: { state: '27', district: '490', subDistrict: '4185' },
      },
      {
        level: 'district',
        code: 490,
        name: 'Pune',
        within: 'Maharashtra',
        retired: false,
        area: { state: '27', district: '490' },
      },
      {
        level: 'state',
        code: 27,
        name: 'Maharashtra',
        within: '',
        retired: false,
        area: { state: '27' },
      },
    ]);
  });

  it('a code of another level is not that place, one it never had is left out, and each is there once', async () => {
    expect(await ask({ level: 'state', code: 490 }, { level: 'district', code: 4185 })).toEqual([]);
    expect(
      await ask({ level: 'subDistrict', code: 27 }, { level: 'subDistrict', code: 9 }),
    ).toEqual([]);
    expect(await ask()).toEqual([]);
    const twice = await ask({ level: 'state', code: 27 }, { level: 'state', code: 27 });
    expect(twice).toHaveLength(1);
  });

  it('a retired place still has its name, and says that it is retired', async () => {
    expect(await ask({ level: 'subDistrict', code: 4186 })).toMatchObject([
      { name: 'Mulshi', retired: true, within: 'Pune, Maharashtra' },
    ]);
  });

  it('a place whose state is not there answers without that name', async () => {
    expect(await ask({ level: 'district', code: 700 })).toMatchObject([
      { name: 'Lost', within: '', area: { state: '99', district: '700' } },
    ]);
  });

  it('asks the database once for each level, however many places are asked for', async () => {
    const reads: string[] = [];
    const db = new Proxy(bench.db, {
      get(target, key) {
        if (key !== 'collection') return Reflect.get(target, key) as unknown;
        return (name: string) => {
          reads.push(name);
          return target.collection(name);
        };
      },
    });
    await namedPlaces(
      db,
      Array.from({ length: PLACES_MAX }, (_, index) => ({
        level: 'subDistrict' as const,
        code: 4001 + index,
      })),
    );
    expect(reads).toEqual([SUB_DISTRICTS, DISTRICTS, STATES]);
  });

  it('takes a list of places and nothing else, of at most 200', () => {
    const issues = (value: unknown) =>
      input.safeParse(value).error?.issues.map((issue) => issue.message);
    const place = { level: 'state', code: 27 };
    expect(issues({ places: Array.from({ length: PLACES_MAX }, () => place) })).toBeUndefined();
    expect(issues({ places: Array.from({ length: PLACES_MAX + 1 }, () => place) })).toEqual([
      'places has at most 200.',
    ]);
    expect(issues({ places: [{ level: 'hub', code: 27 }] })).toEqual([
      'level is a level of an area.',
    ]);
    expect(issues({ places: [{ level: 'state', code: 0 }] })).toEqual([
      'code is an LGD code of 1 or more.',
    ]);
    expect(issues({ places: [], extra: 1 })).toEqual([
      'placesOf takes { places } and nothing else.',
    ]);
  });
});

describe.skipIf(!runs)("identity's question for the places inside others (D-547)", () => {
  let bench: Bench;
  const { input, output } = logisticsFacade.methods.placesInside;
  type Level = 'district' | 'subDistrict';
  const ask = async (level: Level, ...within: { level: 'state' | 'district'; code: number }[]) =>
    output.parse(await placesInside(bench.db, input.parse({ level, within })));
  const namesOf = (places: { name: string }[]) => places.map(({ name }) => name).sort();
  const MAHARASHTRA = { level: 'state', code: 27 } as const;
  const GUJARAT = { level: 'state', code: 24 } as const;
  const PUNE = { level: 'district', code: 490 } as const;

  beforeAll(async () => {
    bench = await openBench('places_inside', clock);
    await putPlaces(bench.db, NOW, {
      states: [
        [27, 'Maharashtra'],
        [24, 'Gujarat'],
      ],
      districts: [
        [490, 'Pune', 27],
        [487, 'Nashik', 27],
        [459, 'Surat', 24],
      ],
      subDistricts: [
        [4185, 'Haveli', 490, 27],
        [4186, 'Mulshi', 490, 27],
        [4160, 'Niphad', 487, 27],
        [3990, 'Choryasi', 459, 24],
      ],
    });
    await bench.db
      .collection<{ _id: number }>(SUB_DISTRICTS)
      .updateOne({ _id: 4186 }, { $set: { retired: true } });
    const put = (
      level: Level | 'state',
      code: number,
      districtCode: number | null,
      on: boolean,
    ) => ({
      _id: `${level}:${String(code)}`,
      level,
      code,
      stateCode: 27,
      districtCode,
      on,
      changedAt: NOW,
      changedBy: null,
      version: 1,
    });
    await bench.db
      .collection<SwitchRecord>(AREA_SWITCHES)
      .insertMany([
        put('state', 27, null, true),
        put('district', 490, 490, true),
        put('district', 487, 487, false),
        put('subDistrict', 4185, 490, true),
        put('subDistrict', 4160, 487, false),
      ]);
  });

  afterAll(async () => {
    await bench.close();
  });

  it('a state’s districts and sub-districts, each with its own switch, the retired ones too', async () => {
    const districts = await ask('district', MAHARASHTRA);
    expect(namesOf(districts)).toEqual(['Nashik', 'Pune']);
    expect(districts.find(({ code }) => code === 490)).toEqual({
      level: 'district',
      code: 490,
      name: 'Pune',
      within: 'Maharashtra',
      retired: false,
      area: { state: '27', district: '490' },
      on: true,
    });
    const inside = await ask('subDistrict', MAHARASHTRA);
    expect(namesOf(inside)).toEqual(['Haveli', 'Mulshi', 'Niphad']);
    expect(inside.filter(({ on }) => on).map(({ name }) => name)).toEqual(['Haveli']);
    expect(inside.find(({ code }) => code === 4186)).toEqual({
      level: 'subDistrict',
      code: 4186,
      name: 'Mulshi',
      within: 'Pune, Maharashtra',
      retired: true,
      area: { state: '27', district: '490', subDistrict: '4186' },
      on: false,
    });
  });

  it('a district’s sub-districts, those of more than one place, and none of nowhere', async () => {
    expect(namesOf(await ask('subDistrict', PUNE))).toEqual(['Haveli', 'Mulshi']);
    expect(namesOf(await ask('subDistrict', PUNE, GUJARAT))).toEqual([
      'Choryasi',
      'Haveli',
      'Mulshi',
    ]);
    // In both of them, and there once.
    expect(namesOf(await ask('subDistrict', PUNE, MAHARASHTRA))).toEqual([
      'Haveli',
      'Mulshi',
      'Niphad',
    ]);
    // A district is inside itself.
    expect(namesOf(await ask('district', PUNE))).toEqual(['Pune']);
    expect(await ask('district')).toEqual([]);
    expect(await ask('subDistrict', { level: 'state', code: 99 })).toEqual([]);
    // A state and a district may have the same code: the level says which is meant.
    expect(await ask('subDistrict', { level: 'district', code: 27 })).toEqual([]);
  });

  it('takes a level and at most 200 places above it, and nothing else', () => {
    const issues = (value: unknown) => input.safeParse(value).error?.issues.map((one) => one.path);
    const many = (length: number) => Array.from({ length }, () => PUNE);
    expect(issues({ level: 'district', within: many(PLACES_MAX) })).toBeUndefined();
    expect(issues({ level: 'district', within: many(PLACES_MAX + 1) })).toEqual([['within']]);
    expect(issues({ level: 'state', within: [] })).toEqual([['level']]);
    expect(issues({ level: 'district', within: [{ level: 'subDistrict', code: 1 }] })).toEqual([
      ['within', 0, 'level'],
    ]);
    expect(issues({ level: 'district', within: [], extra: 1 })).toEqual([[]]);
  });
});

describe.skipIf(!runs)("catalog's question for the states of the store (D-552)", () => {
  let bench: Bench;
  const { input, output } = logisticsFacade.methods.states;
  const ask = async () => {
    input.parse({});
    return output.parse(await statesOfStore(bench.db));
  };

  beforeAll(async () => {
    bench = await openBench('states', clock);
    await putPlaces(bench.db, NOW, {
      states: [
        [27, 'Maharashtra'],
        [24, 'Gujarat'],
        [29, 'Karnataka'],
        [38, 'Old Territory'],
      ],
      districts: [[490, 'Pune', 27]],
      subDistricts: [[4185, 'Haveli', 490, 27]],
    });
    await bench.db
      .collection<{ _id: number }>(STATES)
      .updateOne({ _id: 38 }, { $set: { retired: true } });
  });

  afterAll(async () => {
    await bench.close();
  });

  it('every state of the last import, by name, with an open warehouse or not; one that closed does not count', async () => {
    const none = [
      { code: 24, name: 'Gujarat', warehouse: false },
      { code: 29, name: 'Karnataka', warehouse: false },
      { code: 27, name: 'Maharashtra', warehouse: false },
    ];
    expect(await ask()).toEqual(none);
    const site = (stateCode: number, districtCode: number, archived: boolean) =>
      ({ stateCode, districtCode, archived }) as WarehouseRecord;
    await bench.db.collection<WarehouseRecord>(WAREHOUSES).insertMany(
      // The state's switch is not asked: a seller registers there before it is on.
      [site(27, 490, false), site(27, 487, false), site(29, 560, true), site(38, 700, false)],
      { bypassDocumentValidation: true },
    );
    expect(await ask()).toEqual(
      none.map((state) => (state.code === 27 ? { ...state, warehouse: true } : state)),
    );
  });

  it('takes nothing', () => {
    expect(input.safeParse({ stateCode: 27 }).success).toBe(false);
  });
});
