import { defineCollection, type CollectionSpec } from '@beautinique/backend-mongo';
import type { ObjectId } from 'mongodb';

export const STATES = 'states';
export const DISTRICTS = 'districts';
export const SUB_DISTRICTS = 'sub_districts';
export const PINCODES = 'pincodes';

/** A name the place had before an import gave it a new one, and until when (D-016 rule 7). */
export interface FormerName {
  name: string;
  until: Date;
}

/**
 * What every place of the master has (TASK 10 §5): its LGD code as its id, never its name (D-016
 * rule 5), its names, and the import that last wrote it. A place the last import did not have is
 * `retired`, never deleted: a hub or an old order may still name it (D-528 rule 3).
 */
interface PlaceRecord {
  _id: number;
  name: string;
  formerNames: FormerName[];
  retired: boolean;
  importId: ObjectId;
  updatedAt: Date;
}

export type StateRecord = PlaceRecord;

export interface DistrictRecord extends PlaceRecord {
  stateCode: number;
}

export interface SubDistrictRecord extends PlaceRecord {
  districtCode: number;
  /** Its district's state, kept with it so an area's pincodes are found without a join. */
  stateCode: number;
}

/** Who chose a pincode's primary sub-district: the data, or an Admin, whose choice stays (D-016 rule 1). */
export const PRIMARY_BY = ['data', 'admin'] as const;
export type PrimaryBy = (typeof PRIMARY_BY)[number];

/**
 * A pincode (D-016, D-528): its states, its sub-districts with their villages, the primary the data
 * gives and the primary in force. `review` is "Needs a look": a pincode in more than one
 * sub-district, until its Admin changes the primary or says it is right (D-528 rule 4).
 */
export interface PincodeRecord {
  _id: string;
  states: number[];
  subDistricts: { code: number; villages: number }[];
  dataPrimary: number | null;
  primary: number | null;
  primaryBy: PrimaryBy;
  review: boolean;
  retired: boolean;
  importId: ObjectId;
  updatedAt: Date;
}

const REFERENCE = Object.freeze({
  retention: 'ref' as const,
  expiry: { never: 'The location master is reference data, kept for ever (TASK 10 §5).' },
  accountDelete: { none: 'A place has no personal data.' },
});

const placeSchema = (extra: Readonly<Record<string, unknown>>, required: readonly string[]) => ({
  bsonType: 'object',
  required: ['name', 'retired', 'importId', ...required],
  properties: {
    _id: { bsonType: 'int', minimum: 1 },
    name: { bsonType: 'string', minLength: 1, maxLength: 120 },
    retired: { bsonType: 'bool' },
    importId: { bsonType: 'objectId' },
    ...extra,
  },
});

const code = { bsonType: 'int', minimum: 1 };

export const statesCollection: CollectionSpec = defineCollection({
  name: STATES,
  ...REFERENCE,
  schema: placeSchema({}, []),
  indexes: [],
});

export const districtsCollection: CollectionSpec = defineCollection({
  name: DISTRICTS,
  ...REFERENCE,
  schema: placeSchema({ stateCode: code }, ['stateCode']),
  indexes: [{ name: 'state_1', key: { stateCode: 1 } }],
});

export const subDistrictsCollection: CollectionSpec = defineCollection({
  name: SUB_DISTRICTS,
  ...REFERENCE,
  schema: placeSchema({ districtCode: code, stateCode: code }, ['districtCode', 'stateCode']),
  indexes: [{ name: 'district_1', key: { districtCode: 1 } }],
});

export const pincodesCollection: CollectionSpec = defineCollection({
  name: PINCODES,
  ...REFERENCE,
  schema: {
    bsonType: 'object',
    required: ['states', 'subDistricts', 'primary', 'primaryBy', 'review', 'retired', 'importId'],
    properties: {
      _id: { bsonType: 'string', pattern: '^[1-9][0-9]{5}$' },
      states: { bsonType: 'array', minItems: 1, items: code },
      subDistricts: { bsonType: 'array' },
      dataPrimary: { bsonType: ['int', 'null'] },
      primary: { bsonType: ['int', 'null'] },
      primaryBy: { enum: [...PRIMARY_BY] },
      review: { bsonType: 'bool' },
      retired: { bsonType: 'bool' },
      importId: { bsonType: 'objectId' },
    },
  },
  // A sub-district's pincodes, for its hub (ST-2) and its Admin's lists (`18` ST-2).
  indexes: [{ name: 'primary_1', key: { primary: 1 } }],
});
