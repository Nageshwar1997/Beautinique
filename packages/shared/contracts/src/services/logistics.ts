// The logistics service's side of the contracts (docs/tasks/10-logistics/TASK.md): the location
// master and its import (D-528). The laptop's `npm run location:prepare` makes one file from LGD's
// downloads; Master reads it, sends it in parts of less than 100 KB, asks for the dry run, and then
// for the apply with a fresh code, which runs as a job. The file's rows, its parts and its digest
// are made and checked here, so the laptop, the app and the service read one shape.
import {
  array,
  boolean,
  discriminatedUnion,
  enum as enumOf,
  int,
  iso,
  literal,
  strictObject,
  string,
  undefined as nothing,
  type output,
} from 'zod';

import { defineAuditActions } from '../audit.ts';
import { defineEvent } from '../event.ts';
import { defineErrors } from '../error-codes.ts';
import { definePermission } from '../permission.ts';
import { defineRoute } from '../route.ts';
import {
  areaDeliveryChangeSchema,
  deliverySettingsSchema,
  deliveryVersionSchema,
  HOLIDAY_DAY_MAX,
  HOLIDAY_DAY_MIN,
  HOLIDAYS_ADDED_FIELDS,
  HOLIDAYS_REMOVED_FIELDS,
  indiaDeliveryChangeSchema,
  publicDeliverySchema,
} from './delivery-settings.ts';

/** The file's shape: a new shape is a new number, and the service takes only its own. */
export const LOCATION_FILE_FORMAT = 1;
/** The most bytes of one part's JSON: under the kit's 100 KB, with room for the request's own. */
export const LOCATION_PART_MAX_BYTES = 90_000;
/** The most parts of one file: about 2 MB today needs some 25 (D-528 rule 2). */
export const LOCATION_PARTS_MAX = 200;
/** How long the parts are kept, and how long a dry run may be applied (D-528 rules 2 and 3). */
export const LOCATION_IMPORT_HOURS = 24;
/** The errors a dry run shows: the first ones, the rest only counted (D-528 rule 3). */
export const LOCATION_ERRORS_SHOWN = 50;
/** The places in use a dry run names: the first ones, the rest only counted (D-528 rule 3). */
export const LOCATION_PLACES_SHOWN = 50;
/** The imports Master lists under the card (D-528 rule 5). */
export const LOCATION_IMPORTS_LISTED = 10;

/** The most rows of each kind in one file: India has far fewer, so a bigger file is a wrong one. */
export const LOCATION_ROWS_MAX = Object.freeze({
  states: 100,
  districts: 2_000,
  subDistricts: 20_000,
  pincodes: 50_000,
});

/** A place's LGD code in an address: 1 to 999999, as it is written, with no 0 before it. */
export const LGD_CODE = /^[1-9]\d{0,5}$/;
/** An India Post pincode: six digits, the first not 0. */
export const PINCODE = /^[1-9]\d{5}$/;

const lgdCode = (key: string) =>
  int(`${key} is an LGD code, a whole number.`)
    .min(1, `${key} is an LGD code of 1 or more.`)
    .max(999_999, `${key} is an LGD code of at most 6 digits.`);

const placeName = (key: string) =>
  string(`${key} is text.`)
    .trim()
    .min(1, `${key} is not empty.`)
    .max(120, `${key} is at most 120 characters.`);

const count = (key: string) =>
  int(`${key} is a whole number.`)
    .min(0, `${key} is 0 or more.`)
    .max(1_000_000, `${key} is too large.`);

export const locationStateRowSchema = strictObject(
  { code: lgdCode('code'), name: placeName('name') },
  'A state is { code, name }.',
);

export const locationDistrictRowSchema = strictObject(
  { code: lgdCode('code'), name: placeName('name'), stateCode: lgdCode('stateCode') },
  'A district is { code, name, stateCode }.',
);

export const locationSubDistrictRowSchema = strictObject(
  { code: lgdCode('code'), name: placeName('name'), districtCode: lgdCode('districtCode') },
  'A sub-district is { code, name, districtCode }.',
);

/**
 * The most sub-districts a pincode has. LGD's download of 2026-11-22 has one of 60: a pincode of
 * a municipal body takes the sub-districts of the body's coverage (D-528 rule 4).
 */
export const LOCATION_PINCODE_SUB_DISTRICTS_MAX = 100;

/**
 * One pincode (D-016, D-528): the states it is in (two for a pincode across a state's border), its
 * sub-districts with how many of its villages each has, and the primary the data gives. A pincode
 * whose sub-district LGD does not give has none, and no primary: it is unmapped (D-016 rule 8).
 */
export const locationPincodeRowSchema = strictObject(
  {
    pincode: string('pincode is text.').regex(PINCODE, 'pincode is six digits, the first not 0.'),
    states: array(lgdCode('states[]'), 'states is a list of LGD codes.')
      .min(1, 'states has at least one state.')
      .max(5, 'states has at most 5 states.'),
    subDistricts: array(
      strictObject(
        { code: lgdCode('subDistricts[].code'), villages: count('subDistricts[].villages') },
        'A sub-district of a pincode is { code, villages }.',
      ),
      'subDistricts is a list.',
    ).max(
      LOCATION_PINCODE_SUB_DISTRICTS_MAX,
      `subDistricts has at most ${String(LOCATION_PINCODE_SUB_DISTRICTS_MAX)} sub-districts.`,
    ),
    primary: lgdCode('primary').nullable(),
  },
  'A pincode is { pincode, states, subDistricts, primary }.',
);

export type LocationStateRow = output<typeof locationStateRowSchema>;
export type LocationDistrictRow = output<typeof locationDistrictRowSchema>;
export type LocationSubDistrictRow = output<typeof locationSubDistrictRowSchema>;
export type LocationPincodeRow = output<typeof locationPincodeRowSchema>;

/** What `npm run location:prepare` writes (D-528 rule 1): the whole of India from LGD's downloads. */
export const locationFileSchema = strictObject(
  {
    format: literal(LOCATION_FILE_FORMAT, `format is ${String(LOCATION_FILE_FORMAT)}.`),
    source: literal('lgd', 'source is lgd.'),
    /** The day LGD's files were downloaded. */
    downloadedOn: iso.date('downloadedOn is a date, like 2026-11-22.'),
    states: array(locationStateRowSchema, 'states is a list.')
      .min(1, 'states has at least one state.')
      .max(LOCATION_ROWS_MAX.states, 'states has too many rows.'),
    districts: array(locationDistrictRowSchema, 'districts is a list.')
      .min(1, 'districts has at least one district.')
      .max(LOCATION_ROWS_MAX.districts, 'districts has too many rows.'),
    subDistricts: array(locationSubDistrictRowSchema, 'subDistricts is a list.')
      .min(1, 'subDistricts has at least one sub-district.')
      .max(LOCATION_ROWS_MAX.subDistricts, 'subDistricts has too many rows.'),
    pincodes: array(locationPincodeRowSchema, 'pincodes is a list.')
      .min(1, 'pincodes has at least one pincode.')
      .max(LOCATION_ROWS_MAX.pincodes, 'pincodes has too many rows.'),
  },
  'The file is { format, source, downloadedOn, states, districts, subDistricts, pincodes }.',
);

export type LocationFile = output<typeof locationFileSchema>;

/** The kinds of rows, in the order a file's parts are sent. */
export const LOCATION_ROW_KINDS = ['states', 'districts', 'subDistricts', 'pincodes'] as const;
export type LocationRowKind = (typeof LOCATION_ROW_KINDS)[number];

/** One part of a file as it is sent: rows of one kind (D-528 rule 2). */
export const locationPartSchema = discriminatedUnion(
  'kind',
  [
    strictObject({
      kind: literal('states'),
      rows: array(locationStateRowSchema, 'rows is a list.')
        .min(1, 'rows has at least one row.')
        .max(LOCATION_ROWS_MAX.states, 'rows has too many rows.'),
    }),
    strictObject({
      kind: literal('districts'),
      rows: array(locationDistrictRowSchema, 'rows is a list.')
        .min(1, 'rows has at least one row.')
        .max(LOCATION_ROWS_MAX.districts, 'rows has too many rows.'),
    }),
    strictObject({
      kind: literal('subDistricts'),
      rows: array(locationSubDistrictRowSchema, 'rows is a list.')
        .min(1, 'rows has at least one row.')
        .max(LOCATION_ROWS_MAX.subDistricts, 'rows has too many rows.'),
    }),
    strictObject({
      kind: literal('pincodes'),
      rows: array(locationPincodeRowSchema, 'rows is a list.')
        .min(1, 'rows has at least one row.')
        .max(LOCATION_ROWS_MAX.pincodes, 'rows has too many rows.'),
    }),
  ],
  'A part is { kind, rows }, kind one of states, districts, subDistricts and pincodes.',
);

export type LocationPart = output<typeof locationPartSchema>;

const encoder = new TextEncoder();
const bytesOf = (value: unknown): number => encoder.encode(JSON.stringify(value)).length;

/**
 * A file's parts, in the order of `LOCATION_ROW_KINDS` and of the rows: each part one kind, its
 * JSON at most `LOCATION_PART_MAX_BYTES`. A row is never split; the rows are packed in one pass.
 */
export function splitLocationFile(file: LocationFile): LocationPart[] {
  const parts: LocationPart[] = [];
  for (const kind of LOCATION_ROW_KINDS) {
    // The part's own `{"kind":"...","rows":[]}`; each row after the first adds a comma.
    const frame = bytesOf({ kind, rows: [] });
    let rows: unknown[] = [];
    let size = frame;
    for (const row of file[kind]) {
      const rowBytes = bytesOf(row);
      if (frame + rowBytes > LOCATION_PART_MAX_BYTES) {
        throw new RangeError(`A row of ${kind} is larger than one part may be.`);
      }
      const added = rows.length === 0 ? rowBytes : rowBytes + 1;
      if (size + added > LOCATION_PART_MAX_BYTES) {
        parts.push({ kind, rows } as LocationPart);
        rows = [row];
        size = frame + rowBytes;
      } else {
        rows.push(row);
        size += added;
      }
    }
    if (rows.length > 0) parts.push({ kind, rows } as LocationPart);
  }
  return parts;
}

/**
 * The digest of a file's parts (D-528 rules 2 and 3): SHA-256, in hex, of each part's JSON as the
 * schema gives it back, joined by a new line. The app and the service make it the same way, so a
 * part that came wrong, or a part of another file, does not match; an apply names it.
 */
