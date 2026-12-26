import { timeOf } from '@beautinique/backend-mongo';
import type { AreaLevel } from '@beautinique/shared-contracts';
import type { Db } from 'mongodb';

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

type Named = ReadonlyMap<number, { name: string }>;

const byCode = <T extends { _id: number }>(records: readonly T[]): Map<number, T> =>
  new Map(records.map((record) => [record._id, record]));

/** The names of the places above one, the nearest first; one that is missing is left out. */
const within = (...above: [Named, number][]): string =>
  above
    .map(([records, code]) => records.get(code)?.name)
    .filter((name) => name !== undefined)
    .join(', ');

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
      return (
        district && {
          level,
          code,
          name: district.name,
          within: within([states, district.stateCode]),
          retired: district.retired,
          area: { state: String(district.stateCode), district: String(code) },
        }
      );
    }
    const subDistrict = subDistricts.get(code);
    return (
      subDistrict && {
        level,
        code,
        name: subDistrict.name,
        within: within([districts, subDistrict.districtCode], [states, subDistrict.stateCode]),
        retired: subDistrict.retired,
        area: {
          state: String(subDistrict.stateCode),
          district: String(subDistrict.districtCode),
          subDistrict: String(code),
        },
      }
    );
  };

  const named = new Map<string, NamedPlace>();
  for (const place of places) {
    const found = nameOf(place);
    if (found !== undefined) named.set(`${place.level}.${String(place.code)}`, found);
  }
  return [...named.values()];
}
