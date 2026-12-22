import { defineCollection, type CollectionSpec } from '@beautinique/backend-mongo';
import { PINCODE_PRIMARY_BY, type PincodePrimaryBy } from '@beautinique/shared-contracts';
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
export const PRIMARY_BY = PINCODE_PRIMARY_BY;
export type PrimaryBy = PincodePrimaryBy;

/**
 * A pincode's primary in one of its states (D-531 rule 4): the one the data gives (the sub-district
 * of that state with the most villages), the one in force and who chose it, and `review`,
 * "Needs a look": more than one of its sub-districts in that state, until an Admin changes the
 * primary or says it is right (D-528 rule 4, D-531 rule 5).
 */
export interface StatePrimary {
  state: number;
  dataPrimary: number | null;
  primary: number | null;
  primaryBy: PrimaryBy;
  review: boolean;
}

/**
 * A pincode (D-016, D-528, D-531): its states, its sub-districts with their villages, and its
 * primary in each state: its first state's at the top, as every pincode of one state has it, and
 * its other states' in `others`, in the order of `states` (see `state-primaries.ts`).
 */
export interface PincodeRecord {
  _id: string;
  states: number[];
  subDistricts: { code: number; villages: number }[];
  dataPrimary: number | null;
  primary: number | null;
  primaryBy: PrimaryBy;
  review: boolean;
  /** Its other states' primaries; only on a pincode of more than one state. */
  others?: StatePrimary[];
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
      others: { bsonType: 'array' },
      retired: { bsonType: 'bool' },
      importId: { bsonType: 'objectId' },
    },
  },
  // A sub-district's pincodes (D-534 rule 2): those it serves, those of its data, and a state's
  // pincodes of more than one state, by their other states.
  indexes: [
    { name: 'primary_1', key: { primary: 1 } },
    { name: 'subDistricts_1', key: { 'subDistricts.code': 1 } },
    { name: 'others_state_1', key: { 'others.state': 1 } },
  ],
});