export async function locationDigest(parts: readonly unknown[]): Promise<string> {
  const text = parts.map((part) => JSON.stringify(locationPartSchema.parse(part))).join('\n');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** An import's life (D-528 rule 3): `rejected` is a dry run with errors, `cancelled` one left. */
export const LOCATION_IMPORT_STATUSES = [
  'uploading',
  'checking',
  'ready',
  'rejected',
  'applying',
  'applied',
  'failed',
  'cancelled',
] as const;
export type LocationImportStatus = (typeof LOCATION_IMPORT_STATUSES)[number];

const DIGEST = /^[a-f0-9]{64}$/;
const OBJECT_ID = /^[a-f0-9]{24}$/;

const digestSchema = string('digest is text.').regex(DIGEST, 'digest is 64 hex characters.');
const importId = string('importId is text.').regex(OBJECT_ID, 'importId is 24 hex characters.');
const isoTime = (key: string) => iso.datetime(`${key} is an ISO date and time in UTC.`);

const countsSchema = strictObject(
  {
    states: count('states'),
    districts: count('districts'),
    subDistricts: count('subDistricts'),
    pincodes: count('pincodes'),
  },
  'counts is { states, districts, subDistricts, pincodes }.',
);

/** What a dry run finds for one kind of rows: new ones, changed ones, the same, and ones the file has not. */
const changesSchema = strictObject(
  {
    added: count('added'),
    changed: count('changed'),
    same: count('same'),
    missing: count('missing'),
  },
  'A kind of rows is { added, changed, same, missing }.',
);

/** One error of a dry run: its kind of row, the row's key (a code or a pincode) and what is wrong. */
const dryRunErrorSchema = strictObject(
  {
    kind: enumOf(LOCATION_ROW_KINDS, 'kind is a kind of rows.'),
    key: string('key is text.').max(20, 'key is at most 20 characters.'),
    message: string('message is text.').max(200, 'message is at most 200 characters.'),
  },
  'An error is { kind, key, message }.',
);

/** The levels with a switch: Master's state, Super Admin's district, Admin's sub-district and its hub. */
export const AREA_LEVELS = ['state', 'district', 'subDistrict'] as const;
export type AreaLevel = (typeof AREA_LEVELS)[number];

/** A place in use that the file does not have, or has in another district or state. */
const placeInUseSchema = strictObject(
  {
    level: enumOf(AREA_LEVELS, 'level is a level of an area.'),
    code: lgdCode('code'),
    name: string('name is text.'),
    /** Where it is now, by name: "Thane, Maharashtra", or "Maharashtra" for a district. */
    before: string('before is text.'),
    /** Where the file has it; null when the file does not have it. */
    now: string('now is text.').nullable(),
  },
  'A place in use is { level, code, name, before, now }.',
);
export type LocationPlaceInUse = output<typeof placeInUseSchema>;

/** What the dry run found (D-528 rule 3); `errors` has the first `LOCATION_ERRORS_SHOWN`. */
export const locationDryRunSchema = strictObject(
  {
    states: changesSchema,
    districts: changesSchema,
    subDistricts: changesSchema,
    pincodes: changesSchema,
    /** Rows with an error: one is enough to stop the apply. */
    invalid: count('invalid'),
    errors: array(dryRunErrorSchema, 'errors is a list.').max(
      LOCATION_ERRORS_SHOWN,
      `errors has at most ${String(LOCATION_ERRORS_SHOWN)} items.`,
    ),
    /**
     * Pincodes whose primary in a state in the file is not the one an Admin chose, which stays while
     * the file has its sub-district in that state (D-528 rule 3, D-531 rule 2).
     */
    primaryDiffers: count('primaryDiffers'),
    /** Pincodes with no sub-district in one of their states: unmapped there (D-016 rule 8, D-531 rule 4). */
    unmapped: count('unmapped'),
    /** Pincodes in more than one sub-district of a state: "Needs a look" for their Admin there (D-528 rule 4, D-531). */
    review: count('review'),
    /** Pincodes in two states, where the customer picks the state (D-016 rule 4). */
    twoStates: count('twoStates'),
    /**
     * The places in use (an open hub or warehouse, or a switch on or closing) that the apply would
     * retire or move (D-528 rules 3 and 5), the first `LOCATION_PLACES_SHOWN` by name. Left out when
     * there are none, as on every dry run of before this field.
     */
    inUse: strictObject(
      {
        missing: count('inUse.missing'),
        moved: count('inUse.moved'),
        places: array(placeInUseSchema, 'inUse.places is a list.').max(
          LOCATION_PLACES_SHOWN,
          `inUse.places has at most ${String(LOCATION_PLACES_SHOWN)} items.`,
        ),
      },
      'inUse is { missing, moved, places }.',
    ).optional(),
  },
  'The dry run is the counts of each kind, the errors and the pincodes to look at.',
);

export type LocationDryRun = output<typeof locationDryRunSchema>;

/** One import as Master sees it (D-528 rule 5). */
export const locationImportSchema = strictObject(
  {
    id: importId,
    status: enumOf(LOCATION_IMPORT_STATUSES, 'status is a status of an import.'),
    downloadedOn: iso.date('downloadedOn is a date.'),
    digest: digestSchema,
    parts: int('parts is a whole number.').min(1, 'parts is 1 or more.'),
    received: count('received'),
    counts: countsSchema,
    createdAt: isoTime('createdAt'),
    createdBy: string('createdBy is an account id.'),
    checkedAt: isoTime('checkedAt').nullable(),
    dryRun: locationDryRunSchema.nullable(),
    /** While it applies: the rows written of all of them. */
    progress: strictObject(
      { done: count('progress.done'), total: count('progress.total') },
      'progress is { done, total }.',
    ).nullable(),
    appliedAt: isoTime('appliedAt').nullable(),
    appliedBy: string('appliedBy is an account id.').nullable(),
  },
  'An import is its status, its file, its parts, its dry run and its apply.',
);

export type LocationImport = output<typeof locationImportSchema>;

/** The location master now (D-528 rule 5): the last applied import, and what is in it. */
export const locationSummarySchema = strictObject(
  {
    lastImport: strictObject(
      {
        id: importId,
        downloadedOn: iso.date('lastImport.downloadedOn is a date.'),
        appliedAt: isoTime('lastImport.appliedAt'),
        appliedBy: string('lastImport.appliedBy is an account id.'),
      },
      'lastImport is { id, downloadedOn, appliedAt, appliedBy }.',
    ).nullable(),
    counts: strictObject(
      {
        states: count('states'),
        districts: count('districts'),
        subDistricts: count('subDistricts'),
        pincodes: count('pincodes'),
        unmapped: count('unmapped'),
        review: count('review'),
      },
      'counts is { states, districts, subDistricts, pincodes, unmapped, review }.',
    ),
  },
  'The location master is its last import and its counts.',
);

export type LocationSummary = output<typeof locationSummarySchema>;

// ---------------------------------------------------------------------------------------------
// Areas (ST-3, D-015, D-022, D-529): the switches of a state, a district and a sub-district with
// its hub, a district's main warehouse, each one's staff roster, and the one staff list of all.
// A switch goes on from the bottom (each checks only the level below it), and a place is live when
// its own switch and every switch above it are on: live is never kept, it is worked out.

/** The roles of a hub's and of a warehouse's staff list (D-123). */
export const HUB_STAFF_ROLES = ['hubManager', 'hubOperations', 'deliveryPartner'] as const;
export const WAREHOUSE_STAFF_ROLES = [
  'warehouseManager',
  'receiving',
  'pickPack',
  'returnsQc',
] as const;
export type HubStaffRole = (typeof HUB_STAFF_ROLES)[number];
export type WarehouseStaffRole = (typeof WAREHOUSE_STAFF_ROLES)[number];
export type StaffRole = HubStaffRole | WarehouseStaffRole;

/** How a role of the staff list is named on a page and in a message (D-123). */
export const STAFF_ROLE_LABELS: Readonly<Record<StaffRole, string>> = Object.freeze({
  hubManager: 'Hub Manager',
  hubOperations: 'Hub Operations',
  deliveryPartner: 'Delivery Partner',
  warehouseManager: 'Warehouse Manager',
  receiving: 'Receiving',
  pickPack: 'Pick-Pack',
  returnsQc: 'Returns QC',
});

/** The staff list a place starts with (D-123); Master changes it on the "Areas" page (D-529 rule 4). */
export const DEFAULT_STAFF_PLAN = Object.freeze({
  hub: Object.freeze({ hubManager: 1, hubOperations: 1, deliveryPartner: 2 }),
  warehouse: Object.freeze({ warehouseManager: 1, receiving: 1, pickPack: 1, returnsQc: 1 }),
});

/** The most people of one role in the staff list, and so in a roster. */
export const STAFF_ROLE_MAX = 20;

const staffCount = (role: string) =>
  int(`${role} is a whole number.`)
    .min(0, `${role} is 0 or more.`)
    .max(STAFF_ROLE_MAX, `${role} is at most ${String(STAFF_ROLE_MAX)}.`);

const hubCountsSchema = strictObject(
  {
    hubManager: staffCount('hubManager'),
    hubOperations: staffCount('hubOperations'),
    deliveryPartner: staffCount('deliveryPartner'),
  },
  "A hub's staff is { hubManager, hubOperations, deliveryPartner }.",
);

const warehouseCountsSchema = strictObject(
  {
    warehouseManager: staffCount('warehouseManager'),
    receiving: staffCount('receiving'),
    pickPack: staffCount('pickPack'),
    returnsQc: staffCount('returnsQc'),
  },
  "A warehouse's staff is { warehouseManager, receiving, pickPack, returnsQc }.",
);

export type HubCounts = output<typeof hubCountsSchema>;
export type WarehouseCounts = output<typeof warehouseCountsSchema>;

/** The one staff list of all hubs and of all warehouses (D-022): how many of each role. */
export const staffPlanSchema = strictObject(
  { hub: hubCountsSchema, warehouse: warehouseCountsSchema },
  'The staff list is { hub, warehouse }.',
);
export type StaffPlan = output<typeof staffPlanSchema>;

/**
 * The roles a place has fewer of than the staff list asks for, with how many it has and how many
 * are asked: "Delivery Partner 1/2" (D-022). The app and the service count the same way.
 */
export function staffShortOf<R extends string>(
  asked: Readonly<Record<R, number>>,
  has: Readonly<Partial<Record<R, number>>>,
): { role: R; has: number; asked: number }[] {
  return (Object.keys(asked) as R[]).flatMap((role) => {
    const count = has[role] ?? 0;
    return count < asked[role] ? [{ role, has: count, asked: asked[role] }] : [];
  });
}

/**
 * How long a hub or a main warehouse is short of staff before who answers for it is told (D-549
 * rule 1): time to put a new person in the seat of one who left.
 */
export const STAFF_SHORT_MINUTES = 30;

/** An email of a person in a roster's seat: the owner's `+` aliases for now (D-017, D-529 rule 2). */
const seatEmail = string('email is text.')
  .trim()
  .toLowerCase()
  .min(3, 'email is too short.')
  .max(254, 'email is at most 254 characters.')
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'email is an email address.');

/** One seat of a roster: a role and who holds it. One person may hold more than one role (D-054). */
const seatSchema = <R extends readonly [string, ...string[]]>(roles: R) =>
  strictObject(
    { role: enumOf(roles, 'role is a role of the staff list.'), email: seatEmail },
    'A seat is { role, email }.',
  );

