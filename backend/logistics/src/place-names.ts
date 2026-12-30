import { timeOf } from '@beautinique/backend-mongo';
import type { AreaLevel } from '@beautinique/shared-contracts';
import type { Db } from 'mongodb';

import { AREA_SWITCHES, WAREHOUSES, type SwitchRecord, type WarehouseRecord } from './areas.ts';
import {
  DISTRICTS,
  STATES,
  SUB_DISTRICTS,
  type DistrictRecord,
  type StateRecord,
  type SubDistrictRecord,
} from './places.ts';

export interface PlaceRef {
  level: AreaLevel;
  code: number;
}

/** A place by name, with the area it is in: what identity asks for the staff's roles (D-545). */
export interface NamedPlace extends PlaceRef {
  name: string;
  /** Where it is, by name: "Pune, Maharashtra"; empty for a state. */
  within: string;
  /** The last import did not have it. */
  retired: boolean;
  area: { state: string; district?: string; subDistrict?: string };
}

/** A place inside another, with its own switch: what identity asks for the staff of an area (D-547). */
export interface PlaceInside extends NamedPlace {
  /** Its own switch is on: not whether it is live, which those above it decide too (D-015). */
  on: boolean;
}

/** A state, and whether the store has an open warehouse there: what catalog asks (D-552 rule 10). */
export interface StateOfStore {
  code: number;
  name: string;
  warehouse: boolean;
}

type Named = ReadonlyMap<number, { name: string }>;

const byCode = <T extends { _id: number }>(records: readonly T[]): Map<number, T> =>
  new Map(records.map((record) => [record._id, record]));

/** The names of the places above one, the nearest first; one that is missing is left out. */
const within = (...above: [Named, number][]): string =>
  above
    .map(([records, code]) => records.get(code)?.name)
    .filter((name) => name !== undefined)
    .join(', ');

const districtPlace = (district: DistrictRecord, states: Named): NamedPlace => ({
  level: 'district',
  code: district._id,
  name: district.name,
  within: within([states, district.stateCode]),
  retired: district.retired,
  area: { state: String(district.stateCode), district: String(district._id) },
});

const subDistrictPlace = (
  subDistrict: SubDistrictRecord,
  districts: Named,
  states: Named,
): NamedPlace => ({
  level: 'subDistrict',
  code: subDistrict._id,
  name: subDistrict.name,
  within: within([districts, subDistrict.districtCode], [states, subDistrict.stateCode]),
  retired: subDistrict.retired,
  area: {
    state: String(subDistrict.stateCode),
    district: String(subDistrict.districtCode),
    subDistrict: String(subDistrict._id),
  },
});

/**
 * The places asked for that the location master has, each once, with those above it by name: one
 * query for each level, from the sub-districts up, however many places are asked for.
 */
export async function namedPlaces(db: Db, places: readonly PlaceRef[]): Promise<NamedPlace[]> {
  const asked = (level: AreaLevel): number[] =>
    places.filter((place) => place.level === level).map((place) => place.code);

  const subDistricts = byCode(
    await db
      .collection<SubDistrictRecord>(SUB_DISTRICTS)
      .find({ _id: { $in: [...new Set(asked('subDistrict'))] } }, timeOf())
      .toArray(),
  );
  const above = [...subDistricts.values()];
  const districts = byCode(
    await db
      .collection<DistrictRecord>(DISTRICTS)
      .find(
        {
          _id: {
            $in: [...new Set([...asked('district'), ...above.map((one) => one.districtCode)])],
          },
        },
        timeOf(),
      )
      .toArray(),
  );
  const states = byCode(
    await db
      .collection<StateRecord>(STATES)
      .find(
        {
          _id: {
            $in: [
              ...new Set([
                ...asked('state'),
                ...above.map((one) => one.stateCode),
                ...[...districts.values()].map((one) => one.stateCode),
              ]),
            ],
          },
        },
        timeOf(),
      )
      .toArray(),
  );

  const nameOf = ({ level, code }: PlaceRef): NamedPlace | undefined => {
    if (level === 'state') {
      const state = states.get(code);
      return (
        state && {
          level,
          code,
          name: state.name,
          within: '',
          retired: state.retired,
          area: { state: String(code) },
        }
      );
    }
    if (level === 'district') {
      const district = districts.get(code);
      return district && districtPlace(district, states);
    }
    const subDistrict = subDistricts.get(code);
    return subDistrict && subDistrictPlace(subDistrict, districts, states);
  };

  const named = new Map<string, NamedPlace>();
  for (const place of places) {
    const found = nameOf(place);
    if (found !== undefined) named.set(`${place.level}.${String(place.code)}`, found);
  }
  return [...named.values()];
}

/**
 * Every place of a level inside these states and districts, by its code, those that the last import
 * did not have too: a role may still be of one. One query for each level and one for the switches,
 * however many there are.
 */
export async function placesInside(
  db: Db,
  { level, within: above }: { level: 'district' | 'subDistrict'; within: readonly PlaceRef[] },
): Promise<PlaceInside[]> {
  const codes = (at: AreaLevel) =>
    above.filter((place) => place.level === at).map((place) => place.code);
  const districts = await db
    .collection<DistrictRecord>(DISTRICTS)
    .find(
      { $or: [{ stateCode: { $in: codes('state') } }, { _id: { $in: codes('district') } }] },
      timeOf(),
    )
    .sort({ _id: 1 })
    .toArray();
  const stateCodes = [...new Set(districts.map((district) => district.stateCode))];
  const [subDistricts, states, switches] = await Promise.all([
    level === 'district'
      ? []
      : db
          .collection<SubDistrictRecord>(SUB_DISTRICTS)
          .find({ districtCode: { $in: districts.map((district) => district._id) } }, timeOf())
          .sort({ _id: 1 })
          .toArray(),
    db
      .collection<StateRecord>(STATES)
      .find({ _id: { $in: stateCodes } }, timeOf())
      .toArray(),
    db
      .collection<SwitchRecord>(AREA_SWITCHES)
      .find({ stateCode: { $in: stateCodes }, level, on: true }, timeOf())
      .toArray(),
  ]);
  const stateNames = byCode(states);
  const districtNames = byCode(districts);
  const on = new Set(switches.map((one) => one.code));
  const places =
    level === 'district'
      ? districts.map((district) => districtPlace(district, stateNames))
      : subDistricts.map((one) => subDistrictPlace(one, districtNames, stateNames));
  return places.map((place) => ({ ...place, on: on.has(place.code) }));
}

/**
 * The states of the last import, by name, each with whether it has an open warehouse, live yet or
 * not: a seller registers for GST there before the state's switch is on (D-552 rule 10). They are 36,
 * and a warehouse is one a district.
 */
export async function statesOfStore(db: Db): Promise<StateOfStore[]> {
  const [states, withWarehouse] = await Promise.all([
    db
      .collection<StateRecord>(STATES)
      .find({ retired: false }, { projection: { name: 1 }, sort: { name: 1 }, ...timeOf() })
      .toArray(),
    db.collection<WarehouseRecord>(WAREHOUSES).distinct('stateCode', { archived: false }, timeOf()),
  ]);
  const open = new Set(withWarehouse);
  return states.map(({ _id, name }) => ({ code: _id, name, warehouse: open.has(_id) }));
}
