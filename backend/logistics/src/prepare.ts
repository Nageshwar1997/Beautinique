// The import's file from LGD's six reports (D-528 rules 1 and 4), on the laptop: states,
// districts, sub-districts, and each pincode with its sub-districts, their villages' count and its
// primary. A pincode that only India Post's list has comes with its state alone, for an Admin to
// map (D-540). The villages and the municipal bodies stay on the laptop (D-022): the file has only
// their counts. One pass over each report, with Maps (docs/RULES.md CR-40).
import {
  LOCATION_FILE_FORMAT,
  PINCODE,
  type LocationDistrictRow,
  type LocationFile,
  type LocationPincodeRow,
  type LocationStateRow,
  type LocationSubDistrictRow,
} from '@beautinique/shared-contracts';

import { nearestStates, readPostList } from './post.ts';

/** A report's rows, each as its cells' text. */
export type ReportRows = AsyncIterable<readonly string[]> | Iterable<readonly string[]>;

/** LGD's six reports (OT-1), as the folder of a download has them. */
export const LGD_FILES = Object.freeze({
  states: '1-states.htm',
  districts: '2-districts.htm',
  subDistricts: '3-subdistricts.htm',
  villages: '4-pincode-village.htm',
  urban: '5-pincode-urban.htm',
  coverage: '6-ulb-coverage.htm',
});

export type LgdReports = Readonly<Record<keyof typeof LGD_FILES, ReportRows>>;

/** What a folder of a download has: LGD's reports, and India Post's list (D-540). */
export type LocationReports = LgdReports & Readonly<{ post: ReportRows }>;

/** What the prepare found, for the laptop's print (D-528 rule 1). */
export interface PrepareReport {
  states: number;
  districts: number;
  subDistricts: number;
  /** The pincodes with villages, and those of municipal bodies only. */
  villagePincodes: number;
  urbanPincodes: number;
  /** The pincodes that LGD's reports do not have, and India Post's list does (D-540). */
  postPincodes: number;
  /** Of those, the ones with no state in the list: theirs is the state of the nearest pincodes. */
  nearPincodes: number;
  /** The pincodes with no state in the list, and none near them: they are left out. */
  noState: readonly string[];
  /** The states' names of that list that LGD does not have: their pincodes are left out. */
  unknownStates: readonly string[];
  /** Pincodes with no sub-district: no mapping (D-016 rule 8). */
  unmapped: number;
  /** Pincodes with more than one sub-district: "Needs a look" for an Admin. */
  review: number;
  twoStates: number;
  /** The rows that were not data: the headers that each page repeats, and rows with no code. */
  skipped: Readonly<Record<keyof LocationReports, number>>;
}

const CODE = /^\d{1,6}$/;
const codeOf = (text: string | undefined): number | undefined => {
  if (text === undefined || !CODE.test(text)) return undefined;
  const code = Number(text);
  return code >= 1 ? code : undefined;
};

/** A pincode's sub-districts, each with the codes of its villages (a village counted once). */
type Places = Map<number, Set<number>>;

function placeOf(map: Map<string, Places>, pincode: string): Places {
  let places = map.get(pincode);
  if (places === undefined) {
    places = new Map();
    map.set(pincode, places);
  }
  return places;
}

function addTo<K, V>(map: Map<K, Set<V>>, key: K, value: V | undefined): void {
  let values = map.get(key);
  if (values === undefined) {
    values = new Set();
    map.set(key, values);
  }
  if (value !== undefined) values.add(value);
}

/**
 * The primary of a pincode's sub-districts (D-528 rule 4): the one with the most villages, the
 * lower LGD code on a tie; none when it has none.
 */
export function primaryOf(
  subDistricts: readonly { code: number; villages: number }[],
): number | null {
  let best: { code: number; villages: number } | undefined;
  for (const entry of subDistricts) {
    if (
      best === undefined ||
      entry.villages > best.villages ||
      (entry.villages === best.villages && entry.code < best.code)
    ) {
      best = entry;
    }
  }
  return best?.code ?? null;
}

/** A row's serial number (`1000`, or with commas, `1,000`, as one report writes it): a data row's mark. */
const SERIAL = /^(\d+|\d{1,3}(,\d{2,3})+)$/;
const isSerial = (text: string | undefined): boolean => text !== undefined && SERIAL.test(text);

const byCode = <T extends { code: number }>(a: T, b: T) => a.code - b.code;

/**
 * The file of a download (D-528 rule 1). The reports' columns are LGD's, as of its download of
 * 2026-11-22: a header that each page repeats is not data, and is left out.
 */