const rosterOf = <R extends readonly [string, ...string[]]>(roles: R) =>
  array(seatSchema(roles), 'roster is a list.')
    .max(roles.length * STAFF_ROLE_MAX, 'roster has too many seats.')
    .refine(
      (seats) => new Set(seats.map((seat) => `${seat.role} ${seat.email}`)).size === seats.length,
      'roster has the same person in the same role twice.',
    );

const placeLine = (key: string) =>
  string(`${key} is text.`)
    .trim()
    .min(1, `${key} is not empty.`)
    .max(120, `${key} is at most 120 characters.`);

/**
 * The last change of the record that a form was opened with (its `updatedAt` or `changedAt`), `null`
 * for one that was not there yet: when the record has another by now, the save is a 409 `CONFLICT`
 * (docs/ARCHITECTURE.md §10.2 rule 5). An app of before this field leaves it out: no check.
 */
const seen = isoTime('seen').nullable().optional();

/** A hub's or a warehouse's record as it is saved (D-529 rule 3); the map's pin comes with addresses (D-347). */
const siteBody = {
  name: placeLine('name'),
  addressLines: array(placeLine('addressLines[]'), 'addressLines is a list.')
    .min(1, 'addressLines has at least one line.')
    .max(3, 'addressLines has at most 3 lines.'),
  pincode: string('pincode is text.').regex(PINCODE, 'pincode is six digits, the first not 0.'),
  phone: string('phone is text.').regex(/^\d{10,11}$/, 'phone is 10 or 11 digits.'),
  seen,
};

export const hubBody = { ...siteBody, roster: rosterOf(HUB_STAFF_ROLES) };
export const warehouseBody = { ...siteBody, roster: rosterOf(WAREHOUSE_STAFF_ROLES) };

const siteId = string('id is text.').regex(OBJECT_ID, 'id is 24 hex characters.');

/** The hub or the warehouse the person said yes to archive: its place may have another by now. */
const archiveBody = { id: siteId };

const siteFields = {
  id: siteId,
  name: string(),
  addressLines: array(string()),
  pincode: string(),
  phone: string(),
  updatedAt: isoTime('updatedAt'),
  updatedBy: string('updatedBy is an account id.'),
};

/** A hub as its Admin sees it, with its roster and what the staff list still asks for. */
export const hubSchema = strictObject(
  {
    ...siteFields,
    subDistrictCode: lgdCode('subDistrictCode'),
    roster: array(seatSchema(HUB_STAFF_ROLES)),
    short: array(
      strictObject({
        role: enumOf(HUB_STAFF_ROLES),
        has: count('has'),
        asked: count('asked'),
      }),
    ),
  },
  'A hub is its record, its roster and its shortfall.',
);
export type Hub = output<typeof hubSchema>;

/** A district's main warehouse as its Super Admin sees it (D-015). */
export const warehouseSchema = strictObject(
  {
    ...siteFields,
    districtCode: lgdCode('districtCode'),
    roster: array(seatSchema(WAREHOUSE_STAFF_ROLES)),
    short: array(
      strictObject({
        role: enumOf(WAREHOUSE_STAFF_ROLES),
        has: count('has'),
        asked: count('asked'),
      }),
    ),
  },
  'A warehouse is its record, its roster and its shortfall.',
);
export type Warehouse = output<typeof warehouseSchema>;

/**
 * How long a place that was turned off is "Closing" at the least (D-541 rule 5): time for a wrong
 * switch to be put right with "Keep it open". It goes off then, once nothing is open there.
 */
export const AREA_CLOSING_MINUTES = 30;

/**
 * A switch as it stands: on or off, its last change, if any, and "Closing" while it is off for new
 * orders but not yet done with its open ones: since when, and from when it can be off for good.
 */
const switchSchema = strictObject(
  {
    on: literal(true).or(literal(false)),
    changedAt: isoTime('changedAt').nullable(),
    changedBy: string('changedBy is an account id.').nullable(),
    closing: strictObject(
      { since: isoTime('since'), offFrom: isoTime('offFrom') },
      'closing is { since, offFrom }.',
    ).nullable(),
  },
  'A switch is { on, changedAt, changedBy, closing }.',
);
export type AreaSwitch = output<typeof switchSchema>;

/** What is still open in a place: the orders to deliver and the returns to pick up (D-541 rule 6). */
export const openWorkSchema = strictObject(
  { orders: count('orders'), returns: count('returns') },
  'Open work is { orders, returns }.',
);
export type OpenWork = output<typeof openWorkSchema>;

/**
 * Why a place is not ready to go on, or, once on, what it lacks now (D-022: a warning only). The
 * app turns each into a sentence.
 */
export const AREA_GAPS = [
  'retired',
  'noHub',
  'hubStaffShort',
  'noWarehouse',
  'warehouseStaffShort',
  'noSubDistrictOn',
  'noDistrictOn',
  /** Some of its data's pincodes still "Need a look" (D-531 rule 7): `pincodesToLook` says how many. */
  'pincodesToLook',
] as const;
export type AreaGap = (typeof AREA_GAPS)[number];
const gapsSchema = array(enumOf(AREA_GAPS, 'A gap is one of AREA_GAPS.'));

/** A state on Master's "Areas" page (D-529 rule 4). */
export const stateAreaSchema = strictObject(
  {
    code: lgdCode('code'),
    name: string(),
    switch: switchSchema,
    live: literal(true).or(literal(false)),
    open: openWorkSchema,
    districts: count('districts'),
    districtsOn: count('districtsOn'),
    gaps: gapsSchema,
  },
  'A state is its switch, whether it is live, what is open there, its districts and what it lacks.',
);
export type StateArea = output<typeof stateAreaSchema>;

/** A district under its state, and on its Super Admin's page. */
export const districtAreaSchema = strictObject(
  {
    code: lgdCode('code'),
    name: string(),
    stateCode: lgdCode('stateCode'),
    switch: switchSchema,
    live: literal(true).or(literal(false)),
    open: openWorkSchema,
    warehouse: literal(true).or(literal(false)),
    subDistricts: count('subDistricts'),
    subDistrictsOn: count('subDistrictsOn'),
    /** Its sub-districts that have a hub: with none, no warehouse and never on, it is not started. */
    hubs: count('hubs'),
    /** The people waiting for one of its pincodes, each once (D-541 rules 4 and 7). */
    waiting: count('waiting'),
    gaps: gapsSchema,
  },
  'A district is its switch, whether it is live, what is open there, its warehouse, its sub-districts and hubs, who waits and what it lacks.',
);
export type DistrictArea = output<typeof districtAreaSchema>;

/**
 * A district's state as the district's page needs it (D-537 rule 2): its name, its switch and how
 * many of its districts are on, since the last one going off takes the state off with it (D-015).
 * A Super Admin's scope is the district, so the state's own route does not answer them.
 */
export const districtStateSchema = strictObject(
  {
    code: lgdCode('code'),
    name: string(),
    on: literal(true).or(literal(false)),
    districtsOn: count('districtsOn'),
  },
  "A district's state is { code, name, on, districtsOn }.",
);
export type DistrictState = output<typeof districtStateSchema>;

/** A sub-district and its hub, under its district and on its Admin's page. */
export const subDistrictAreaSchema = strictObject(
  {
    code: lgdCode('code'),
    name: string(),
    districtCode: lgdCode('districtCode'),
    switch: switchSchema,
    live: literal(true).or(literal(false)),
    open: openWorkSchema,
    hub: literal(true).or(literal(false)),
    /** What its hub's staff list still asks for, "Delivery Partner 1/2" (D-022); none with no hub. */
    short: array(
      strictObject({
        role: enumOf(HUB_STAFF_ROLES),
        has: count('has'),
        asked: count('asked'),
      }),
      'short is a list.',
    ),
    /** Its data's pincodes that still "Need a look" in its state (D-531 rule 7). */
    pincodesToLook: count('pincodesToLook'),
    gaps: gapsSchema,
  },
  "A sub-district is its switch, whether it is live, what is open there, its hub and its staff's shortfall, its pincodes to look at and what it lacks.",
);
export type SubDistrictArea = output<typeof subDistrictAreaSchema>;

// Audit's own limits (services/audit.ts); audit imports this file, so they are told here again,
// and a test keeps the two the same.
export const AREA_REASON_MIN = 10;
export const AREA_REASON_MAX = 500;

const reasonField = string('reason is required.')
  .trim()
  .min(AREA_REASON_MIN, `reason is ${String(AREA_REASON_MIN)} characters or more.`)
  .max(AREA_REASON_MAX, `reason is ${String(AREA_REASON_MAX)} characters or less.`);

/** A switch's change: on or off, and why (AC-ADMIN-5), with a fresh code (D-185). */
const switchBody = { on: literal(true).or(literal(false)), reason: reasonField };

/** The staff list with what the live places have, so Master sees a change's effect before saving it (D-022). */
export const staffPlanPageSchema = strictObject(
  {
    plan: staffPlanSchema,
    changedAt: isoTime('changedAt').nullable(),
    changedBy: string('changedBy is an account id.').nullable(),
    /** Each live hub's and live warehouse's count of each role, without the people. */
    liveHubs: array(
      strictObject({
        subDistrictCode: lgdCode('subDistrictCode'),
        name: string(),
        has: hubCountsSchema,
      }),
    ),
    liveWarehouses: array(
      strictObject({
        districtCode: lgdCode('districtCode'),
        name: string(),
        has: warehouseCountsSchema,
      }),
    ),
  },
  'The staff list page is the plan, its last change, and what the live places have.',
);
export type StaffPlanPage = output<typeof staffPlanPageSchema>;

// --- Pincodes and their primaries (D-531, D-534) -------------------------------------------------

/** Who chose a pincode's primary in a state: the data, or an Admin, whose choice an import keeps (D-016 rule 1). */
export const PINCODE_PRIMARY_BY = ['data', 'admin'] as const;
export type PincodePrimaryBy = (typeof PINCODE_PRIMARY_BY)[number];

const pincodeText = string('pincode is text.').regex(
  PINCODE,
  'pincode is six digits, the first not 0.',
);
const yesNo = (key: string) => boolean(`${key} is true or false.`);

/** A place by its LGD code and its name. */
export const placeRefSchema = strictObject(
  { code: lgdCode('code'), name: string() },
  'A place is { code, name }.',
);
export type PlaceRef = output<typeof placeRefSchema>;

/** A sub-district a pincode goes to, or can go to, in a state: its district, and whether it is live now. */
export const pincodeSubDistrictSchema = strictObject(
  {
    code: lgdCode('code'),
    name: string(),
    district: placeRefSchema,
    live: yesNo('live'),
  },
  'A sub-district of a pincode is { code, name, district, live }.',
);
export type PincodeSubDistrict = output<typeof pincodeSubDistrictSchema>;

