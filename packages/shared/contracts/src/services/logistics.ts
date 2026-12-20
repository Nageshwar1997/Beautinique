// The logistics service's side of the contracts (docs/tasks/10-logistics/TASK.md): the location
// master and its import (D-528). The laptop's `npm run location:prepare` makes one file from LGD's
// downloads; Master reads it, sends it in parts of less than 100 KB, asks for the dry run, and then
// for the apply with a fresh code, which runs as a job. The file's rows, its parts and its digest
// are made and checked here, so the laptop, the app and the service read one shape.
import {
  array,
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
import { defineErrors } from '../error-codes.ts';
import { definePermission } from '../permission.ts';
import { defineRoute } from '../route.ts';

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
/** The imports Master lists under the card (D-528 rule 5). */
export const LOCATION_IMPORTS_LISTED = 10;

/** The most rows of each kind in one file: India has far fewer, so a bigger file is a wrong one. */
export const LOCATION_ROWS_MAX = Object.freeze({
  states: 100,
  districts: 2_000,
  subDistricts: 20_000,
  pincodes: 50_000,
});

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
    /** Pincodes whose primary in the file is not the one an Admin chose, which stays (D-528 rule 3). */
    primaryDiffers: count('primaryDiffers'),
    /** Pincodes with no sub-district: unmapped (D-016 rule 8). */
    unmapped: count('unmapped'),
    /** Pincodes in more than one sub-district: "Needs a look" for their Admin (D-528 rule 4). */
    review: count('review'),
    /** Pincodes in two states, where the customer picks the state (D-016 rule 4). */
    twoStates: count('twoStates'),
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

/** Logistics' own answers of the import (D-528). */
export const logisticsErrors = defineErrors('logistics', {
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

export const logisticsPermissions = Object.freeze({ locationRead, locationImport, locationApply });

/** The actions of logistics that audit keeps (D-486 rule 4, D-528 rule 3): the import's counts. */
export const logisticsAuditActions = defineAuditActions('logistics', {
  'location.imported': {
    description:
      'The location master was imported from an LGD file after its dry run: the counts before and after.',
    shown: ['digest', 'downloadedOn', 'states', 'districts', 'subDistricts', 'pincodes'],
  },
});

const noBody = nothing('The answer has no body.');
const importParams = { importId };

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
});

/** The routes of logistics as one list, for the route manifest and the OpenAPI document. */
export const LOGISTICS_ROUTES = Object.freeze(Object.values(logisticsRoutes));