export async function prepareLocationFile(
  reports: LocationReports,
  downloadedOn: string,
): Promise<{ file: LocationFile; report: PrepareReport }> {
  const skipped = { states: 0, districts: 0, subDistricts: 0, villages: 0, urban: 0, coverage: 0 };

  // S.No., State Code, State Version, State Name (In English), ...
  const states = new Map<number, LocationStateRow>();
  for await (const row of reports.states) {
    const code = codeOf(row[1]);
    const name = row[3];
    if (!isSerial(row[0]) || code === undefined || !name) skipped.states += 1;
    else states.set(code, { code, name });
  }

  // S.No., State Code, State Name, District Code, District Name (In English), ...
  const districts = new Map<number, LocationDistrictRow>();
  for await (const row of reports.districts) {
    const stateCode = codeOf(row[1]);
    const code = codeOf(row[3]);
    const name = row[4];
    if (!isSerial(row[0]) || stateCode === undefined || code === undefined || !name) {
      skipped.districts += 1;
    } else districts.set(code, { code, name, stateCode });
  }

  // S.No., State Code, State Name, District Code, District Name, Sub-district Code, Version, Name, ...
  const subDistricts = new Map<number, LocationSubDistrictRow>();
  for await (const row of reports.subDistricts) {
    const districtCode = codeOf(row[3]);
    const code = codeOf(row[5]);
    const name = row[7];
    if (!isSerial(row[0]) || districtCode === undefined || code === undefined || !name) {
      skipped.subDistricts += 1;
    } else subDistricts.set(code, { code, name, districtCode });
  }

  const stateOfSubDistrict = (code: number): number | undefined => {
    const district = subDistricts.get(code)?.districtCode;
    return district === undefined ? undefined : districts.get(district)?.stateCode;
  };

  // State Code, State Name, District Code, District Name, SubDistrict Code, SubDistrict Name,
  // Village Code, Village Name, Pincode
  const villages = new Map<string, Places>();
  const pincodeStates = new Map<string, Set<number>>();
  for await (const row of reports.villages) {
    const stateCode = codeOf(row[0]);
    const subDistrict = codeOf(row[4]);
    const village = codeOf(row[6]);
    const pincode = row[8] ?? '';
    if (stateCode === undefined || subDistrict === undefined || !PINCODE.test(pincode)) {
      skipped.villages += 1;
      continue;
    }
    addTo(placeOf(villages, pincode), subDistrict, village);
    addTo(pincodeStates, pincode, stateCode);
  }

  // State Code, State Name, Localbody Code, Localbody Name, Localbody Type Name, Pincode
  const bodiesOfPincode = new Map<string, Set<number>>();
  for await (const row of reports.urban) {
    const stateCode = codeOf(row[0]);
    const body = codeOf(row[2]);
    const pincode = row[5] ?? '';
    if (stateCode === undefined || body === undefined || !PINCODE.test(pincode)) {
      skipped.urban += 1;
      continue;
    }
    addTo(bodiesOfPincode, pincode, body);
    addTo(pincodeStates, pincode, stateCode);
  }

  // S.No, State Name, Localbody Code, Localbody Name, Census 2011 Code, District Code, District
  // Name, Subdistrict Code, Subdistrict Name, Village Code, Village Name
  const coverage = new Map<number, Places>();
  for await (const row of reports.coverage) {
    const body = codeOf(row[2]);
    const subDistrict = codeOf(row[7]);
    if (!isSerial(row[0]) || body === undefined) {
      skipped.coverage += 1;
      continue;
    }
    // A body's row with no sub-district says only that the body is there.
    if (subDistrict === undefined) continue;
    let places = coverage.get(body);
    if (places === undefined) {
      places = new Map();
      coverage.set(body, places);
    }
    addTo(places, subDistrict, codeOf(row[9]));
  }

  const pincodes: LocationPincodeRow[] = [];
  let villagePincodes = 0;
  let urbanPincodes = 0;
  for (const [pincode, own] of pincodeStates) {
    let places = villages.get(pincode);
    if (places === undefined) {
      // Only of municipal bodies: the sub-districts that their coverage has (D-528 rule 4).
      urbanPincodes += 1;
      places = new Map();
      for (const body of bodiesOfPincode.get(pincode) ?? []) {
        for (const [code, bodyVillages] of coverage.get(body) ?? []) {
          for (const village of bodyVillages) addTo(places, code, village);
          addTo(places, code, undefined);
        }
      }
    } else villagePincodes += 1;
    const entries = [...places]
      .map(([code, codes]) => ({ code, villages: codes.size }))
      .sort(byCode);
    // Its states, and the states of its sub-districts: a sub-district is always in one it lists.
    const stateCodes = new Set(own);
    for (const { code } of entries) {
      const state = stateOfSubDistrict(code);
      if (state !== undefined) stateCodes.add(state);
    }
    pincodes.push({
      pincode,
      states: [...stateCodes].sort((a, b) => a - b),
      subDistricts: entries,
      primary: primaryOf(entries),
    });
  }

  // Of India Post's list only: its state is known, and no sub-district, so it is unmapped (D-540).
  const post = await readPostList(reports.post, states.values());
  let postPincodes = 0;
  const addPost = (pincode: string, own: number[]): void => {
    postPincodes += 1;
    pincodes.push({ pincode, states: own, subDistricts: [], primary: null });
  };
  for (const [pincode, own] of post.pincodes) {
    if (!pincodeStates.has(pincode))
      addPost(
        pincode,
        [...own].sort((a, b) => a - b),
      );
  }
  // Those with no state in the list, after all that have one: only a known state decides theirs.
  const nearest = nearestStates(pincodes);
  const noState: string[] = [];
  let nearPincodes = 0;
  for (const pincode of post.stateless) {
    if (pincodeStates.has(pincode)) continue;
    const near = nearest(pincode);
    if (near.length === 0) noState.push(pincode);
    else {
      nearPincodes += 1;
      addPost(pincode, near);
    }
  }
  pincodes.sort((a, b) => (a.pincode < b.pincode ? -1 : 1));

  const file: LocationFile = {
    format: LOCATION_FILE_FORMAT,
    source: 'lgd',
    downloadedOn,
    states: [...states.values()].sort(byCode),
    districts: [...districts.values()].sort(byCode),
    subDistricts: [...subDistricts.values()].sort(byCode),
    pincodes,
  };
  return {
    file,
    report: {
      states: file.states.length,
      districts: file.districts.length,
      subDistricts: file.subDistricts.length,
      villagePincodes,
      urbanPincodes,
      postPincodes,
      nearPincodes,
      noState,
      unknownStates: post.unknownStates,
      unmapped: pincodes.filter((row) => row.subDistricts.length === 0).length,
      review: pincodes.filter((row) => row.subDistricts.length > 1).length,
      twoStates: pincodes.filter((row) => row.states.length > 1).length,
      skipped: { ...skipped, post: post.skipped },
    },
  };
}