/**
 * A pincode in one of its states, on a sub-district's page (D-531 rules 4 and 5, D-534): its
 * sub-districts of that state in the data with their villages (most first), its primary there and
 * who chose it, "Needs a look", and whether the asker may move it now: its primary is not live, or
 * the asker's areas reach its primary (D-534 rule 3). A pincode of two states has a row for each.
 */
export const statePincodeSchema = strictObject(
  {
    pincode: pincodeText,
    state: placeRefSchema,
    otherStates: array(placeRefSchema, 'otherStates is a list.'),
    subDistricts: array(
      strictObject(
        {
          code: lgdCode('code'),
          name: string(),
          district: placeRefSchema,
          live: yesNo('live'),
          villages: count('villages'),
        },
        'A sub-district in the data is { code, name, district, live, villages }.',
      ),
      'subDistricts is a list.',
    ),
    primary: pincodeSubDistrictSchema.nullable(),
    primaryBy: enumOf(PINCODE_PRIMARY_BY, 'primaryBy is data or admin.'),
    dataPrimary: lgdCode('dataPrimary').nullable(),
    review: yesNo('review'),
    movable: yesNo('movable'),
  },
  'A pincode in a state is its sub-districts, its primary, who chose it and "Needs a look".',
);
export type StatePincode = output<typeof statePincodeSchema>;

/** A pincode with no sub-district in a state (D-531 rule 4): the state's Admins map it (D-534 rule 2). */
export const unmappedPincodeSchema = strictObject(
  {
    pincode: pincodeText,
    state: placeRefSchema,
    otherStates: array(placeRefSchema, 'otherStates is a list.'),
  },
  'An unmapped pincode is { pincode, state, otherStates }.',
);
export type UnmappedPincode = output<typeof unmappedPincodeSchema>;

/** The most sub-districts "Mine" lists; a wider scope chooses from the states instead. */
export const MY_SUB_DISTRICTS_MAX = 500;

/**
 * The sub-districts of the asker (D-534 rule 1): with a state-wide or wider scope it chooses from
 * the states (`wide`); with narrower ones, these are the sub-districts they reach, by state,
 * district and name. One of them alone is the Admin app's first page.
 */
export const myAreasSchema = strictObject(
  {
    wide: yesNo('wide'),
    subDistricts: array(
      strictObject(
        {
          code: lgdCode('code'),
          name: string(),
          district: placeRefSchema,
          state: placeRefSchema,
        },
        'A sub-district of mine is { code, name, district, state }.',
      ),
      'subDistricts is a list.',
    ).max(MY_SUB_DISTRICTS_MAX, `subDistricts has at most ${String(MY_SUB_DISTRICTS_MAX)}.`),
  },
  'My areas are { wide, subDistricts }.',
);
export type MyAreas = output<typeof myAreasSchema>;

/** A pincode's place in words, never its hub. */
const placeWordsSchema = strictObject(
  { subDistrict: string(), district: string(), state: string() },
  'A place is { subDistrict, district, state }.',
);

/**
 * The public check of a pincode (D-531 rule 6): for each of its states, its primary's place in
 * words and whether it is served; never its hub. Where it is served, also when an order placed now
 * arrives and what delivery costs (D-538 rule 6). A pincode the master does not have, and one the
 * last import retired, each have their own answer.
 */
export const pincodeCheckSchema = discriminatedUnion(
  'status',
  [
    strictObject({ status: literal('unknown'), pincode: pincodeText }),
    strictObject({ status: literal('retired'), pincode: pincodeText }),
    strictObject({
      status: literal('known'),
      pincode: pincodeText,
      states: array(
        strictObject(
          {
            state: placeRefSchema,
            place: placeWordsSchema.nullable(),
            available: yesNo('available'),
            /** Only where it is served. */
            delivery: publicDeliverySchema.nullable(),
          },
          'A state of a pincode is { state, place, available, delivery }.',
        ),
        'states is a list.',
      ).min(1, 'states has at least one state.'),
    }),
  ],
  'A pincode check is unknown, retired or known.',
);
export type PincodeCheck = output<typeof pincodeCheckSchema>;

/**
 * Where the location master has a pincode (D-537 rule 5): each of its states with its data's
 * sub-districts there. One the master does not have, or the last import retired, is not `known`.
 * The form of a hub and of a warehouse reads it, to say where the address's pincode is.
 */
export const pincodePlacesSchema = strictObject(
  {
    pincode: pincodeText,
    known: yesNo('known'),
    states: array(
      strictObject(
        {
          state: placeRefSchema,
          subDistricts: array(
            strictObject(
              { code: lgdCode('code'), name: string(), district: placeRefSchema },
              'A sub-district of the data is { code, name, district }.',
            ),
            'subDistricts is a list.',
          ),
        },
        'A state of a pincode is { state, subDistricts }.',
      ),
      'states is a list.',
    ),
  },
  'The places of a pincode are { pincode, known, states }.',
);
export type PincodePlaces = output<typeof pincodePlacesSchema>;

/** A hub's or a warehouse's own place: a warehouse has no sub-district of its own (D-015). */
export interface SitePlace {
  stateCode: number;
  districtCode: number;
  subDistrictCode?: number;
}

/**
 * How the pincode of a hub's or a warehouse's address stands to its place (D-537 rule 5): only
 * `otherState` stops the save; `otherDistrict`, `otherSubDistrict` and `unknown` are warnings,
 * since an address at a border, or one the data misses, may well be right.
 */
export type SitePincodeStand =
  'here' | 'otherState' | 'otherDistrict' | 'otherSubDistrict' | 'unknown';

export function sitePincodeStand(places: PincodePlaces, site: SitePlace): SitePincodeStand {
  if (!places.known) return 'unknown';
  const inState = places.states.find((one) => one.state.code === site.stateCode);
  if (inState === undefined) return 'otherState';
  // In the state, but the data gives it no sub-district there (D-016 rule 8).
  if (inState.subDistricts.length === 0) return 'unknown';
  const inDistrict = inState.subDistricts.filter((sub) => sub.district.code === site.districtCode);
  if (inDistrict.length === 0) return 'otherDistrict';
  const { subDistrictCode } = site;
  return subDistrictCode === undefined || inDistrict.some((sub) => sub.code === subDistrictCode)
    ? 'here'
    : 'otherSubDistrict';
}

// --- The waitlist of the pincodes not served yet (D-046, D-541) -----------------------------------

/** The most pincodes one account waits for (D-541 rule 1). */
export const WAITLIST_PINCODES_MAX = 5;
/** How long a pincode is live, without a stop, before its waitlist is told (D-541 rule 3). */
export const WAITLIST_OPEN_MINUTES = 30;
/** "New in the last 30 days" on Master's waitlist (D-541 rule 4). */
export const WAITLIST_RECENT_DAYS = 30;

/** A pincode the asker waits for: its state, its place in words where it has one, and since when. */
export const waitlistEntrySchema = strictObject(
  {
    pincode: pincodeText,
    state: placeRefSchema,
    place: placeWordsSchema.nullable(),
    joinedAt: isoTime('joinedAt'),
    /** Served now: the news of it is on its way. */
    available: yesNo('available'),
  },
  'A waitlist entry is { pincode, state, place, joinedAt, available }.',
);
export type WaitlistEntry = output<typeof waitlistEntrySchema>;

export const myWaitlistSchema = strictObject(
  {
    items: array(waitlistEntrySchema, 'items is a list.').max(
      WAITLIST_PINCODES_MAX,
      `items has at most ${String(WAITLIST_PINCODES_MAX)}.`,
    ),
  },
  'My waitlist is { items }.',
);
export type MyWaitlist = output<typeof myWaitlistSchema>;

/** A pincode with how many wait for it, and how many of them came lately: counts only, no person. */
export const waitlistPincodeSchema = strictObject(
  { pincode: pincodeText, people: count('people'), recent: count('recent') },
  'A waited pincode is { pincode, people, recent }.',
);
export type WaitlistPincode = output<typeof waitlistPincodeSchema>;

/**
 * Master's waitlist (D-541 rule 4): each district people wait for, with what it still lacks to open,
 * the most waited first; and each state's waited pincodes that have no sub-district yet. A person is
 * counted once in a district, whatever the number of their pincodes there.
 */
export const waitlistSummarySchema = strictObject(
  {
    /** Everyone who waits, each once, and the pincodes they wait for. */
    people: count('people'),
    pincodes: count('pincodes'),
    districts: array(
      strictObject(
        {
          state: placeRefSchema,
          /** `waiting` is its people. */
          district: districtAreaSchema,
          recent: count('recent'),
          pincodes: count('pincodes'),
        },
        'A waited district is { state, district, recent, pincodes }.',
      ),
      'districts is a list.',
    ),
    unmapped: array(
      strictObject(
        {
          state: placeRefSchema,
          people: count('people'),
          recent: count('recent'),
          pincodes: array(waitlistPincodeSchema, 'pincodes is a list.'),
        },
        "A state's waited pincodes with no mapping are { state, people, recent, pincodes }.",
      ),
      'unmapped is a list.',
    ),
  },
  'The waitlist is { people, pincodes, districts, unmapped }.',
);
export type WaitlistSummary = output<typeof waitlistSummarySchema>;

/** A district's waitlist: its sub-districts people wait for, each with its pincodes. */
export const waitlistDistrictSchema = strictObject(
  {
    state: placeRefSchema,
    district: districtAreaSchema,
    recent: count('recent'),
    subDistricts: array(
      strictObject(
        {
          subDistrict: subDistrictAreaSchema,
          people: count('people'),
          recent: count('recent'),
          pincodes: array(waitlistPincodeSchema, 'pincodes is a list.'),
        },
        'A waited sub-district is { subDistrict, people, recent, pincodes }.',
      ),
      'subDistricts is a list.',
    ),
  },
  "A district's waitlist is { state, district, recent, subDistricts }.",
);
export type WaitlistDistrict = output<typeof waitlistDistrictSchema>;

// --- The legal checklist of a state (D-134, D-541 rule 8): dummy records, which stop nothing ------

/** The items every state has, and those of every district with a warehouse. */
export const LEGAL_STATE_ITEMS = ['gst-registration', 'tcs-registration', 'gig-workers'] as const;
export const LEGAL_DISTRICT_ITEMS = ['shops-and-establishments', 'fire-safety'] as const;
export const LEGAL_ITEM_NAMES: Readonly<
  Record<(typeof LEGAL_STATE_ITEMS)[number] | (typeof LEGAL_DISTRICT_ITEMS)[number], string>
> = Object.freeze({
  'gst-registration': 'GST registration',
  'tcs-registration': 'TCS registration',
  'gig-workers': 'Gig-worker rules',
  'shops-and-establishments': 'Shops and Establishments',
  'fire-safety': 'Fire Safety approval',
});

export const LEGAL_STATUSES = ['notStarted', 'applied', 'done'] as const;
export type LegalStatus = (typeof LEGAL_STATUSES)[number];

