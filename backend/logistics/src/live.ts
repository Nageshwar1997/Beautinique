// Whether a sub-district is live (D-015), and since when: its own switch, its district's and its
// state's all on. It is never kept, only worked out from the switches.
import { timeOf } from '@beautinique/backend-mongo';
import type { ClientSession, Db } from 'mongodb';

import { AREA_SWITCHES, type SwitchRecord } from './areas.ts';
import type { SubDistrictRecord } from './places.ts';

type Place = Pick<SubDistrictRecord, '_id' | 'districtCode' | 'stateCode'>;

/** Since when a sub-district is live without a stop: the last of its three switches; null when not. */
export type LiveSince = (place: Place) => Date | null;

/** One read of the switches of these states. */
export async function liveSinceOf(
  db: Db,
  stateCodes: Iterable<number>,
  session?: ClientSession,
): Promise<LiveSince> {
  const list = [...new Set(stateCodes)];
  const records =
    list.length === 0
      ? []
      : await db
          .collection<SwitchRecord>(AREA_SWITCHES)
          .find({ stateCode: { $in: list }, on: true }, timeOf(session))
          .toArray();
  const onSince = new Map(records.map((record) => [record._id, record.changedAt ?? new Date(0)]));
  return (place) => {
    const dates = [
      onSince.get(`subDistrict:${String(place._id)}`),
      onSince.get(`district:${String(place.districtCode)}`),
      onSince.get(`state:${String(place.stateCode)}`),
    ];
    let last = 0;
    for (const date of dates) {
      if (date === undefined) return null;
      last = Math.max(last, date.getTime());
    }
    return new Date(last);
  };
}
