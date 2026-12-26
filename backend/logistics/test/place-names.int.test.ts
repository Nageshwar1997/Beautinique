import { createFakeClock } from '@beautinique/shared-clock';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { logisticsFacade, PLACES_MAX } from '../src/facade.ts';
import { namedPlaces, type PlaceRef } from '../src/place-names.ts';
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