export const LEGAL_NAME_MAX = 80;
export const LEGAL_NUMBER_MAX = 40;
export const LEGAL_NOTE_MAX = 500;
/** An item's first and last day: a year of two digits, 0027 for 2027, is a slip, as in a holiday. */
export const LEGAL_DAY_MIN = HOLIDAY_DAY_MIN;
export const LEGAL_DAY_MAX = HOLIDAY_DAY_MAX;
/** The most items a state's own people add, its districts' included. */
export const LEGAL_ITEMS_ADDED_MAX = 50;

const legalItemId = string('itemId is text.').regex(
  /^[a-z0-9][a-z0-9-]{0,39}$/,
  'itemId is the id of an item of the checklist.',
);
const legalName = string('name is text.')
  .trim()
  .min(1, 'name is not empty.')
  .max(LEGAL_NAME_MAX, `name is at most ${String(LEGAL_NAME_MAX)} characters.`);
const legalText = (key: string, max: number) =>
  string(`${key} is text.`)
    .trim()
    .min(1, `${key} is not empty.`)
    .max(max, `${key} is at most ${String(max)} characters.`);

/** What a person fills in for an item; the number is a dummy one, shown with its badge (D-145 rule 3). */
export const legalFieldsSchema = strictObject(
  {
    status: enumOf(LEGAL_STATUSES, 'status is notStarted, applied or done.'),
    number: legalText('number', LEGAL_NUMBER_MAX).nullable(),
    validUntil: iso.date('validUntil is a date, like 2027-03-31.').nullable(),
    note: legalText('note', LEGAL_NOTE_MAX).nullable(),
  },
  'An item is filled in with { status, number, validUntil, note }.',
);
export type LegalFields = output<typeof legalFieldsSchema>;

/**
 * Its day in a change. The range is only here: an item kept before it with a day outside still has
 * to come in an answer, to be opened and put right.
 */
const legalDay = legalFieldsSchema.shape.validUntil.refine(
  (day) => day === null || (day >= LEGAL_DAY_MIN && day <= LEGAL_DAY_MAX),
  `validUntil is from ${LEGAL_DAY_MIN} to ${LEGAL_DAY_MAX}.`,
);

export const legalItemSchema = strictObject(
  {
    ...legalFieldsSchema.shape,
    id: legalItemId,
    name: legalName,
    /** Added by the state's own people, who can take it away again. */
    added: yesNo('added'),
    changedAt: isoTime('changedAt').nullable(),
    changedBy: string('changedBy is an account id.').nullable(),
  },
  'An item is its name, what is filled in and its last change.',
);
export type LegalItem = output<typeof legalItemSchema>;

/** A state's checklist: its own items, then those of each of its districts with a warehouse. */
export const legalChecklistSchema = strictObject(
  {
    state: placeRefSchema,
    done: count('done'),
    total: count('total'),
    areas: array(
      strictObject(
        {
          /** `null` for the state itself. */
          district: placeRefSchema.nullable(),
          items: array(legalItemSchema, 'items is a list.'),
        },
        "An area's items are { district, items }.",
      ),
      'areas is a list.',
    ),
  },
  'A legal checklist is { state, done, total, areas }.',
);
export type LegalChecklist = output<typeof legalChecklistSchema>;

/** Logistics' own answers of the import (D-528) and of the areas (D-529). */
export const logisticsErrors = defineErrors('logistics', {
  /** A switch cannot go on: the level below it is not ready (D-529 rule 1); the message names what. */
  AREA_NOT_READY: 409,
  /** A hub or a warehouse cannot be archived while its switch is on, or closing (D-541 rule 5). */
  AREA_SWITCH_ON: 409,
  /** A place the last import did not have takes no new hub, warehouse or switch. */
  PLACE_RETIRED: 409,
  /** The import takes no more parts, or no more steps of this kind: it is past them. */
  IMPORT_CLOSED: 409,
  /** A part's number is past the import's parts. */
  PART_OUT_OF_RANGE: 422,
  /** A part came again with other rows than the first time. */
  PART_CHANGED: 409,
  /** The dry run asks for every part, and the parts' digest to be the import's. */
  PARTS_MISSING: 409,
  DIGEST_MISMATCH: 409,
  /** The apply asks for a dry run without errors, of the last 24 hours. */
  NOT_READY: 409,
  DRY_RUN_EXPIRED: 409,
  /** An import is applying now: no other starts until it ends. */
  IMPORT_RUNNING: 409,
  /** The pincode is not in that state, or the sub-district is not in it (D-531 rule 4). */
  PINCODE_STATE: 409,
  /** A primary outside the pincode's data in that state asks for the other route (D-534 rule 4). */
  PRIMARY_OUTSIDE_DATA: 409,
  /** The pincode is served by its live primary: only that sub-district's Admin, or a role above, moves it (D-534 rule 3). */
  PRIMARY_LIVE_ELSEWHERE: 409,
  /** The data gives the pincode one sub-district in that state, or none: there is no choice to look at (D-536). */
  PINCODE_ONE_PLACE: 409,
  /** The pincode of a hub's or a warehouse's address is only in another state (D-537 rule 5). */
  SITE_PINCODE_STATE: 422,
  /** Someone changed the area's delivery settings after this change's were read (D-538 rule 5). */
  DELIVERY_CHANGED: 409,
  /** The pincode is served there already: there is nothing to wait for (D-541 rule 1). */
  WAITLIST_SERVED: 409,
  /** The account waits for as many pincodes as it may. */
  WAITLIST_FULL: 409,
  /** The state's people have added as many items to its checklist as it holds. */
  LEGAL_ITEMS_FULL: 409,
});

/** Reading the location master and its imports: the owner's now; area roles come with ST-5 of identity. */
const locationRead = definePermission({
  name: 'logistics.location.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/** Starting an import, sending its parts and its dry run (D-528): Master's, never a sub-role's. */
const locationImport = definePermission({
  name: 'logistics.location.import',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** Applying a dry run (D-528 rule 3): with a fresh code, as in D-185's list. */
const locationApply = definePermission({
  name: 'logistics.location.apply',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** Reading the areas, their switches, hubs and warehouses, and the staff list (D-529). */
const areaRead = definePermission({
  name: 'logistics.area.read',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/** A state's switch (D-015): Master's, with a fresh code (D-185). */
const stateSwitch = definePermission({
  name: 'logistics.state.switch',
  scope: 'state',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** A district's switch (D-015): its Super Admin's, and a role above. */
const districtSwitch = definePermission({
  name: 'logistics.district.switch',
  scope: 'district',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** A sub-district's switch, which is its hub's too (D-529 rule 1): its Admin's, and a role above. */
const subDistrictSwitch = definePermission({
  name: 'logistics.sub_district.switch',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** A district's main warehouse and its roster (D-529 rules 2 and 3): Super Admin now, Logistics Head too in phase 6. */
const warehouseManage = definePermission({
  name: 'logistics.warehouse.manage',
  scope: 'district',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/** A sub-district's hub and its roster (D-529 rules 2 and 3): Admin now, Logistics Head too in phase 6. */
const hubManage = definePermission({
  name: 'logistics.hub.manage',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/** The one staff list (D-022): only Master changes it, with a fresh code (D-529 rule 4). */
const staffPlanChange = definePermission({
  name: 'logistics.staff_plan.change',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * An area's delivery settings (D-538 rule 5): Master's now, the Logistics Head's too in phase 6;
 * with the reason and a fresh code (D-185).
 */
const deliverySettingsChange = definePermission({
  name: 'logistics.delivery_settings.change',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * "Looks right" on a pincode in the data of the Admin's sub-district (D-531 rule 5), and "Look
 * again", which takes it back (D-536): each kept in the audit trail, with no code.
 */
const pincodeLook = definePermission({
  name: 'logistics.pincode.look',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/**
 * A pincode's primary in a state, among its data's sub-districts there, or an unmapped one on the
 * Admin's own sub-district (D-531 rule 5, D-534 rule 3): with the reason and a fresh code (D-185).
 */
const pincodePrimary = definePermission({
  name: 'logistics.pincode.primary',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * A primary outside the pincode's data (D-531 rule 5, D-534 rule 4): a Super Admin in their
 * district, Master in any state; with the reason and a fresh code.
 */
const pincodeOverride = definePermission({
  name: 'logistics.pincode.override',
  scope: 'district',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** A person's own waitlist (D-541 rule 1): the pincodes they want delivery to. */
const waitlistManage = definePermission({
  name: 'logistics.waitlist.manage',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: false,
});

/** How many wait, and where: Master's look at what to open next (D-541 rule 4). */
const waitlistRead = definePermission({
  name: 'logistics.waitlist.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/**
 * A state's page and its legal checklist (D-541 rules 7 and 8): its State Admin's, and a role above.
 * The app shows "State" to who holds it, since only a state-wide scope reaches it.
 */
const legalManage = definePermission({
  name: 'logistics.legal.manage',
  scope: 'state',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

export const logisticsPermissions = Object.freeze({
  locationRead,
  locationImport,
  locationApply,
  areaRead,
  stateSwitch,
  districtSwitch,
  subDistrictSwitch,
  warehouseManage,
  hubManage,
  staffPlanChange,
  deliverySettingsChange,
  pincodeLook,
  pincodePrimary,
  pincodeOverride,
  waitlistManage,
  waitlistRead,
  legalManage,
});

/** The actions of logistics that audit keeps (D-486 rule 4, D-528 rule 3, D-529). */
export const logisticsAuditActions = defineAuditActions('logistics', {
  'location.imported': {
    description:
      'The location master was imported from an LGD file after its dry run: the counts before and after.',
    shown: ['digest', 'downloadedOn', 'states', 'districts', 'subDistricts', 'pincodes'],
  },
  'area.switched': {
    description:
      'A switch of a state, a district or a sub-district and its hub was turned on or off, with the reason. Turned off, it is closing first; turned on while closing, it was kept open.',
    shown: ['on', 'closing'],
  },
  'area.closed': {
    description:
      'A place that was closing went off: its time was up and no order or return was open there. The system does it.',
    shown: ['on', 'closing'],
  },
  'hub.saved': {
    description:
      "A hub's record or its roster was saved; the roster's people are not shown, only how many of each role.",
    shown: ['name', 'pincode', 'archived', ...HUB_STAFF_ROLES],
  },
  'warehouse.saved': {
    description:
      "A warehouse's record or its roster was saved; the roster's people are not shown, only how many of each role.",
    shown: ['name', 'pincode', 'archived', ...WAREHOUSE_STAFF_ROLES],
  },
  'staffPlan.changed': {
    description: 'The one staff list of the hubs and the warehouses was changed, with the reason.',
    shown: [...HUB_STAFF_ROLES, ...WAREHOUSE_STAFF_ROLES],
  },
  'deliverySettings.changed': {
    description:
      "A delivery setting of India or of an area was changed, or its own value was taken away, with the reason. Amounts are in rupees; no value means the area above's is in force.",
    shown: [
      'fee',
      'freeFrom',
      'cutOff',
      'trip',
      'deliveryDays',
      'closedDays',
      'payOnDelivery',
      'payOnDeliveryMax',
      'firstOrderMax',
      'holidays',
      ...HOLIDAYS_ADDED_FIELDS,
      ...HOLIDAYS_REMOVED_FIELDS,
    ],
  },
  'pincode.primaryChanged': {
    description:
      "A pincode's primary sub-district in one of its states was changed, or an unmapped one was mapped, with the reason.",
    shown: ['primary', 'primaryBy', 'review'],
  },
  'pincode.lookedRight': {
    description: `A pincode's primary in one of its states was marked right: "Needs a look" went off.`,
    shown: ['review'],
  },
  'pincode.lookAgain': {
    description: `A pincode in one of its states was marked to look at again: "Needs a look" came back.`,
    shown: ['review'],
  },
  'legalItem.added': {
    description: "An item was added to a state's legal checklist.",
    shown: ['name', 'district'],
  },
  'legalItem.changed': {
    description: "An item of a state's legal checklist was filled in; its note is not shown.",
    shown: ['status', 'number', 'validUntil'],
  },
  'legalItem.removed': {
    description: "An item the state's people had added was taken off its legal checklist.",
    shown: ['name', 'district'],
  },
});

/**
 * A switch changed (TASK 10 §3.3 rule 6): the sub-districts of its state whose switch is on, split
 * by whether they are live now, so commerce's copy checks an order against them (§2.4 rule 3). One
 * aggregate a state, its version counting up, so a copy takes them in order.
 */
export const areaChangedEvent = defineEvent({
  type: 'logistics.area.changed',
  version: 1,
  description:
    "A switch of an area changed: its state's sub-districts that are on, and which of them are live.",
  data: {
    level: enumOf(AREA_LEVELS, 'level is a level of an area.'),
    code: lgdCode('code'),
    on: literal(true).or(literal(false)),
    stateCode: lgdCode('stateCode'),
    live: array(lgdCode('live[]'), 'live is a list of sub-district codes.'),
    notLive: array(lgdCode('notLive[]'), 'notLive is a list of sub-district codes.'),
  },
});

/**
 * A waited pincode is live, for `WAITLIST_OPEN_MINUTES` without a stop (D-541 rule 3): one event an
 * entry, whose person notify tells once. The entry is done with it.
 */
export const waitlistOpenedEvent = defineEvent({
  type: 'logistics.waitlist.opened',
  version: 1,
  description: 'A pincode an account waited for is served now: the account is told once.',
  data: {
    accountId: string('accountId is required.').regex(OBJECT_ID, 'accountId is an id.'),
    pincode: pincodeText,
    stateCode: lgdCode('stateCode'),
  },
});

/** The kinds of place with a staff roster: a sub-district's hub, a district's main warehouse. */
export const STAFF_SITES = ['hub', 'warehouse'] as const;
export type StaffSite = (typeof STAFF_SITES)[number];

/**
 * A hub or a main warehouse whose area is on is short of staff, for `STAFF_SHORT_MINUTES` at the
 * least, or shorter than was last told (D-549 rules 1 and 2): notify tells who answers for it. With
 * nothing in `short` what was told is put right: its staff is whole again, or its area is off. One
 * aggregate a site, its version counting up, so the news and its end come in order.
 */
export const staffShortChangedEvent = defineEvent({
  type: 'logistics.staffShort.changed',
  version: 1,
  description:
    'A hub or a main warehouse is short of staff, or no longer: who answers for it is told once.',
  data: {
    site: enumOf(STAFF_SITES, 'site is hub or warehouse.'),
    name: string('name is text.').min(1, 'name is not empty.').max(120, 'name is too long.'),
    stateCode: lgdCode('stateCode'),
    districtCode: lgdCode('districtCode'),
    /** A hub's sub-district; a warehouse is a whole district's. */
    subDistrictCode: lgdCode('subDistrictCode').nullable(),
    short: array(
      strictObject(
        {
          role: enumOf(
            [...HUB_STAFF_ROLES, ...WAREHOUSE_STAFF_ROLES],
            'role is a role of the staff list.',
          ),
          has: count('has'),
          asked: count('asked'),
        },
        'A shortfall is { role, has, asked }.',
      ),
      'short is a list.',
    ),
  },
});

const noBody = nothing('The answer has no body.');
const importParams = { importId };
// Each check its own message: a check with none would take the type's, and its change go unseen.
const codeParam = (key: string) =>
  string(`${key} is text.`).regex(LGD_CODE, `${key} is an LGD code.`);
const stateParams = { stateCode: codeParam('stateCode') };
const districtParams = { districtCode: codeParam('districtCode') };
const subDistrictParams = { subDistrictCode: codeParam('subDistrictCode') };
const notReady = {
  LOGISTICS_AREA_NOT_READY: logisticsErrors.LOGISTICS_AREA_NOT_READY,
  LOGISTICS_PLACE_RETIRED: logisticsErrors.LOGISTICS_PLACE_RETIRED,
};
/**
 * A delivery setting of an area, or its own value taken away, and why (D-538 rules 2 and 5), with the
 * version of the settings the person saw, so a change made meanwhile is never written over unseen.
 */
const areaDeliveryBody = {
  change: areaDeliveryChangeSchema,
  version: deliveryVersionSchema,
  reason: reasonField,
};
const indiaDeliveryErrors = {
  LOGISTICS_DELIVERY_CHANGED: logisticsErrors.LOGISTICS_DELIVERY_CHANGED,
};
const areaDeliveryErrors = {
  ...indiaDeliveryErrors,
  LOGISTICS_PLACE_RETIRED: logisticsErrors.LOGISTICS_PLACE_RETIRED,
};
const siteErrors = {
  LOGISTICS_PLACE_RETIRED: logisticsErrors.LOGISTICS_PLACE_RETIRED,
  LOGISTICS_SITE_PINCODE_STATE: logisticsErrors.LOGISTICS_SITE_PINCODE_STATE,
};
const pincodeParams = { pincode: pincodeText };
/** A pincode's new primary in one of its states, and why (AC-ADMIN-5), with a fresh code (D-185). */
const primaryBody = {
  stateCode: lgdCode('stateCode'),
  subDistrictCode: lgdCode('subDistrictCode'),
  reason: reasonField,
};
const primaryErrors = {
  LOGISTICS_PINCODE_STATE: logisticsErrors.LOGISTICS_PINCODE_STATE,
  LOGISTICS_PRIMARY_OUTSIDE_DATA: logisticsErrors.LOGISTICS_PRIMARY_OUTSIDE_DATA,
  LOGISTICS_PRIMARY_LIVE_ELSEWHERE: logisticsErrors.LOGISTICS_PRIMARY_LIVE_ELSEWHERE,
  LOGISTICS_PLACE_RETIRED: logisticsErrors.LOGISTICS_PLACE_RETIRED,
};

export const logisticsRoutes = Object.freeze({
  location: defineRoute({
    id: 'logistics.location.get',
    method: 'GET',
    path: '/api/v1/logistics/location',
    summary: 'The location master now: its last import and its counts (D-528).',
    apps: ['master'],
    permission: locationRead,
    rateLimit: 'read',
    response: locationSummarySchema,
  }),
  imports: defineRoute({
    id: 'logistics.location_import.list',
    method: 'GET',
    path: '/api/v1/logistics/location-imports',
    summary: `The last ${String(LOCATION_IMPORTS_LISTED)} imports of the location master, the newest first.`,
    apps: ['master'],
    permission: locationRead,
    rateLimit: 'read',
    response: strictObject(
      { items: array(locationImportSchema, 'items is a list.') },
      'The imports are { items }.',
    ),
  }),
  importGet: defineRoute({
    id: 'logistics.location_import.get',
    method: 'GET',
    path: '/api/v1/logistics/location-imports/:importId',
    summary: 'One import: its status, its parts, its dry run and its apply.',
    apps: ['master'],
    permission: locationRead,
    rateLimit: 'read',
    params: importParams,
    response: locationImportSchema,
  }),
  importCreate: defineRoute({
    id: 'logistics.location_import.create',
    method: 'POST',
    path: '/api/v1/logistics/location-imports',
    summary: 'Starts an import of a file of `npm run location:prepare`; an open one is cancelled.',
    apps: ['master'],
    permission: locationImport,
    rateLimit: 'write',
    body: {
      format: literal(LOCATION_FILE_FORMAT, `format is ${String(LOCATION_FILE_FORMAT)}.`),
      downloadedOn: iso.date('downloadedOn is a date, like 2026-11-22.'),
      digest: digestSchema,
      parts: int('parts is a whole number.')
        .min(1, 'parts is 1 or more.')
        .max(LOCATION_PARTS_MAX, `parts is at most ${String(LOCATION_PARTS_MAX)}.`),
      counts: countsSchema,
    },
    response: locationImportSchema,
    status: 201,
    errors: { LOGISTICS_IMPORT_RUNNING: logisticsErrors.LOGISTICS_IMPORT_RUNNING },
  }),
  importPart: defineRoute({
    id: 'logistics.location_import.part',
    method: 'PUT',
    path: '/api/v1/logistics/location-imports/:importId/parts/:part',
    summary: 'One part of an import, by its number from 1; the same part again changes nothing.',
    apps: ['master'],
    permission: locationImport,
    rateLimit: 'write',
    params: {
      importId,
      part: string('part is a number.').regex(/^[1-9]\d{0,2}$/, 'part is a number from 1.'),
    },
    body: { part: locationPartSchema },
    response: noBody,
    status: 204,
    errors: {
      LOGISTICS_IMPORT_CLOSED: logisticsErrors.LOGISTICS_IMPORT_CLOSED,
      LOGISTICS_PART_OUT_OF_RANGE: logisticsErrors.LOGISTICS_PART_OUT_OF_RANGE,
      LOGISTICS_PART_CHANGED: logisticsErrors.LOGISTICS_PART_CHANGED,
    },
  }),
  importCheck: defineRoute({
    id: 'logistics.location_import.check',
    method: 'POST',
    path: '/api/v1/logistics/location-imports/:importId/check',
    summary: 'Starts the dry run of an import whose parts are all in, as a job.',
    apps: ['master'],
    permission: locationImport,
    rateLimit: 'write',
    params: importParams,
    response: locationImportSchema,
    status: 202,
    errors: {
      LOGISTICS_IMPORT_CLOSED: logisticsErrors.LOGISTICS_IMPORT_CLOSED,
      LOGISTICS_PARTS_MISSING: logisticsErrors.LOGISTICS_PARTS_MISSING,
      LOGISTICS_DIGEST_MISMATCH: logisticsErrors.LOGISTICS_DIGEST_MISMATCH,
    },
  }),
  importApply: defineRoute({
    id: 'logistics.location_import.apply',
    method: 'POST',
    path: '/api/v1/logistics/location-imports/:importId/apply',
    summary: 'Applies a dry run without errors of the last 24 hours, as a job, with a fresh code.',
    apps: ['master'],
    permission: locationApply,
    rateLimit: 'write',
    params: importParams,
    body: { digest: digestSchema },
    response: locationImportSchema,
    status: 202,
    errors: {
      LOGISTICS_NOT_READY: logisticsErrors.LOGISTICS_NOT_READY,
      LOGISTICS_DRY_RUN_EXPIRED: logisticsErrors.LOGISTICS_DRY_RUN_EXPIRED,
      LOGISTICS_DIGEST_MISMATCH: logisticsErrors.LOGISTICS_DIGEST_MISMATCH,
      LOGISTICS_IMPORT_RUNNING: logisticsErrors.LOGISTICS_IMPORT_RUNNING,
    },
  }),
  states: defineRoute({
    id: 'logistics.state.list',
    method: 'GET',
    path: '/api/v1/logistics/areas/states',
    summary:
      'Every state with its switch, whether it is live, and its districts that are on (D-529).',
    apps: ['admin', 'super-admin', 'master'],
    permission: areaRead,
    rateLimit: 'read',
    response: strictObject(
      { items: array(stateAreaSchema, 'items is a list.') },
      'The states are { items }.',
    ),
  }),
  stateGet: defineRoute({
    id: 'logistics.state.get',
    method: 'GET',
    path: '/api/v1/logistics/areas/states/:stateCode',
    summary: 'A state and its districts, each with its switch, warehouse and sub-districts on.',
    apps: ['admin', 'super-admin', 'master'],
    permission: areaRead,
    rateLimit: 'read',
    params: stateParams,
    response: strictObject(
      { state: stateAreaSchema, districts: array(districtAreaSchema, 'districts is a list.') },
      'A state is { state, districts }.',
    ),
  }),
  stateSwitch: defineRoute({
    id: 'logistics.state.switch',
    method: 'PUT',
    path: '/api/v1/logistics/areas/states/:stateCode/switch',
    summary:
      "Turns a state's switch on (one of its districts on) or off, which closes it first (D-541 rule 5), with the reason and a fresh code.",
    apps: ['master'],
    permission: stateSwitch,
    rateLimit: 'write',
    params: stateParams,
    body: switchBody,
    response: stateAreaSchema,
    errors: notReady,
  }),
  districtGet: defineRoute({
    id: 'logistics.district.get',
    method: 'GET',
    path: '/api/v1/logistics/areas/districts/:districtCode',
    summary:
      'A district, its state, its main warehouse and its sub-districts, each with its switch and hub.',
    apps: ['admin', 'super-admin', 'master'],
    permission: areaRead,
    rateLimit: 'read',
    params: districtParams,
    response: strictObject(
      {
        district: districtAreaSchema,
        state: districtStateSchema,
        warehouse: warehouseSchema.nullable(),
        subDistricts: array(subDistrictAreaSchema, 'subDistricts is a list.'),
      },
      'A district is { district, state, warehouse, subDistricts }.',
    ),
  }),
  districtSwitch: defineRoute({
    id: 'logistics.district.switch',
    method: 'PUT',
    path: '/api/v1/logistics/areas/districts/:districtCode/switch',
    summary:
      "Turns a district's switch on (its warehouse and staff, and a sub-district on) or off, which closes it first (D-541 rule 5), with the reason and a fresh code.",
    apps: ['super-admin', 'master'],
    permission: districtSwitch,
    rateLimit: 'write',
    params: districtParams,
    body: switchBody,
    response: districtAreaSchema,
    errors: notReady,
  }),
  warehouseSave: defineRoute({
    id: 'logistics.warehouse.save',
    method: 'PUT',
    path: '/api/v1/logistics/areas/districts/:districtCode/warehouse',
    summary: "Makes or changes a district's main warehouse and its roster (D-529 rules 2 and 3).",
    apps: ['super-admin'],
    permission: warehouseManage,
    rateLimit: 'write',
    params: districtParams,
    body: warehouseBody,
    response: warehouseSchema,
    errors: siteErrors,
  }),
  warehouseArchive: defineRoute({
    id: 'logistics.warehouse.archive',
    method: 'POST',
    path: '/api/v1/logistics/areas/districts/:districtCode/warehouse/archive',
    summary: "Archives a district's warehouse; not while the district's switch is on or closing.",
    apps: ['super-admin'],
    permission: warehouseManage,
    rateLimit: 'write',
    params: districtParams,
    body: archiveBody,
    response: noBody,
    status: 204,
    errors: { LOGISTICS_AREA_SWITCH_ON: logisticsErrors.LOGISTICS_AREA_SWITCH_ON },
  }),
  subDistrictGet: defineRoute({
    id: 'logistics.sub_district.get',
    method: 'GET',
    path: '/api/v1/logistics/areas/sub-districts/:subDistrictCode',
    summary: 'A sub-district with its switch and its hub, the hub with its roster and shortfall.',
    apps: ['admin', 'super-admin', 'master'],
    permission: areaRead,
    rateLimit: 'read',
    params: subDistrictParams,
    response: strictObject(
      {
        subDistrict: subDistrictAreaSchema,
        district: placeRefSchema,
        state: placeRefSchema,
        hub: hubSchema.nullable(),
      },
      'A sub-district is { subDistrict, district, state, hub }.',
    ),
  }),
  subDistrictSwitch: defineRoute({
    id: 'logistics.sub_district.switch',
    method: 'PUT',
    path: '/api/v1/logistics/areas/sub-districts/:subDistrictCode/switch',
    summary:
      "Turns a sub-district's switch, its hub's too, on (its hub and staff) or off, which closes it first (D-541 rule 5), with the reason and a fresh code.",
    apps: ['admin', 'super-admin', 'master'],
    permission: subDistrictSwitch,
    rateLimit: 'write',
    params: subDistrictParams,
    body: switchBody,
    response: subDistrictAreaSchema,
    errors: notReady,
  }),
  hubSave: defineRoute({
    id: 'logistics.hub.save',
    method: 'PUT',
    path: '/api/v1/logistics/areas/sub-districts/:subDistrictCode/hub',
    summary: "Makes or changes a sub-district's hub and its roster (D-529 rules 2 and 3).",
    apps: ['admin'],
    permission: hubManage,
    rateLimit: 'write',
    params: subDistrictParams,
    body: hubBody,
    response: hubSchema,
    errors: siteErrors,
  }),
  hubArchive: defineRoute({
    id: 'logistics.hub.archive',
    method: 'POST',
    path: '/api/v1/logistics/areas/sub-districts/:subDistrictCode/hub/archive',
    summary: "Archives a sub-district's hub; not while the sub-district's switch is on or closing.",
    apps: ['admin'],
    permission: hubManage,
    rateLimit: 'write',
    params: subDistrictParams,
    body: archiveBody,
    response: noBody,
    status: 204,
    errors: { LOGISTICS_AREA_SWITCH_ON: logisticsErrors.LOGISTICS_AREA_SWITCH_ON },
  }),
  staffPlan: defineRoute({
    id: 'logistics.staff_plan.get',
    method: 'GET',
    path: '/api/v1/logistics/staff-plan',
    summary: 'The one staff list, and what each live hub and warehouse has of each role (D-022).',
    apps: ['master'],
    permission: areaRead,
    rateLimit: 'read',
    response: staffPlanPageSchema,
  }),
  staffPlanChange: defineRoute({
    id: 'logistics.staff_plan.change',
    method: 'PUT',
    path: '/api/v1/logistics/staff-plan',
    summary: 'Changes the one staff list, with the reason and a fresh code (D-022, D-529 rule 4).',
    apps: ['master'],
    permission: staffPlanChange,
    rateLimit: 'write',
    // Every app in use gives it (D-544 rule 11), so a save that says nothing of it is refused.
    body: { plan: staffPlanSchema, reason: reasonField, seen: isoTime('seen').nullable() },
    response: staffPlanPageSchema,
  }),
  deliveryIndia: defineRoute({
    id: 'logistics.india_delivery.get',
    method: 'GET',
    path: '/api/v1/logistics/areas/india/delivery',
    summary:
      "India's delivery settings, in force wherever no area has its own, and the areas that have (D-538).",
    apps: ['master'],
    permission: areaRead,
    rateLimit: 'read',
    response: deliverySettingsSchema,
  }),
  deliveryIndiaChange: defineRoute({
    id: 'logistics.india_delivery.change',
    method: 'PUT',
    path: '/api/v1/logistics/areas/india/delivery',
    summary: "Changes one of India's delivery settings, with the reason and a fresh code.",
    apps: ['master'],
    permission: deliverySettingsChange,
    rateLimit: 'write',
    body: { ...areaDeliveryBody, change: indiaDeliveryChangeSchema },
    response: deliverySettingsSchema,
    errors: indiaDeliveryErrors,
  }),
  deliveryState: defineRoute({
    id: 'logistics.state_delivery.get',
    method: 'GET',
    path: '/api/v1/logistics/areas/states/:stateCode/delivery',
    summary: "A state's delivery settings, each with the area it comes from.",
    apps: ['master'],
    permission: areaRead,
    rateLimit: 'read',
    params: stateParams,
    response: deliverySettingsSchema,
  }),
  deliveryStateChange: defineRoute({
    id: 'logistics.state_delivery.change',
    method: 'PUT',
    path: '/api/v1/logistics/areas/states/:stateCode/delivery',
    summary:
      'Sets one delivery setting of a state, or takes its own value away, with the reason and a fresh code.',
    apps: ['master'],
    permission: deliverySettingsChange,
    rateLimit: 'write',
    params: stateParams,
    body: areaDeliveryBody,
    response: deliverySettingsSchema,
    errors: areaDeliveryErrors,
  }),
  deliveryDistrict: defineRoute({
    id: 'logistics.district_delivery.get',
    method: 'GET',
    path: '/api/v1/logistics/areas/districts/:districtCode/delivery',
    summary: "A district's delivery settings, each with the area it comes from.",
    apps: ['super-admin', 'master'],
    permission: areaRead,
    rateLimit: 'read',
    params: districtParams,
    response: deliverySettingsSchema,
  }),
  deliveryDistrictChange: defineRoute({
    id: 'logistics.district_delivery.change',
    method: 'PUT',
    path: '/api/v1/logistics/areas/districts/:districtCode/delivery',
    summary:
      'Sets one delivery setting of a district, or takes its own value away, with the reason and a fresh code.',
    apps: ['master'],
    permission: deliverySettingsChange,
    rateLimit: 'write',
    params: districtParams,
    body: areaDeliveryBody,
    response: deliverySettingsSchema,
    errors: areaDeliveryErrors,
  }),
  deliverySubDistrict: defineRoute({
    id: 'logistics.sub_district_delivery.get',
    method: 'GET',
    path: '/api/v1/logistics/areas/sub-districts/:subDistrictCode/delivery',
    summary: "A sub-district's delivery settings, each with the area it comes from.",
    apps: ['admin', 'super-admin', 'master'],
    permission: areaRead,
    rateLimit: 'read',
    params: subDistrictParams,
    response: deliverySettingsSchema,
  }),
  deliverySubDistrictChange: defineRoute({
    id: 'logistics.sub_district_delivery.change',
    method: 'PUT',
    path: '/api/v1/logistics/areas/sub-districts/:subDistrictCode/delivery',
    summary:
      'Sets one delivery setting of a sub-district, or takes its own value away, with the reason and a fresh code.',
    apps: ['master'],
    permission: deliverySettingsChange,
    rateLimit: 'write',
    params: subDistrictParams,
    body: areaDeliveryBody,
    response: deliverySettingsSchema,
    errors: areaDeliveryErrors,
  }),
  mine: defineRoute({
    id: 'logistics.area.mine',
    method: 'GET',
    path: '/api/v1/logistics/areas/mine',
    summary:
      "The asker's sub-districts: the ones its narrower scopes reach, or `wide` to choose from the states (D-534).",
    apps: ['admin', 'super-admin', 'master'],
    permission: areaRead,
    rateLimit: 'read',
    response: myAreasSchema,
  }),
  subDistrictPincodes: defineRoute({
    id: 'logistics.pincode.list',
    method: 'GET',
    path: '/api/v1/logistics/areas/sub-districts/:subDistrictCode/pincodes',
    summary:
      'A sub-district\'s pincodes in its state: those of its data and those it serves, each with its primary and "Needs a look".',
    apps: ['admin', 'super-admin', 'master'],
    permission: areaRead,
    rateLimit: 'read',
    params: subDistrictParams,
    response: strictObject(
      { items: array(statePincodeSchema, 'items is a list.') },
      'The pincodes are { items }.',
    ),
  }),
  unmappedPincodes: defineRoute({
    id: 'logistics.pincode.unmapped',
    method: 'GET',
    path: '/api/v1/logistics/areas/sub-districts/:subDistrictCode/unmapped-pincodes',
    summary: "The pincodes with no sub-district in the sub-district's state (D-531 rule 4).",
    apps: ['admin', 'super-admin', 'master'],
    permission: areaRead,
    rateLimit: 'read',
    params: subDistrictParams,
    response: strictObject(
      { items: array(unmappedPincodeSchema, 'items is a list.') },
      'The unmapped pincodes are { items }.',
    ),
  }),
  pincodeLook: defineRoute({
    id: 'logistics.pincode.look',
    method: 'POST',
    path: '/api/v1/logistics/pincodes/:pincode/look',
    summary: `Marks a pincode's primary in a state right: "Needs a look" goes off, kept in the audit trail.`,
    apps: ['admin', 'super-admin', 'master'],
    permission: pincodeLook,
    rateLimit: 'write',
    params: pincodeParams,
    body: { stateCode: lgdCode('stateCode') },
    response: noBody,
    status: 204,
    errors: {
      LOGISTICS_PINCODE_STATE: logisticsErrors.LOGISTICS_PINCODE_STATE,
      LOGISTICS_PLACE_RETIRED: logisticsErrors.LOGISTICS_PLACE_RETIRED,
    },
  }),
  pincodeLookAgain: defineRoute({
    id: 'logistics.pincode.look_again',
    method: 'POST',
    path: '/api/v1/logistics/pincodes/:pincode/look-again',
    summary: `Takes "Looks right" back on a pincode in a state (D-536): "Needs a look" is on again, kept in the audit trail.`,
    apps: ['admin', 'super-admin', 'master'],
    permission: pincodeLook,
    rateLimit: 'write',
    params: pincodeParams,
    body: { stateCode: lgdCode('stateCode') },
    response: noBody,
    status: 204,
    errors: {
      LOGISTICS_PINCODE_STATE: logisticsErrors.LOGISTICS_PINCODE_STATE,
      LOGISTICS_PINCODE_ONE_PLACE: logisticsErrors.LOGISTICS_PINCODE_ONE_PLACE,
      LOGISTICS_PLACE_RETIRED: logisticsErrors.LOGISTICS_PLACE_RETIRED,
    },
  }),
  pincodePrimary: defineRoute({
    id: 'logistics.pincode.primary',
    method: 'PUT',
    path: '/api/v1/logistics/pincodes/:pincode/primary',
    summary:
      "Sets a pincode's primary in a state to one of its data's sub-districts there, or maps an unmapped one, with the reason and a fresh code.",
    apps: ['admin', 'super-admin', 'master'],
    permission: pincodePrimary,
    rateLimit: 'write',
    params: pincodeParams,
    body: primaryBody,
    response: noBody,
    status: 204,
    errors: primaryErrors,
  }),
  pincodeOverride: defineRoute({
    id: 'logistics.pincode.override',
    method: 'PUT',
    path: '/api/v1/logistics/pincodes/:pincode/primary-outside',
    summary:
      "Sets a pincode's primary in a state to any of that state's sub-districts, outside its data too (D-534 rule 4), with the reason and a fresh code.",
    apps: ['admin', 'super-admin', 'master'],
    permission: pincodeOverride,
    rateLimit: 'write',
    params: pincodeParams,
    body: primaryBody,
    response: noBody,
    status: 204,
    errors: primaryErrors,
  }),
  pincodePlaces: defineRoute({
    id: 'logistics.pincode.places',
    method: 'GET',
    path: '/api/v1/logistics/pincodes/:pincode/places',
    summary:
      "Where the location master has a pincode: its states and its data's sub-districts, for the address of a hub or a warehouse (D-537 rule 5).",
    apps: ['admin', 'super-admin'],
    permission: areaRead,
    rateLimit: 'read',
    params: pincodeParams,
    response: pincodePlacesSchema,
  }),
  waitlistMine: defineRoute({
    id: 'logistics.waitlist.mine',
    method: 'GET',
    path: '/api/v1/logistics/waitlist',
    summary: "The asker's own waitlist: the pincodes they want delivery to (D-541 rule 1).",
    apps: ['customer'],
    permission: waitlistManage,
    rateLimit: 'read',
    response: myWaitlistSchema,
  }),
  waitlistJoin: defineRoute({
    id: 'logistics.waitlist.join',
    method: 'PUT',
    path: '/api/v1/logistics/waitlist/:pincode',
    summary: `Waits for a pincode that is not served, in one of its states: one entry a pincode, ${String(WAITLIST_PINCODES_MAX)} an account. The same pincode again changes only its state.`,
    apps: ['customer'],
    permission: waitlistManage,
    rateLimit: 'write',
    params: pincodeParams,
    body: { stateCode: lgdCode('stateCode') },
    response: myWaitlistSchema,
    errors: {
      LOGISTICS_WAITLIST_SERVED: logisticsErrors.LOGISTICS_WAITLIST_SERVED,
      LOGISTICS_WAITLIST_FULL: logisticsErrors.LOGISTICS_WAITLIST_FULL,
      LOGISTICS_PINCODE_STATE: logisticsErrors.LOGISTICS_PINCODE_STATE,
      LOGISTICS_PLACE_RETIRED: logisticsErrors.LOGISTICS_PLACE_RETIRED,
    },
  }),
  waitlistLeave: defineRoute({
    id: 'logistics.waitlist.leave',
    method: 'DELETE',
    path: '/api/v1/logistics/waitlist/:pincode',
    summary: 'Stops waiting for a pincode; one not waited for changes nothing.',
    apps: ['customer'],
    permission: waitlistManage,
    rateLimit: 'write',
    params: pincodeParams,
    response: noBody,
    status: 204,
  }),
  waitlist: defineRoute({
    id: 'logistics.waitlist.summary',
    method: 'GET',
    path: '/api/v1/logistics/areas/waitlist',
    summary:
      'How many wait, district by district, with what each lacks to open, the most waited first; counts only (D-541 rule 4).',
    apps: ['master'],
    permission: waitlistRead,
    rateLimit: 'read',
    response: waitlistSummarySchema,
  }),
  waitlistDistrict: defineRoute({
    id: 'logistics.waitlist.district',
    method: 'GET',
    path: '/api/v1/logistics/areas/districts/:districtCode/waitlist',
    summary: "A district's waitlist: its sub-districts and their pincodes, with how many wait.",
    apps: ['master'],
    permission: waitlistRead,
    rateLimit: 'read',
    params: districtParams,
    response: waitlistDistrictSchema,
  }),
  legal: defineRoute({
    id: 'logistics.legal.get',
    method: 'GET',
    path: '/api/v1/logistics/areas/states/:stateCode/legal',
    summary:
      "A state's legal checklist: its own items and those of its districts with a warehouse (D-541 rule 8).",
    apps: ['super-admin'],
    permission: legalManage,
    rateLimit: 'read',
    params: stateParams,
    response: legalChecklistSchema,
  }),
  legalAdd: defineRoute({
    id: 'logistics.legal.add',
    method: 'POST',
    path: '/api/v1/logistics/areas/states/:stateCode/legal',
    summary: "Adds an item to a state's checklist, for the state or a district with a warehouse.",
    apps: ['super-admin'],
    permission: legalManage,
    rateLimit: 'write',
    params: stateParams,
    body: { districtCode: lgdCode('districtCode').nullable(), name: legalName },
    response: legalChecklistSchema,
    status: 201,
    errors: { LOGISTICS_LEGAL_ITEMS_FULL: logisticsErrors.LOGISTICS_LEGAL_ITEMS_FULL },
  }),
  legalChange: defineRoute({
    id: 'logistics.legal.change',
    method: 'PUT',
    path: '/api/v1/logistics/areas/states/:stateCode/legal/:itemId',
    summary: "Fills in an item of a state's checklist, kept in the audit trail.",
    apps: ['super-admin'],
    permission: legalManage,
    rateLimit: 'write',
    params: { ...stateParams, itemId: legalItemId },
    body: { ...legalFieldsSchema.shape, validUntil: legalDay, seen },
    response: legalChecklistSchema,
  }),
  legalRemove: defineRoute({
    id: 'logistics.legal.remove',
    method: 'DELETE',
    path: '/api/v1/logistics/areas/states/:stateCode/legal/:itemId',
    summary: "Takes an item that was added off a state's checklist; the fixed ones stay.",
    apps: ['super-admin'],
    permission: legalManage,
    rateLimit: 'write',
    params: { ...stateParams, itemId: legalItemId },
    response: legalChecklistSchema,
  }),
  pincodeCheck: defineRoute({
    id: 'logistics.pincode.check',
    method: 'GET',
    path: '/api/v1/logistics/pincodes/:pincode',
    summary:
      'Whether a pincode is served, for each of its states, its place in words, and where served when an order arrives and what delivery costs; never its hub (D-531 rule 6, D-538 rule 6).',
    apps: ['customer'],
    permission: 'public',
    rateLimit: 'search-public',
    params: pincodeParams,
    response: pincodeCheckSchema,
  }),
});

/** The routes of logistics as one list, for the route manifest and the OpenAPI document. */
export const LOGISTICS_ROUTES = Object.freeze(Object.values(logisticsRoutes));
