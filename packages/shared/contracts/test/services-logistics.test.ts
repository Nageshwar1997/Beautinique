import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  LOCATION_ERRORS_SHOWN,
  LOCATION_PLACES_SHOWN,
  LOCATION_PART_MAX_BYTES,
  LOCATION_PARTS_MAX,
  LOCATION_PINCODE_SUB_DISTRICTS_MAX,
  LOCATION_ROW_KINDS,
  LOCATION_ROWS_MAX,
  locationDigest,
  locationDryRunSchema,
  locationFileSchema,
  locationImportSchema,
  locationPartSchema,
  locationPincodeRowSchema,
  locationSummarySchema,
  LOGISTICS_ROUTES,
  logisticsAuditActions,
  logisticsErrors,
  logisticsPermissions,
  logisticsRoutes,
  MY_SUB_DISTRICTS_MAX,
  myAreasSchema,
  PINCODE,
  PINCODE_PRIMARY_BY,
  pincodeCheckSchema,
  statePincodeSchema,
  unmappedPincodeSchema,
  splitLocationFile,
  AREA_GAPS,
  AREA_REASON_MAX,
  AREA_REASON_MIN,
  AUDIT_REASON_MAX,
  AUDIT_REASON_MIN,
  areaChangedEvent,
  DEFAULT_STAFF_PLAN,
  districtAreaSchema,
  hubSchema,
  STAFF_ROLE_LABELS,
  staffPlanSchema,
  staffShortChangedEvent,
  subDistrictAreaSchema,
  warehouseSchema,
  staffPlanPageSchema,
  pincodePlacesSchema,
  sitePincodeStand,
  staffShortOf,
  stateAreaSchema,
  type LocationDryRun,
  type LocationFile,
  type LocationImport,
} from '../src/index.ts';

const file: LocationFile = {
  format: 1,
  source: 'lgd',
  downloadedOn: '2026-11-22',
  states: [{ code: 27, name: 'Maharashtra' }],
  districts: [{ code: 490, name: 'Pune', stateCode: 27 }],
  subDistricts: [
    { code: 4210, name: 'Haveli', districtCode: 490 },
    { code: 4211, name: 'Pune City', districtCode: 490 },
  ],
  pincodes: [
    {
      pincode: '411001',
      states: [27],
      subDistricts: [
        { code: 4210, villages: 3 },
        { code: 4211, villages: 1 },
      ],
      primary: 4210,
    },
    { pincode: '411002', states: [27], subDistricts: [], primary: null },
  ],
};

/** A file of `n` pincodes, each in one sub-district: enough rows for several parts. */
function bigFile(n: number): LocationFile {
  return {
    ...file,
    pincodes: Array.from({ length: n }, (_, i) => ({
      pincode: String(110_000 + i),
      states: [27],
      subDistricts: [{ code: 4210, villages: i % 7 }],
      primary: 4210,
    })),
  };
}

const bytesOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/** What a schema says is wrong with a value: its messages, none when it takes it. */
function messages(schema: ZodType, value: unknown): string[] {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

const pincode = file.pincodes[0];
const withPincode = (changes: Record<string, unknown>) => ({ ...pincode, ...changes });
const withState = (state: unknown) => ({ ...file, states: [state] });
const withSubDistrict = (row: unknown) => ({ ...file, subDistricts: [row] });

/** A state whose JSON row is `bytes` long: `{"code":27,"name":""}` is 21 bytes. */
const stateOf = (bytes: number) => ({ code: 27, name: 'x'.repeat(bytes - 21) });
const statesFrame = bytesOf({ kind: 'states', rows: [] });

describe('the location file (D-528 rule 1)', () => {
  it('takes a file of the laptop command, with an unmapped pincode', () => {
    expect(locationFileSchema.parse(file)).toEqual(file);
  });

  it('refuses another format, a wrong pincode, an empty kind and an unknown field', () => {
    expect(locationFileSchema.safeParse({ ...file, format: 2 }).success).toBe(false);
    const badPin = { ...file, pincodes: [{ ...file.pincodes[0], pincode: '011001' }] };
    expect(locationFileSchema.safeParse(badPin).success).toBe(false);
    expect(locationFileSchema.safeParse({ ...file, states: [] }).success).toBe(false);
    expect(locationFileSchema.safeParse({ ...file, villages: [] }).success).toBe(false);
    const badCode = { ...file, districts: [{ code: 0, name: 'Pune', stateCode: 27 }] };
    expect(locationFileSchema.safeParse(badCode).success).toBe(false);
  });

  it('trims a name and refuses an empty one', () => {
    const spaced = { ...file, states: [{ code: 27, name: '  Maharashtra ' }] };
    expect(locationFileSchema.parse(spaced).states[0]?.name).toBe('Maharashtra');
    const empty = { ...file, states: [{ code: 27, name: '   ' }] };
    expect(locationFileSchema.safeParse(empty).success).toBe(false);
  });
});

describe('what the file says is wrong, field by field (D-528 rule 1)', () => {
  it('a pincode is six digits, the first not 0, and nothing around them', () => {
    expect(PINCODE.test('411001')).toBe(true);
    for (const wrong of ['011001', 'x411001', '4110011', '41100']) {
      expect(PINCODE.test(wrong), wrong).toBe(false);
    }
    expect(messages(locationPincodeRowSchema, withPincode({ pincode: '011001' }))).toEqual([
      'pincode is six digits, the first not 0.',
    ]);
    expect(messages(locationPincodeRowSchema, withPincode({ pincode: 411001 }))).toEqual([
      'pincode is text.',
    ]);
  });

  it('an LGD code is a whole number from 1 to 6 digits', () => {
    expect(messages(locationFileSchema, withState({ code: 'x', name: 'Goa' }))).toEqual([
      'code is an LGD code, a whole number.',
    ]);
    expect(messages(locationFileSchema, withState({ code: 0, name: 'Goa' }))).toEqual([
      'code is an LGD code of 1 or more.',
    ]);
    expect(messages(locationFileSchema, withState({ code: 1_000_000, name: 'Goa' }))).toEqual([
      'code is an LGD code of at most 6 digits.',
    ]);
    expect(messages(locationFileSchema, withState({ code: 999_999, name: 'Goa' }))).toEqual([]);
  });

  it('a name is text, not empty, of at most 120 characters', () => {
    expect(messages(locationFileSchema, withState({ code: 27, name: 5 }))).toEqual([
      'name is text.',
    ]);
    expect(messages(locationFileSchema, withState({ code: 27, name: ' ' }))).toEqual([
      'name is not empty.',
    ]);
    expect(messages(locationFileSchema, withState({ code: 27, name: 'x'.repeat(121) }))).toEqual([
      'name is at most 120 characters.',
    ]);
    expect(messages(locationFileSchema, withState({ code: 27, name: 'x'.repeat(120) }))).toEqual(
      [],
    );
  });

  it('each row says its own shape', () => {
    expect(messages(locationFileSchema, withState('Goa'))).toEqual(['A state is { code, name }.']);
    expect(messages(locationFileSchema, { ...file, districts: ['Pune'] })).toEqual([
      'A district is { code, name, stateCode }.',
    ]);
    expect(messages(locationFileSchema, withSubDistrict('Haveli'))).toEqual([
      'A sub-district is { code, name, districtCode }.',
    ]);
    expect(messages(locationFileSchema, withSubDistrict({ code: 4210, name: 'Haveli' }))).toEqual([
      'districtCode is an LGD code, a whole number.',
    ]);
    expect(messages(locationPincodeRowSchema, '411001')).toEqual([
      'A pincode is { pincode, states, subDistricts, primary }.',
    ]);
  });

  it('a district and a sub-district name their own wrong field', () => {
    const district = (row: unknown) => messages(locationFileSchema, { ...file, districts: [row] });
    expect(district({ code: 0, name: 'Pune', stateCode: 27 })).toEqual([
      'code is an LGD code of 1 or more.',
    ]);
    expect(district({ code: 490, name: ' ', stateCode: 27 })).toEqual(['name is not empty.']);
    expect(district({ code: 490, name: 'Pune', stateCode: 0 })).toEqual([
      'stateCode is an LGD code of 1 or more.',
    ]);
    expect(
      messages(locationFileSchema, withSubDistrict({ code: 0, name: 'Haveli', districtCode: 490 })),
    ).toEqual(['code is an LGD code of 1 or more.']);
    expect(
      messages(locationFileSchema, withSubDistrict({ code: 4210, name: ' ', districtCode: 490 })),
    ).toEqual(['name is not empty.']);
  });

  it("a pincode's states, sub-districts and primary", () => {
    const row = locationPincodeRowSchema;
    // A pincode across a state's border has two.
    expect(messages(row, withPincode({ states: [18, 17] }))).toEqual([]);
    expect(messages(row, withPincode({ states: 27 }))).toEqual(['states is a list of LGD codes.']);
    expect(messages(row, withPincode({ states: [] }))).toEqual(['states has at least one state.']);
    expect(messages(row, withPincode({ states: [1, 2, 3, 4, 5, 6] }))).toEqual([
      'states has at most 5 states.',
    ]);
    expect(messages(row, withPincode({ states: [0] }))).toEqual([
      'states[] is an LGD code of 1 or more.',
    ]);
    expect(messages(row, withPincode({ subDistricts: 4210 }))).toEqual(['subDistricts is a list.']);
    expect(messages(row, withPincode({ subDistricts: [4210] }))).toEqual([
      'A sub-district of a pincode is { code, villages }.',
    ]);
    expect(messages(row, withPincode({ subDistricts: [{ code: 0, villages: 1 }] }))).toEqual([
      'subDistricts[].code is an LGD code of 1 or more.',
    ]);
    const most = Array.from({ length: LOCATION_PINCODE_SUB_DISTRICTS_MAX }, (_, i) => ({
      code: i + 1,
      villages: 1,
    }));
    expect(messages(row, withPincode({ subDistricts: most }))).toEqual([]);
    expect(
      messages(row, withPincode({ subDistricts: [...most, { code: 999, villages: 1 }] })),
    ).toEqual([
      `subDistricts has at most ${String(LOCATION_PINCODE_SUB_DISTRICTS_MAX)} sub-districts.`,
    ]);
    expect(messages(row, withPincode({ primary: 0 }))).toEqual([
      'primary is an LGD code of 1 or more.',
    ]);
  });

  it("a sub-district's villages are a count from 0", () => {
    const villages = (count: unknown) =>
      messages(
        locationPincodeRowSchema,
        withPincode({ subDistricts: [{ code: 4210, villages: count }] }),
      );
    expect(villages(0)).toEqual([]);
    expect(villages(1.5)).toEqual(['subDistricts[].villages is a whole number.']);
    expect(villages(-1)).toEqual(['subDistricts[].villages is 0 or more.']);
    expect(villages(1_000_001)).toEqual(['subDistricts[].villages is too large.']);
  });

  it('the file: its format, source, day, and each kind a list of 1 or more and not too many', () => {
    expect(messages(locationFileSchema, 'file')).toEqual([
      'The file is { format, source, downloadedOn, states, districts, subDistricts, pincodes }.',
    ]);
    expect(messages(locationFileSchema, { ...file, format: 2 })).toEqual(['format is 1.']);
    expect(messages(locationFileSchema, { ...file, source: 'census' })).toEqual(['source is lgd.']);
    expect(messages(locationFileSchema, { ...file, downloadedOn: '22-11-2026' })).toEqual([
      'downloadedOn is a date, like 2026-11-22.',
    ]);
    const least = {
      states: 'states has at least one state.',
      districts: 'districts has at least one district.',
      subDistricts: 'subDistricts has at least one sub-district.',
      pincodes: 'pincodes has at least one pincode.',
    };
    for (const kind of LOCATION_ROW_KINDS) {
      expect(messages(locationFileSchema, { ...file, [kind]: 'x' }), kind).toEqual([
        `${kind} is a list.`,
      ]);
      expect(messages(locationFileSchema, { ...file, [kind]: [] }), kind).toEqual([least[kind]]);
      const many = Array.from({ length: LOCATION_ROWS_MAX[kind] + 1 }, () => file[kind][0]);
      expect(messages(locationFileSchema, { ...file, [kind]: many }), kind).toEqual([
        `${kind} has too many rows.`,
      ]);
    }
  });
});

describe('the parts of a file (D-528 rule 2)', () => {
  it('fills a part to the last byte, and not one more', () => {
    // Two rows that, with their part's frame and the comma between them, are the limit exactly.
    const first = stateOf(100);
    const exact = stateOf(LOCATION_PART_MAX_BYTES - statesFrame - 1 - 100);
    const full = splitLocationFile({ ...file, states: [first, exact] });
    expect(full.filter((part) => part.kind === 'states')).toEqual([
      { kind: 'states', rows: [first, exact] },
    ]);
    expect(bytesOf(full[0])).toBe(LOCATION_PART_MAX_BYTES);
    // One byte more goes to a part of its own.
    const over = stateOf(LOCATION_PART_MAX_BYTES - statesFrame - 100);
    const split = splitLocationFile({ ...file, states: [first, over] });
    expect(split.filter((part) => part.kind === 'states')).toEqual([
      { kind: 'states', rows: [first] },
      { kind: 'states', rows: [over] },
    ]);
  });

  it('takes one row as large as a part, and names the kind of one that is larger', () => {
    const largest = stateOf(LOCATION_PART_MAX_BYTES - statesFrame);
    const [part] = splitLocationFile({ ...file, states: [largest] });
    expect(part).toEqual({ kind: 'states', rows: [largest] });
    expect(bytesOf(part)).toBe(LOCATION_PART_MAX_BYTES);
    const larger = stateOf(LOCATION_PART_MAX_BYTES - statesFrame + 1);
    expect(() => splitLocationFile({ ...file, states: [larger] })).toThrow(
      'A row of states is larger than one part may be.',
    );
  });

  it('makes no part for a kind without rows', () => {
    const parts = splitLocationFile({ ...file, pincodes: [] });
    expect(parts.map((part) => part.kind)).toEqual(['states', 'districts', 'subDistricts']);
  });

  it('keeps each kind apart, in order, with every row once', () => {
    const parts = splitLocationFile(file);
    expect(parts.map((part) => part.kind)).toEqual([...LOCATION_ROW_KINDS]);
    expect(parts[3]?.rows).toEqual(file.pincodes);
    for (const part of parts) expect(locationPartSchema.parse(part)).toEqual(part);
  });

  it('packs a big kind into parts each under the limit, and loses no row', () => {
    const big = bigFile(5_000);
    const parts = splitLocationFile(big);
    const pincodeParts = parts.filter((part) => part.kind === 'pincodes');
    expect(pincodeParts.length).toBeGreaterThan(1);
    for (const part of parts) expect(bytesOf(part)).toBeLessThanOrEqual(LOCATION_PART_MAX_BYTES);
    // A part is full: the next row would not have fit.
    const first = pincodeParts[0];
    const next = pincodeParts[1]?.rows[0];
    expect(bytesOf({ ...first, rows: [...(first?.rows ?? []), next] })).toBeGreaterThan(
      LOCATION_PART_MAX_BYTES,
    );
    expect(pincodeParts.flatMap((part) => part.rows)).toEqual(big.pincodes);
  });

  it('refuses a row larger than a part', () => {
    const huge = { ...file, states: [{ code: 27, name: 'x'.repeat(LOCATION_PART_MAX_BYTES) }] };
    expect(() => splitLocationFile(huge)).toThrow(RangeError);
  });

  it('a part takes one row or many of its kind', () => {
    for (const kind of LOCATION_ROW_KINDS) {
      const row = file[kind][0];
      expect(messages(locationPartSchema, { kind, rows: [row] }), kind).toEqual([]);
      expect(messages(locationPartSchema, { kind, rows: [row, row] }), kind).toEqual([]);
    }
  });

  it('a part says what is wrong with its rows, of each kind', () => {
    for (const kind of LOCATION_ROW_KINDS) {
      expect(messages(locationPartSchema, { kind, rows: 'x' }), kind).toEqual(['rows is a list.']);
      expect(messages(locationPartSchema, { kind, rows: [] }), kind).toEqual([
        'rows has at least one row.',
      ]);
      const many = Array.from({ length: LOCATION_ROWS_MAX[kind] + 1 }, () => file[kind][0]);
      expect(messages(locationPartSchema, { kind, rows: many }), kind).toEqual([
        'rows has too many rows.',
      ]);
    }
  });

  it('a part of a kind it does not know names its shape', () => {
    const shape =
      'A part is { kind, rows }, kind one of states, districts, subDistricts and pincodes.';
    expect(messages(locationPartSchema, { kind: 'villages', rows: [] })).toEqual([shape]);
    expect(messages(locationPartSchema, 'part')).toEqual([shape]);
  });
});

describe('the digest of the parts (D-528 rules 2 and 3)', () => {
  it('is the same for the same parts, whatever the order of their fields', async () => {
    const parts = splitLocationFile(file);
    const reordered = parts.map((part) => ({ rows: part.rows, kind: part.kind }));
    const digest = await locationDigest(parts);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(await locationDigest(reordered)).toBe(digest);
  });

  it('changes with one row, and with the parts in another order', async () => {
    const parts = splitLocationFile(file);
    const digest = await locationDigest(parts);
    const changed = splitLocationFile({ ...file, states: [{ code: 27, name: 'Goa' }] });
    expect(await locationDigest(changed)).not.toBe(digest);
    expect(await locationDigest([...parts].reverse())).not.toBe(digest);
  });

  it("is SHA-256, in hex, of each part's JSON, one line each", async () => {
    const parts = splitLocationFile(file);
    const lines = parts.map((part) => JSON.stringify(locationPartSchema.parse(part))).join('\n');
    expect(await locationDigest(parts)).toBe(createHash('sha256').update(lines).digest('hex'));
  });

  it('refuses a part that is not one', async () => {
    await expect(locationDigest([{ kind: 'villages', rows: [] }])).rejects.toThrow();
  });
});

const objectId = '6750a1b2c3d4e5f6a7b8c9d0';
const digest = 'a'.repeat(64);
const counts = { states: 1, districts: 1, subDistricts: 2, pincodes: 2 };
const changes = { added: 1, changed: 2, same: 3, missing: 0 };
const dryRun: LocationDryRun = {
  states: changes,
  districts: changes,
  subDistricts: changes,
  pincodes: changes,
  invalid: 1,
  errors: [
    { kind: 'pincodes', key: '411002', message: 'primary is not one of its sub-districts.' },
  ],
  primaryDiffers: 0,
  unmapped: 1,
  review: 1,
  twoStates: 0,
};
/** An import of two parts that is applying. */
const applying: LocationImport = {
  id: objectId,
  status: 'applying',
  downloadedOn: '2026-11-22',
  digest,
  parts: 2,
  received: 2,
  counts,
  createdAt: '2026-12-20T05:00:00.000Z',
  createdBy: '6750a1b2c3d4e5f6a7b8c9d1',
  checkedAt: '2026-12-20T05:01:00.000Z',
  dryRun: { ...dryRun, invalid: 0, errors: [] },
  progress: { done: 5, total: 10 },
  appliedAt: null,
  appliedBy: null,
};
const withImport = (patch: Record<string, unknown>) =>
  messages(locationImportSchema, { ...applying, ...patch });
const withDryRun = (patch: Record<string, unknown>) =>
  messages(locationDryRunSchema, { ...dryRun, ...patch });

describe('an import as Master reads it (D-528 rules 3 and 5)', () => {
  it('takes one that applies, one just started, and one applied', () => {
    expect(locationImportSchema.parse(applying)).toEqual(applying);
    const started = {
      ...applying,
      status: 'uploading',
      parts: 1,
      received: 0,
      checkedAt: null,
      dryRun: null,
      progress: null,
    };
    expect(locationImportSchema.parse(started)).toEqual(started);
    const applied = {
      ...applying,
      status: 'applied',
      progress: null,
      appliedAt: '2026-12-20T05:09:00.000Z',
      appliedBy: applying.createdBy,
    };
    expect(locationImportSchema.parse(applied)).toEqual(applied);
  });

  it('says what is wrong, field by field', () => {
    expect(messages(locationImportSchema, 'import')).toEqual([
      'An import is its status, its file, its parts, its dry run and its apply.',
    ]);
    expect(withImport({ id: 5 })).toEqual(['importId is text.']);
    expect(withImport({ status: 'done' })).toEqual(['status is a status of an import.']);
    expect(withImport({ downloadedOn: '22-11-2026' })).toEqual(['downloadedOn is a date.']);
    expect(withImport({ digest: 5 })).toEqual(['digest is text.']);
    expect(withImport({ parts: 1.5 })).toEqual(['parts is a whole number.']);
    expect(withImport({ parts: 0 })).toEqual(['parts is 1 or more.']);
    expect(withImport({ received: -1 })).toEqual(['received is 0 or more.']);
    expect(withImport({ createdBy: 5 })).toEqual(['createdBy is an account id.']);
    expect(withImport({ appliedBy: 5 })).toEqual(['appliedBy is an account id.']);
    for (const key of ['createdAt', 'checkedAt', 'appliedAt']) {
      expect(withImport({ [key]: '2026-12-20' }), key).toEqual([
        `${key} is an ISO date and time in UTC.`,
      ]);
    }
  });

  it('its counts, and its progress while it applies', () => {
    expect(withImport({ counts: 'x' })).toEqual([
      'counts is { states, districts, subDistricts, pincodes }.',
    ]);
    for (const key of Object.keys(counts)) {
      expect(withImport({ counts: { ...counts, [key]: -1 } }), key).toEqual([
        `${key} is 0 or more.`,
      ]);
    }
    expect(withImport({ progress: 'x' })).toEqual(['progress is { done, total }.']);
    expect(withImport({ progress: { done: -1, total: 10 } })).toEqual([
      'progress.done is 0 or more.',
    ]);
    expect(withImport({ progress: { done: 5, total: -1 } })).toEqual([
      'progress.total is 0 or more.',
    ]);
  });

  it('an id is 24 hex characters and a digest 64, and nothing around them', () => {
    expect(withImport({ id: objectId.toUpperCase() })).toEqual(['importId is 24 hex characters.']);
    for (const id of [`x${objectId}`, `${objectId}x`, objectId.slice(1)]) {
      expect(withImport({ id }), id).toEqual(['importId is 24 hex characters.']);
    }
    for (const wrong of [`x${digest}`, `${digest}x`, digest.slice(1), 'A'.repeat(64)]) {
      expect(withImport({ digest: wrong }), wrong).toEqual(['digest is 64 hex characters.']);
    }
  });
});

describe('a dry run (D-528 rule 3)', () => {
  it('takes the counts of each kind, its errors and the pincodes to look at', () => {
    expect(locationDryRunSchema.parse(dryRun)).toEqual(dryRun);
    expect(messages(locationDryRunSchema, 'dry run')).toEqual([
      'The dry run is the counts of each kind, the errors and the pincodes to look at.',
    ]);
    for (const key of ['invalid', 'primaryDiffers', 'unmapped', 'review', 'twoStates']) {
      expect(withDryRun({ [key]: -1 }), key).toEqual([`${key} is 0 or more.`]);
    }
  });

  it('a kind of rows is { added, changed, same, missing }', () => {
    expect(withDryRun({ states: 'x' })).toEqual([
      'A kind of rows is { added, changed, same, missing }.',
    ]);
    for (const key of Object.keys(changes)) {
      expect(withDryRun({ pincodes: { ...changes, [key]: -1 } }), key).toEqual([
        `${key} is 0 or more.`,
      ]);
    }
  });

  it('shows at most 50 errors, each { kind, key, message }', () => {
    const error = dryRun.errors[0];
    const errorsOf = (n: number) => Array.from({ length: n }, () => error);
    expect(withDryRun({ errors: errorsOf(LOCATION_ERRORS_SHOWN) })).toEqual([]);
    expect(withDryRun({ errors: errorsOf(LOCATION_ERRORS_SHOWN + 1) })).toEqual([
      `errors has at most ${String(LOCATION_ERRORS_SHOWN)} items.`,
    ]);
    expect(withDryRun({ errors: 'x' })).toEqual(['errors is a list.']);
    const wrong = (patch: Record<string, unknown>) =>
      withDryRun({ errors: [{ ...error, ...patch }] });
    expect(withDryRun({ errors: ['x'] })).toEqual(['An error is { kind, key, message }.']);
    expect(wrong({ kind: 'villages' })).toEqual(['kind is a kind of rows.']);
    expect(wrong({ key: 411002 })).toEqual(['key is text.']);
    expect(wrong({ key: 'k'.repeat(20) })).toEqual([]);
    expect(wrong({ key: 'k'.repeat(21) })).toEqual(['key is at most 20 characters.']);
    expect(wrong({ message: 5 })).toEqual(['message is text.']);
    expect(wrong({ message: 'm'.repeat(200) })).toEqual([]);
    expect(wrong({ message: 'm'.repeat(201) })).toEqual(['message is at most 200 characters.']);
  });

  it('names the places in use that the file has elsewhere or not at all, and none without the field', () => {
    const place = {
      level: 'subDistrict',
      code: 4185,
      name: 'Haveli',
      before: 'Pune, Maharashtra',
      now: 'Satara, Maharashtra',
    };
    const inUse = { missing: 1, moved: 1, places: [place, { ...place, now: null }] };
    expect(locationDryRunSchema.parse({ ...dryRun, inUse })).toEqual({ ...dryRun, inUse });
    // One of before this field, or of a file that touches no place in use, has none.
    expect(locationDryRunSchema.parse(dryRun)).not.toHaveProperty('inUse');

    const with_ = (patch: Record<string, unknown>) => withDryRun({ inUse: { ...inUse, ...patch } });
    expect(withDryRun({ inUse: 'x' })).toEqual(['inUse is { missing, moved, places }.']);
    expect(withDryRun({ inUse: null })).toEqual(['inUse is { missing, moved, places }.']);
    expect(with_({ missing: -1 })).toEqual(['inUse.missing is 0 or more.']);
    expect(with_({ moved: -1 })).toEqual(['inUse.moved is 0 or more.']);
    expect(with_({ places: 'x' })).toEqual(['inUse.places is a list.']);
    const placesOf = (n: number) => Array.from({ length: n }, () => place);
    expect(with_({ places: placesOf(LOCATION_PLACES_SHOWN) })).toEqual([]);
    expect(with_({ places: placesOf(LOCATION_PLACES_SHOWN + 1) })).toEqual([
      `inUse.places has at most ${String(LOCATION_PLACES_SHOWN)} items.`,
    ]);
    const wrong = (patch: Record<string, unknown>) => with_({ places: [{ ...place, ...patch }] });
    expect(with_({ places: ['x'] })).toEqual([
      'A place in use is { level, code, name, before, now }.',
    ]);
    expect(wrong({ level: 'village' })).toEqual(['level is a level of an area.']);
    expect(wrong({ name: 5 })).toEqual(['name is text.']);
    expect(wrong({ before: null })).toEqual(['before is text.']);
    expect(wrong({ now: 5 })).toEqual(['now is text.']);
    expect(wrong({ code: 0 })).toEqual(['code is an LGD code of 1 or more.']);
  });
});

describe('the location master now (D-528 rule 5)', () => {
  const summaryCounts = {
    states: 36,
    districts: 790,
    subDistricts: 7112,
    pincodes: 17869,
    unmapped: 151,
    review: 9713,
  };
  const lastImport = {
    id: objectId,
    downloadedOn: '2026-11-22',
    appliedAt: '2026-12-20T05:30:00.000Z',
    appliedBy: '6750a1b2c3d4e5f6a7b8c9d1',
  };
  const summary = (patch: Record<string, unknown>) =>
    messages(locationSummarySchema, { lastImport, counts: summaryCounts, ...patch });
  const last = (patch: Record<string, unknown>) =>
    summary({ lastImport: { ...lastImport, ...patch } });

  it('says what is wrong with its last import', () => {
    expect(messages(locationSummarySchema, 'master')).toEqual([
      'The location master is its last import and its counts.',
    ]);
    expect(summary({ lastImport: 'x' })).toEqual([
      'lastImport is { id, downloadedOn, appliedAt, appliedBy }.',
    ]);
    expect(last({ downloadedOn: '22-11-2026' })).toEqual(['lastImport.downloadedOn is a date.']);
    expect(last({ appliedAt: '2026-12-20' })).toEqual([
      'lastImport.appliedAt is an ISO date and time in UTC.',
    ]);
    expect(last({ appliedBy: 5 })).toEqual(['lastImport.appliedBy is an account id.']);
  });

  it('says what is wrong with its counts', () => {
    expect(summary({ counts: 'x' })).toEqual([
      'counts is { states, districts, subDistricts, pincodes, unmapped, review }.',
    ]);
    for (const key of Object.keys(summaryCounts)) {
      expect(summary({ counts: { ...summaryCounts, [key]: -1 } }), key).toEqual([
        `${key} is 0 or more.`,
      ]);
    }
  });
});

// The import's routes (D-528); the areas' routes have their own tests (D-529).
// Read in each test, never while the file is collected (RT-22).
const importRoutes = () =>
  LOGISTICS_ROUTES.filter((route) => route.id.startsWith('logistics.location'));

describe('the routes of logistics (D-528)', () => {
  it('are Master’s only, each once', () => {
    expect(LOGISTICS_ROUTES).toEqual(Object.values(logisticsRoutes));
    expect(importRoutes()).toHaveLength(7);
    for (const route of LOGISTICS_ROUTES) expect(route.service).toBe('logistics');
    for (const route of importRoutes()) expect(route.apps).toEqual(['master']);
    expect(new Set(LOGISTICS_ROUTES.map((route) => route.id)).size).toBe(LOGISTICS_ROUTES.length);
  });

  it('asks a fresh code only for the apply', () => {
    const fresh = importRoutes()
      .filter((route) => route.stepUp)
      .map((route) => route.id);
    expect(fresh).toEqual(['logistics.location_import.apply']);
    expect(logisticsRoutes.importApply.permission).toBe(logisticsPermissions.locationApply);
    expect(logisticsPermissions.locationApply.subRoleAllowed).toBe(false);
    expect(logisticsPermissions.locationImport.subRoleAllowed).toBe(false);
  });

  it('takes a part as { part } of one kind, and refuses another kind', () => {
    const body = logisticsRoutes.importPart.body;
    const [first] = splitLocationFile(file);
    expect(body.parse({ part: first })).toEqual({ part: first });
    expect(body.safeParse({ part: { kind: 'villages', rows: [{}] } }).success).toBe(false);
    expect(body.safeParse({ kind: 'states', rows: file.states }).success).toBe(false);
  });

  it('each at its method, path and rate limit', () => {
    expect(
      importRoutes().map((route) => [
        route.id,
        route.method,
        route.path,
        route.rateLimit,
        route.status,
      ]),
    ).toEqual([
      ['logistics.location.get', 'GET', '/api/v1/logistics/location', 'read', 200],
      ['logistics.location_import.list', 'GET', '/api/v1/logistics/location-imports', 'read', 200],
      [
        'logistics.location_import.get',
        'GET',
        '/api/v1/logistics/location-imports/:importId',
        'read',
        200,
      ],
      [
        'logistics.location_import.create',
        'POST',
        '/api/v1/logistics/location-imports',
        'write',
        201,
      ],
      [
        'logistics.location_import.part',
        'PUT',
        '/api/v1/logistics/location-imports/:importId/parts/:part',
        'write',
        204,
      ],
      [
        'logistics.location_import.check',
        'POST',
        '/api/v1/logistics/location-imports/:importId/check',
        'write',
        202,
      ],
      [
        'logistics.location_import.apply',
        'POST',
        '/api/v1/logistics/location-imports/:importId/apply',
        'write',
        202,
      ],
    ]);
  });

  it('lists the imports as { items }', () => {
    const list = logisticsRoutes.imports.response;
    expect(list.parse({ items: [] })).toEqual({ items: [] });
    expect(list.safeParse({ items: 'none' }).success).toBe(false);
    expect(list.safeParse({}).success).toBe(false);
  });

  it('each says what it does', () => {
    const summaries = LOGISTICS_ROUTES.map((route) => route.summary);
    for (const summary of summaries) expect(summary.length).toBeGreaterThan(20);
    expect(new Set(summaries).size).toBe(summaries.length);
    expect(logisticsRoutes.imports.summary).toBe(
      'The last 10 imports of the location master, the newest first.',
    );
  });

  it('applies only with the digest of the dry run, and says why it does not', () => {
    const body = logisticsRoutes.importApply.body;
    const digest = 'a'.repeat(64);
    expect(body.parse({ digest })).toEqual({ digest });
    expect(body.safeParse({}).success).toBe(false);
    expect(Object.keys(logisticsRoutes.importApply.errors)).toEqual([
      'LOGISTICS_NOT_READY',
      'LOGISTICS_DRY_RUN_EXPIRED',
      'LOGISTICS_DIGEST_MISMATCH',
      'LOGISTICS_IMPORT_RUNNING',
    ]);
  });

  it('the master now: its last import, or none, and its counts', () => {
    const counts = {
      states: 36,
      districts: 790,
      subDistricts: 7112,
      pincodes: 17869,
      unmapped: 151,
      review: 9713,
    };
    const lastImport = {
      id: '6750a1b2c3d4e5f6a7b8c9d0',
      downloadedOn: '2026-11-22',
      appliedAt: '2026-12-20T05:30:00.000Z',
      appliedBy: '6750a1b2c3d4e5f6a7b8c9d1',
    };
    expect(locationSummarySchema.parse({ lastImport, counts })).toEqual({ lastImport, counts });
    expect(locationSummarySchema.parse({ lastImport: null, counts })).toEqual({
      lastImport: null,
      counts,
    });
    expect(
      locationSummarySchema.safeParse({ lastImport: { id: lastImport.id }, counts }).success,
    ).toBe(false);
  });

  it('answers with its own errors, and audits the import', () => {
    expect(logisticsErrors.LOGISTICS_IMPORT_RUNNING).toBe(409);
    expect(logisticsErrors.LOGISTICS_PART_OUT_OF_RANGE).toBe(422);
    expect([...logisticsAuditActions.actions.keys()][0]).toBe('logistics.location.imported');
    expect(logisticsAuditActions.actions.get('logistics.location.imported')?.shown).toEqual(
      new Set(['digest', 'downloadedOn', 'states', 'districts', 'subDistricts', 'pincodes']),
    );
  });

  it('each step of an import names the errors it may answer', () => {
    expect(logisticsRoutes.importCreate.errors).toEqual({ LOGISTICS_IMPORT_RUNNING: 409 });
    expect(logisticsRoutes.importPart.errors).toEqual({
      LOGISTICS_IMPORT_CLOSED: 409,
      LOGISTICS_PART_OUT_OF_RANGE: 422,
      LOGISTICS_PART_CHANGED: 409,
    });
    expect(logisticsRoutes.importCheck.errors).toEqual({
      LOGISTICS_IMPORT_CLOSED: 409,
      LOGISTICS_PARTS_MISSING: 409,
      LOGISTICS_DIGEST_MISMATCH: 409,
    });
  });

  it('reads with the authenticator, a sub-role too; imports and applies as Master only', () => {
    const owner = { scope: 'global', authenticator: true, subRoleAllowed: false };
    expect(logisticsPermissions).toMatchObject({
      locationRead: {
        name: 'logistics.location.read',
        scope: 'global',
        authenticator: true,
        stepUp: false,
        subRoleAllowed: true,
      },
      locationImport: { name: 'logistics.location.import', ...owner, stepUp: false },
      locationApply: { name: 'logistics.location.apply', ...owner, stepUp: true },
    });
  });

  it('starts an import of a file of 1 to 200 parts, with its digest and counts', () => {
    const body = logisticsRoutes.importCreate.body;
    const start = { format: 1, downloadedOn: '2026-11-22', digest, parts: 2, counts };
    expect(body.parse(start)).toEqual(start);
    expect(messages(body, { ...start, parts: 1 })).toEqual([]);
    expect(messages(body, { ...start, parts: LOCATION_PARTS_MAX })).toEqual([]);
    expect(messages(body, { ...start, parts: 0 })).toEqual(['parts is 1 or more.']);
    expect(messages(body, { ...start, parts: LOCATION_PARTS_MAX + 1 })).toEqual([
      `parts is at most ${String(LOCATION_PARTS_MAX)}.`,
    ]);
    expect(messages(body, { ...start, parts: 1.5 })).toEqual(['parts is a whole number.']);
    expect(messages(body, { ...start, format: 2 })).toEqual(['format is 1.']);
    expect(messages(body, { ...start, downloadedOn: '22-11-2026' })).toEqual([
      'downloadedOn is a date, like 2026-11-22.',
    ]);
  });

  it("a part's number is 1 to 999, with nothing around it", () => {
    const params = logisticsRoutes.importPart.params;
    for (const part of ['1', '9', '10', '99', '200', '999']) {
      expect(messages(params, { importId: objectId, part }), part).toEqual([]);
    }
    for (const part of ['0', '01', '1000', 'x1', '1x', '1.5', '']) {
      expect(messages(params, { importId: objectId, part }), part).toEqual([
        'part is a number from 1.',
      ]);
    }
    expect(messages(params, { importId: objectId, part: 1 })).toEqual(['part is a number.']);
  });

  it("an import's id in the path, and the digest of an apply, say what is wrong", () => {
    const params = logisticsRoutes.importGet.params;
    expect(messages(params, { importId: objectId })).toEqual([]);
    expect(messages(params, { importId: `${objectId}x` })).toEqual([
      'importId is 24 hex characters.',
    ]);
    expect(messages(params, { importId: 5 })).toEqual(['importId is text.']);
    const body = logisticsRoutes.importApply.body;
    expect(messages(body, { digest: `x${digest}` })).toEqual(['digest is 64 hex characters.']);
    expect(messages(body, { digest: 5 })).toEqual(['digest is text.']);
  });

  it('lists imports as { items }, and a part answers with no body', () => {
    const list = logisticsRoutes.imports.response;
    expect(list.parse({ items: [applying] })).toEqual({ items: [applying] });
    expect(messages(list, { items: 'none' })).toEqual(['items is a list.']);
    expect(messages(list, 'none')).toEqual(['The imports are { items }.']);
    expect(messages(logisticsRoutes.importPart.response, {})).toEqual(['The answer has no body.']);
  });
});

const areaRoutes = () =>
  LOGISTICS_ROUTES.filter(
    (route) =>
      !route.id.startsWith('logistics.location') &&
      !route.id.startsWith('logistics.pincode') &&
      !route.path.endsWith('/delivery') &&
      // D-541's own, in services-logistics-waitlist.test.ts.
      !route.id.startsWith('logistics.waitlist') &&
      !route.id.startsWith('logistics.legal') &&
      route.id !== 'logistics.area.mine',
  );

describe('the areas (D-529)', () => {
  it('each route at its method, path, apps and rate limit', () => {
    expect(
      areaRoutes().map((route) => [route.id, route.method, route.path, route.apps, route.status]),
    ).toEqual([
      [
        'logistics.state.list',
        'GET',
        '/api/v1/logistics/areas/states',
        ['admin', 'super-admin', 'master'],
        200,
      ],
      [
        'logistics.state.get',
        'GET',
        '/api/v1/logistics/areas/states/:stateCode',
        ['admin', 'super-admin', 'master'],
        200,
      ],
      [
        'logistics.state.switch',
        'PUT',
        '/api/v1/logistics/areas/states/:stateCode/switch',
        ['master'],
        200,
      ],
      [
        'logistics.district.get',
        'GET',
        '/api/v1/logistics/areas/districts/:districtCode',
        ['admin', 'super-admin', 'master'],
        200,
      ],
      [
        'logistics.district.switch',
        'PUT',
        '/api/v1/logistics/areas/districts/:districtCode/switch',
        ['super-admin', 'master'],
        200,
      ],
      [
        'logistics.warehouse.save',
        'PUT',
        '/api/v1/logistics/areas/districts/:districtCode/warehouse',
        ['super-admin'],
        200,
      ],
      [
        'logistics.warehouse.archive',
        'POST',
        '/api/v1/logistics/areas/districts/:districtCode/warehouse/archive',
        ['super-admin'],
        204,
      ],
      [
        'logistics.sub_district.get',
        'GET',
        '/api/v1/logistics/areas/sub-districts/:subDistrictCode',
        ['admin', 'super-admin', 'master'],
        200,
      ],
      [
        'logistics.sub_district.switch',
        'PUT',
        '/api/v1/logistics/areas/sub-districts/:subDistrictCode/switch',
        ['admin', 'super-admin', 'master'],
        200,
      ],
      [
        'logistics.hub.save',
        'PUT',
        '/api/v1/logistics/areas/sub-districts/:subDistrictCode/hub',
        ['admin'],
        200,
      ],
      [
        'logistics.hub.archive',
        'POST',
        '/api/v1/logistics/areas/sub-districts/:subDistrictCode/hub/archive',
        ['admin'],
        204,
      ],
      ['logistics.staff_plan.get', 'GET', '/api/v1/logistics/staff-plan', ['master'], 200],
      ['logistics.staff_plan.change', 'PUT', '/api/v1/logistics/staff-plan', ['master'], 200],
    ]);
    for (const route of areaRoutes()) {
      expect(route.rateLimit, route.id).toBe(route.method === 'GET' ? 'read' : 'write');
    }
  });

  it('asks a fresh code for each switch and the staff list, and not for a hub or a warehouse', () => {
    expect(
      areaRoutes()
        .filter((route) => route.stepUp)
        .map((route) => route.id),
    ).toEqual([
      'logistics.state.switch',
      'logistics.district.switch',
      'logistics.sub_district.switch',
      'logistics.staff_plan.change',
    ]);
    const { areaRead, stateSwitch, districtSwitch, subDistrictSwitch } = logisticsPermissions;
    expect([areaRead, stateSwitch, districtSwitch, subDistrictSwitch].map((p) => p.scope)).toEqual([
      'subDistrict',
      'state',
      'district',
      'subDistrict',
    ]);
    expect(logisticsPermissions.warehouseManage).toMatchObject({
      scope: 'district',
      stepUp: false,
    });
    expect(logisticsPermissions.hubManage).toMatchObject({ scope: 'subDistrict', stepUp: false });
    expect(logisticsPermissions.staffPlanChange).toMatchObject({
      scope: 'global',
      stepUp: true,
      subRoleAllowed: false,
    });
    for (const permission of [stateSwitch, districtSwitch, subDistrictSwitch]) {
      expect(permission.subRoleAllowed, permission.name).toBe(false);
    }
  });

  it('a switch takes on or off and a reason of 10 to 500 characters', () => {
    const body = logisticsRoutes.stateSwitch.body;
    const reason = 'Pune is ready to open.';
    expect(body.parse({ on: true, reason: `  ${reason} ` })).toEqual({ on: true, reason });
    expect(messages(body, { on: false, reason: 'too short' })).toEqual([
      'reason is 10 characters or more.',
    ]);
    expect(messages(body, { on: false, reason: 'x'.repeat(501) })).toEqual([
      'reason is 500 characters or less.',
    ]);
    expect(body.safeParse({ on: 'yes', reason }).success).toBe(false);
    expect([AREA_REASON_MIN, AREA_REASON_MAX]).toEqual([AUDIT_REASON_MIN, AUDIT_REASON_MAX]);
    expect(Object.keys(logisticsRoutes.subDistrictSwitch.errors)).toEqual([
      'LOGISTICS_AREA_NOT_READY',
      'LOGISTICS_PLACE_RETIRED',
    ]);
  });

  it("an area's code in the path is an LGD code", () => {
    const params = logisticsRoutes.districtGet.params;
    for (const code of ['1', '490', '999999'])
      expect(messages(params, { districtCode: code })).toEqual([]);
    for (const code of ['0', '0490', '1000000', 'x', '']) {
      expect(messages(params, { districtCode: code }), code).toEqual([
        'districtCode is an LGD code.',
      ]);
    }
    expect(messages(params, { districtCode: 490 })).toEqual(['districtCode is text.']);
  });

  it('a hub is a name, one to three address lines, a pincode, a phone and its roster', () => {
    const body = logisticsRoutes.hubSave.body;
    const hub = {
      name: 'Haveli hub',
      addressLines: ['Plot 4, Market Yard'],
      pincode: '411037',
      phone: '02024260000',
      roster: [
        { role: 'hubManager', email: 'Owner+HM@Example.com ' },
        { role: 'deliveryPartner', email: 'owner+dp1@example.com' },
      ],
    };
    expect(body.parse(hub).roster[0]).toEqual({
      role: 'hubManager',
      email: 'owner+hm@example.com',
    });
    expect(messages(body, { ...hub, addressLines: [] })).toEqual([
      'addressLines has at least one line.',
    ]);
    expect(messages(body, { ...hub, phone: '12345' })).toEqual(['phone is 10 or 11 digits.']);
    expect(messages(body, { ...hub, pincode: '011037' })).toEqual([
      'pincode is six digits, the first not 0.',
    ]);
    expect(messages(body, { ...hub, roster: [{ role: 'receiving', email: 'a@b.in' }] })).toEqual([
      'role is a role of the staff list.',
    ]);
    expect(messages(body, { ...hub, roster: [{ role: 'hubManager', email: 'nobody' }] })).toEqual([
      'email is an email address.',
    ]);
    const twice = [hub.roster[1], { role: 'deliveryPartner', email: 'OWNER+DP1@example.com' }];
    expect(messages(body, { ...hub, roster: twice })).toEqual([
      'roster has the same person in the same role twice.',
    ]);
    const seated = { role: 'hubManager', email: 'a@b.in' };
    expect(
      messages(body, { ...hub, roster: [seated, { ...seated, role: 'hubOperations' }] }),
    ).toEqual([]);
  });

  it('counts the roles a place is short of, as the staff list asks', () => {
    expect(staffShortOf(DEFAULT_STAFF_PLAN.hub, { hubManager: 1, deliveryPartner: 1 })).toEqual([
      { role: 'hubOperations', has: 0, asked: 1 },
      { role: 'deliveryPartner', has: 1, asked: 2 },
    ]);
    expect(
      staffShortOf(DEFAULT_STAFF_PLAN.hub, { hubManager: 2, hubOperations: 1, deliveryPartner: 2 }),
    ).toEqual([]);
    expect(staffShortOf({ receiving: 0 }, {})).toEqual([]);
    expect(DEFAULT_STAFF_PLAN).toEqual({
      hub: { hubManager: 1, hubOperations: 1, deliveryPartner: 2 },
      warehouse: { warehouseManager: 1, receiving: 1, pickPack: 1, returnsQc: 1 },
    });
  });

  it('a state, a hub and the staff list page as the app reads them', () => {
    const state = {
      code: 27,
      name: 'Maharashtra',
      switch: { on: false, changedAt: null, changedBy: null, closing: null },
      live: false,
      open: { orders: 0, returns: 0 },
      districts: 36,
      districtsOn: 0,
      gaps: ['noDistrictOn'],
    };
    expect(stateAreaSchema.parse(state)).toEqual(state);
    expect(stateAreaSchema.safeParse({ ...state, gaps: ['closed'] }).success).toBe(false);
    expect(AREA_GAPS).toContain('hubStaffShort');
    const hub = {
      id: objectId,
      name: 'Haveli hub',
      addressLines: ['Plot 4'],
      pincode: '411037',
      phone: '02024260000',
      updatedAt: '2026-12-21T06:00:00.000Z',
      updatedBy: objectId,
      subDistrictCode: 4185,
      roster: [],
      short: [{ role: 'hubManager', has: 0, asked: 1 }],
    };
    expect(hubSchema.parse(hub)).toEqual(hub);
    const page = {
      plan: DEFAULT_STAFF_PLAN,
      changedAt: null,
      changedBy: null,
      liveHubs: [
        {
          subDistrictCode: 4185,
          name: 'Haveli hub',
          has: { hubManager: 1, hubOperations: 1, deliveryPartner: 2 },
        },
      ],
      liveWarehouses: [],
    };
    expect(staffPlanPageSchema.parse(page)).toEqual(page);
    const plan = { ...DEFAULT_STAFF_PLAN, hub: { ...DEFAULT_STAFF_PLAN.hub, deliveryPartner: 21 } };
    expect(
      messages(logisticsRoutes.staffPlanChange.body, {
        plan,
        reason: 'More partners now.',
        seen: null,
      }),
    ).toEqual(['deliveryPartner is at most 20.']);
  });

  it('audits each switch, hub, warehouse and staff list without its people, and says what changed', () => {
    expect([...logisticsAuditActions.actions.keys()]).toEqual([
      'logistics.location.imported',
      'logistics.area.switched',
      'logistics.area.closed',
      'logistics.hub.saved',
      'logistics.warehouse.saved',
      'logistics.staffPlan.changed',
      'logistics.deliverySettings.changed',
      'logistics.pincode.primaryChanged',
      'logistics.pincode.lookedRight',
      'logistics.pincode.lookAgain',
      'logistics.legalItem.added',
      'logistics.legalItem.changed',
      'logistics.legalItem.removed',
    ]);
    for (const action of ['logistics.area.switched', 'logistics.area.closed']) {
      expect(logisticsAuditActions.actions.get(action)?.shown).toEqual(new Set(['on', 'closing']));
    }
    expect(logisticsAuditActions.actions.get('logistics.hub.saved')?.shown.has('email')).toBe(
      false,
    );
    const event = {
      eventId: objectId,
      type: 'logistics.area.changed',
      version: 1,
      occurredAt: '2026-12-21T06:00:00.000Z',
      producer: 'logistics',
      aggregate: { type: 'state', id: '27', version: 3 },
      actor: { type: 'account', id: objectId },
      correlationId: 'req-1',
      causationId: 'req-1',
      data: { level: 'state', code: 27, on: true, stateCode: 27, live: [4185], notLive: [] },
    };
    expect(areaChangedEvent.schema.safeParse(event).success).toBe(true);
    expect(
      areaChangedEvent.schema.safeParse({ ...event, data: { ...event.data, level: 'hub' } })
        .success,
    ).toBe(false);
  });

  it('D-549: the event of a place short of staff names the place and counts, and never a person', () => {
    const event = {
      eventId: 'e-2',
      type: 'logistics.staffShort.changed',
      version: 1,
      occurredAt: '2026-12-28T06:30:00.000Z',
      producer: 'logistics',
      aggregate: { type: 'hub', id: objectId, version: 1 },
      actor: { type: 'system', id: 'logistics' },
      correlationId: 'timer-1',
      causationId: 'timer-1',
      data: {
        site: 'hub',
        name: 'Haveli hub',
        stateCode: 27,
        districtCode: 490,
        subDistrictCode: 4185,
        short: [{ role: 'deliveryPartner', has: 1, asked: 2 }],
      },
    };
    const wrongOf = (data: object) =>
      messages(staffShortChangedEvent.schema, { ...event, data: { ...event.data, ...data } });
    expect(staffShortChangedEvent.schema.parse(event)).toEqual(event);
    expect(staffShortChangedEvent.description).toBe(
      'A hub or a main warehouse is short of staff, or no longer: who answers for it is told once.',
    );
    expect(wrongOf({ site: 'warehouse', subDistrictCode: null, short: [] })).toEqual([]);
    expect(wrongOf({ name: 'x'.repeat(120) })).toEqual([]);
    const lack = { role: 'returnsQc', has: 0, asked: 1 };
    for (const [data, message] of [
      [{ site: 'shop' }, 'site is hub or warehouse.'],
      [{ name: 5 }, 'name is text.'],
      [{ name: '' }, 'name is not empty.'],
      [{ name: 'x'.repeat(121) }, 'name is too long.'],
      [{ stateCode: 0 }, 'stateCode is an LGD code of 1 or more.'],
      [{ districtCode: 0 }, 'districtCode is an LGD code of 1 or more.'],
      [{ subDistrictCode: 0 }, 'subDistrictCode is an LGD code of 1 or more.'],
      [{ short: null }, 'short is a list.'],
      [{ short: [{ ...lack, role: 'admin' }] }, 'role is a role of the staff list.'],
      [{ short: [{ ...lack, has: -1 }] }, 'has is 0 or more.'],
      [{ short: [{ ...lack, asked: -1 }] }, 'asked is 0 or more.'],
      [{ short: [{ ...lack, email: 'a@example.com' }] }, 'A shortfall is { role, has, asked }.'],
    ] as const) {
      expect(wrongOf(data), JSON.stringify(data)).toEqual([message]);
    }
    expect(wrongOf({ roster: [] })).toHaveLength(1);
  });
});

// Each field of the areas says what is wrong with it, in its own words (D-529).
const SWITCH_OFF = { on: false, changedAt: null, changedBy: null, closing: null };
const SWITCH_ON = {
  on: true,
  changedAt: '2026-12-21T06:00:00.000Z',
  changedBy: objectId,
  closing: null,
};
const OPEN_NONE = { orders: 0, returns: 0 };
const STATE = {
  code: 27,
  name: 'Maharashtra',
  switch: SWITCH_ON,
  live: true,
  open: OPEN_NONE,
  districts: 36,
  districtsOn: 1,
  gaps: [],
};
const DISTRICT = {
  code: 490,
  name: 'Pune',
  stateCode: 27,
  switch: SWITCH_ON,
  live: true,
  open: OPEN_NONE,
  warehouse: true,
  subDistricts: 14,
  subDistrictsOn: 1,
  hubs: 2,
  waiting: 3,
  gaps: [],
};
const SUB_DISTRICT = {
  code: 4185,
  name: 'Haveli',
  districtCode: 490,
  switch: SWITCH_ON,
  live: true,
  open: OPEN_NONE,
  hub: true,
  short: [],
  pincodesToLook: 0,
  gaps: [],
};
const SITE = {
  id: objectId,
  name: 'Pune warehouse',
  addressLines: ['Plot 9, Chakan'],
  pincode: '410501',
  phone: '02135250000',
  updatedAt: '2026-12-21T06:00:00.000Z',
  updatedBy: objectId,
};
const WAREHOUSE = {
  ...SITE,
  districtCode: 490,
  roster: [{ role: 'receiving', email: 'owner+rc@example.com' }],
  short: [{ role: 'pickPack', has: 0, asked: 1 }],
};
const HUB_BODY = {
  name: 'Haveli hub',
  addressLines: ['Plot 4, Market Yard'],
  pincode: '411037',
  phone: '02024260000',
  roster: [{ role: 'hubManager', email: 'owner+hm@example.com' }],
};

describe("the areas' fields and what each says (D-529)", () => {
  it('names each role of the staff list, and says what is wrong with a count', () => {
    expect(STAFF_ROLE_LABELS).toEqual({
      hubManager: 'Hub Manager',
      hubOperations: 'Hub Operations',
      deliveryPartner: 'Delivery Partner',
      warehouseManager: 'Warehouse Manager',
      receiving: 'Receiving',
      pickPack: 'Pick-Pack',
      returnsQc: 'Returns QC',
    });
    expect(messages(staffPlanSchema, 'none')).toEqual(['The staff list is { hub, warehouse }.']);
    expect(messages(staffPlanSchema, { hub: 'none', warehouse: 'none' })).toEqual([
      "A hub's staff is { hubManager, hubOperations, deliveryPartner }.",
      "A warehouse's staff is { warehouseManager, receiving, pickPack, returnsQc }.",
    ]);
    expect(
      messages(staffPlanSchema, {
        hub: { hubManager: 1.5, hubOperations: -1, deliveryPartner: 21 },
        warehouse: { warehouseManager: 0.5, receiving: -2, pickPack: 30, returnsQc: 2.5 },
      }),
    ).toEqual([
      'hubManager is a whole number.',
      'hubOperations is 0 or more.',
      'deliveryPartner is at most 20.',
      'warehouseManager is a whole number.',
      'receiving is 0 or more.',
      'pickPack is at most 20.',
      'returnsQc is a whole number.',
    ]);
  });

  it("says what is wrong with a roster's seat, and takes no more seats than the list's most", () => {
    const body = logisticsRoutes.hubSave.body;
    const seat = (email: unknown) => ({ ...HUB_BODY, roster: [{ role: 'hubManager', email }] });
    expect(messages(body, seat(5))).toEqual(['email is text.']);
    expect(messages(body, seat(' @ '))).toEqual([
      'email is too short.',
      'email is an email address.',
    ]);
    expect(messages(body, seat(`${'x'.repeat(250)}@b.in`))).toEqual([
      'email is at most 254 characters.',
    ]);
    // The whole text is one address: nothing before it, nothing after it.
    expect(messages(body, seat('a b@c.in'))).toEqual(['email is an email address.']);
    expect(messages(body, seat('a@b.in c'))).toEqual(['email is an email address.']);
    expect(messages(body, { ...HUB_BODY, roster: ['x'] })).toEqual(['A seat is { role, email }.']);
    expect(messages(body, { ...HUB_BODY, roster: 'x' })).toEqual(['roster is a list.']);
    const seats = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        role: 'deliveryPartner',
        email: `owner+dp${String(i)}@example.com`,
      }));
    expect(messages(body, { ...HUB_BODY, roster: seats(60) })).toEqual([]);
    expect(messages(body, { ...HUB_BODY, roster: seats(61) })).toEqual([
      'roster has too many seats.',
    ]);
  });

  it("says what is wrong with a site's name, address and phone, and trims its lines", () => {
    const body = logisticsRoutes.hubSave.body;
    expect(body.parse({ ...HUB_BODY, name: '  Haveli hub ', addressLines: [' Plot 4 '] })).toEqual({
      ...HUB_BODY,
      addressLines: ['Plot 4'],
    });
    expect(messages(body, { ...HUB_BODY, name: 5 })).toEqual(['name is text.']);
    expect(messages(body, { ...HUB_BODY, name: '   ' })).toEqual(['name is not empty.']);
    expect(messages(body, { ...HUB_BODY, name: 'x'.repeat(121) })).toEqual([
      'name is at most 120 characters.',
    ]);
    expect(messages(body, { ...HUB_BODY, addressLines: 'x' })).toEqual(['addressLines is a list.']);
    expect(messages(body, { ...HUB_BODY, addressLines: [5] })).toEqual(['addressLines[] is text.']);
    expect(messages(body, { ...HUB_BODY, addressLines: ['a', 'b', 'c', 'd'] })).toEqual([
      'addressLines has at most 3 lines.',
    ]);
    expect(messages(body, { ...HUB_BODY, pincode: 411037 })).toEqual(['pincode is text.']);
    expect(messages(body, { ...HUB_BODY, phone: 2024260000 })).toEqual(['phone is text.']);
    // The phone is digits only, from its start to its end.
    for (const phone of ['a2024260000', '02024260000a']) {
      expect(messages(body, { ...HUB_BODY, phone }), phone).toEqual(['phone is 10 or 11 digits.']);
    }
  });

  it('a save may say which change of the record its form was opened with (ARCHITECTURE §10.2 rule 5)', () => {
    const site = { ...HUB_BODY, roster: [] };
    const list = { plan: DEFAULT_STAFF_PLAN, reason: 'More partners are needed.' };
    for (const { body, of, asked } of [
      { body: logisticsRoutes.hubSave.body, of: site, asked: false },
      { body: logisticsRoutes.warehouseSave.body, of: site, asked: false },
      { body: logisticsRoutes.staffPlanChange.body, of: list, asked: true },
    ]) {
      // An app of before the field leaves it out, which the staff list no longer takes (D-544 rule
      // 11); null is a form that sets one up.
      expect(messages(body, of)).toEqual(asked ? ['seen is an ISO date and time in UTC.'] : []);
      for (const seen of [null, '2026-12-24T06:00:00.000Z']) {
        expect(body.parse({ ...of, seen })).toEqual({ ...of, seen });
      }
      for (const seen of ['today', 5, '2026-12-24']) {
        expect(messages(body, { ...of, seen }), String(seen)).toEqual([
          'seen is an ISO date and time in UTC.',
        ]);
      }
    }
  });

  it("takes a warehouse's roster of warehouse roles only, and a hub's of hub roles", () => {
    const body = logisticsRoutes.warehouseSave.body;
    const warehouse = {
      ...HUB_BODY,
      name: 'Pune warehouse',
      roster: [{ role: 'returnsQc', email: 'owner+qc@example.com' }],
    };
    expect(body.parse(warehouse)).toEqual(warehouse);
    expect(messages(body, { ...warehouse, roster: HUB_BODY.roster })).toEqual([
      'role is a role of the staff list.',
    ]);
  });

  it("says what is wrong with a hub's or a warehouse's record", () => {
    expect(warehouseSchema.parse(WAREHOUSE)).toEqual(WAREHOUSE);
    expect(messages(warehouseSchema, 'none')).toEqual([
      'A warehouse is its record, its roster and its shortfall.',
    ]);
    expect(
      messages(warehouseSchema, {
        ...WAREHOUSE,
        id: 'x',
        updatedAt: 'today',
        updatedBy: 5,
        districtCode: 0,
        short: [{ role: 'pickPack', has: -1, asked: 1.5 }],
      }),
    ).toEqual([
      'id is 24 hex characters.',
      'updatedAt is an ISO date and time in UTC.',
      'updatedBy is an account id.',
      'districtCode is an LGD code of 1 or more.',
      'has is 0 or more.',
      'asked is a whole number.',
    ]);
    expect(messages(warehouseSchema, { ...WAREHOUSE, id: 5 })).toEqual(['id is text.']);
    const hub = { ...SITE, subDistrictCode: 4185, roster: [] };
    expect(hubSchema.parse({ ...hub, short: [] })).toEqual({ ...hub, short: [] });
    expect(messages(hubSchema, 'none')).toEqual([
      'A hub is its record, its roster and its shortfall.',
    ]);
    expect(
      messages(hubSchema, {
        ...hub,
        subDistrictCode: 0,
        short: [{ role: 'hubManager', has: -1, asked: 1.5 }],
      }),
    ).toEqual([
      'subDistrictCode is an LGD code of 1 or more.',
      'has is 0 or more.',
      'asked is a whole number.',
    ]);
  });

  it('takes a switch on or off, a place live or not, and says what is wrong with each part', () => {
    for (const on of [true, false]) {
      const one = on ? SWITCH_ON : SWITCH_OFF;
      const state = { ...STATE, switch: one, live: on };
      expect(stateAreaSchema.parse(state)).toEqual(state);
      const district = { ...DISTRICT, switch: one, live: on, warehouse: on };
      expect(districtAreaSchema.parse(district)).toEqual(district);
      const subDistrict = { ...SUB_DISTRICT, switch: one, live: on, hub: on };
      expect(subDistrictAreaSchema.parse(subDistrict)).toEqual(subDistrict);
    }
    expect(messages(stateAreaSchema, 'none')).toEqual([
      'A state is its switch, whether it is live, what is open there, its districts and what it lacks.',
    ]);
    expect(
      messages(stateAreaSchema, {
        ...STATE,
        code: 0,
        switch: 'none',
        open: 'none',
        districts: -1,
        districtsOn: 1.5,
        gaps: ['closed'],
      }),
    ).toEqual([
      'code is an LGD code of 1 or more.',
      'A switch is { on, changedAt, changedBy, closing }.',
      'Open work is { orders, returns }.',
      'districts is 0 or more.',
      'districtsOn is a whole number.',
      'A gap is one of AREA_GAPS.',
    ]);
    expect(
      messages(stateAreaSchema, {
        ...STATE,
        switch: { on: true, changedAt: 'x', changedBy: 5, closing: 'soon' },
        open: { orders: -1, returns: 0.5 },
      }),
    ).toEqual([
      'changedAt is an ISO date and time in UTC.',
      'changedBy is an account id.',
      'closing is { since, offFrom }.',
      'orders is 0 or more.',
      'returns is a whole number.',
    ]);
    expect(messages(districtAreaSchema, 'none')).toEqual([
      'A district is its switch, whether it is live, what is open there, its warehouse, its sub-districts and hubs, who waits and what it lacks.',
    ]);
    expect(
      messages(districtAreaSchema, {
        ...DISTRICT,
        code: 0,
        stateCode: 0,
        subDistricts: -1,
        subDistrictsOn: 1.5,
        hubs: -1,
        waiting: -1,
      }),
    ).toEqual([
      'code is an LGD code of 1 or more.',
      'stateCode is an LGD code of 1 or more.',
      'subDistricts is 0 or more.',
      'subDistrictsOn is a whole number.',
      'hubs is 0 or more.',
      'waiting is 0 or more.',
    ]);
    expect(messages(subDistrictAreaSchema, 'none')).toEqual([
      "A sub-district is its switch, whether it is live, what is open there, its hub and its staff's shortfall, its pincodes to look at and what it lacks.",
    ]);
    expect(messages(subDistrictAreaSchema, { ...SUB_DISTRICT, code: 0, districtCode: 0 })).toEqual([
      'code is an LGD code of 1 or more.',
      'districtCode is an LGD code of 1 or more.',
    ]);
  });

  it('a switch without a reason says so', () => {
    expect(messages(logisticsRoutes.districtSwitch.body, { on: true })).toEqual([
      'reason is required.',
    ]);
  });

  it('says what is wrong with the staff list page and its live places', () => {
    const page = {
      plan: DEFAULT_STAFF_PLAN,
      changedAt: '2026-12-21T06:00:00.000Z',
      changedBy: objectId,
      liveHubs: [],
      liveWarehouses: [
        {
          districtCode: 490,
          name: 'Pune warehouse',
          has: { warehouseManager: 1, receiving: 1, pickPack: 1, returnsQc: 1 },
        },
      ],
    };
    expect(staffPlanPageSchema.parse(page)).toEqual(page);
    expect(messages(staffPlanPageSchema, 'none')).toEqual([
      'The staff list page is the plan, its last change, and what the live places have.',
    ]);
    expect(
      messages(staffPlanPageSchema, {
        ...page,
        changedAt: 'x',
        changedBy: 5,
        liveHubs: [
          {
            subDistrictCode: 0,
            name: 'Haveli hub',
            has: { hubManager: 1, hubOperations: 1, deliveryPartner: 2 },
          },
        ],
        liveWarehouses: [{ ...page.liveWarehouses[0], districtCode: 0 }],
      }),
    ).toEqual([
      'changedAt is an ISO date and time in UTC.',
      'changedBy is an account id.',
      'subDistrictCode is an LGD code of 1 or more.',
      'districtCode is an LGD code of 1 or more.',
    ]);
  });

  it('gives each permission of the areas its code, step-up and sub-role, all with the authenticator', () => {
    const { areaRead, stateSwitch, districtSwitch, subDistrictSwitch } = logisticsPermissions;
    const { warehouseManage, hubManage, staffPlanChange } = logisticsPermissions;
    expect(
      [
        areaRead,
        stateSwitch,
        districtSwitch,
        subDistrictSwitch,
        warehouseManage,
        hubManage,
        staffPlanChange,
      ].map((p) => [p.name, p.scope, p.authenticator, p.stepUp, p.subRoleAllowed]),
    ).toEqual([
      ['logistics.area.read', 'subDistrict', true, false, true],
      ['logistics.state.switch', 'state', true, true, false],
      ['logistics.district.switch', 'district', true, true, false],
      ['logistics.sub_district.switch', 'subDistrict', true, true, false],
      ['logistics.warehouse.manage', 'district', true, false, true],
      ['logistics.hub.manage', 'subDistrict', true, false, true],
      ['logistics.staff_plan.change', 'global', true, true, false],
    ]);
  });

  it("shows a site's name, pincode, archive and roles' counts in the audit, and the staff list's counts", () => {
    const shown = (id: string) => [...(logisticsAuditActions.actions.get(id)?.shown ?? [])];
    expect(shown('logistics.hub.saved')).toEqual([
      'name',
      'pincode',
      'archived',
      'hubManager',
      'hubOperations',
      'deliveryPartner',
    ]);
    expect(shown('logistics.warehouse.saved')).toEqual([
      'name',
      'pincode',
      'archived',
      'warehouseManager',
      'receiving',
      'pickPack',
      'returnsQc',
    ]);
    expect(shown('logistics.staffPlan.changed')).toEqual([
      'hubManager',
      'hubOperations',
      'deliveryPartner',
      'warehouseManager',
      'receiving',
      'pickPack',
      'returnsQc',
    ]);
  });

  it("describes the area's event, takes a switch off, and says what is wrong with its data", () => {
    expect(areaChangedEvent.description).toBe(
      "A switch of an area changed: its state's sub-districts that are on, and which of them are live.",
    );
    const event = {
      eventId: objectId,
      type: 'logistics.area.changed',
      version: 1,
      occurredAt: '2026-12-21T06:00:00.000Z',
      producer: 'logistics',
      aggregate: { type: 'state', id: '27', version: 4 },
      actor: { type: 'account', id: objectId },
      correlationId: 'req-1',
      causationId: 'req-1',
      data: { level: 'district', code: 490, on: false, stateCode: 27, live: [], notLive: [4185] },
    };
    expect(areaChangedEvent.schema.parse(event)).toEqual(event);
    expect(
      messages(areaChangedEvent.schema, {
        ...event,
        data: { level: 'hub', code: 0, on: false, stateCode: 0, live: 'x', notLive: 'x' },
      }),
    ).toEqual([
      'level is a level of an area.',
      'code is an LGD code of 1 or more.',
      'stateCode is an LGD code of 1 or more.',
      'live is a list of sub-district codes.',
      'notLive is a list of sub-district codes.',
    ]);
    expect(
      messages(areaChangedEvent.schema, {
        ...event,
        data: { ...event.data, live: [0], notLive: [0] },
      }),
    ).toEqual(['live[] is an LGD code of 1 or more.', 'notLive[] is an LGD code of 1 or more.']);
  });

  it("each area's code in its path, and the answers of the reads", () => {
    expect(messages(logisticsRoutes.stateGet.params, { stateCode: 27 })).toEqual([
      'stateCode is text.',
    ]);
    expect(messages(logisticsRoutes.stateGet.params, { stateCode: '0' })).toEqual([
      'stateCode is an LGD code.',
    ]);
    expect(messages(logisticsRoutes.subDistrictGet.params, { subDistrictCode: '0' })).toEqual([
      'subDistrictCode is an LGD code.',
    ]);
    const states = logisticsRoutes.states.response;
    expect(states.parse({ items: [STATE] })).toEqual({ items: [STATE] });
    expect(messages(states, 'none')).toEqual(['The states are { items }.']);
    expect(messages(states, { items: 'x' })).toEqual(['items is a list.']);
    const state = logisticsRoutes.stateGet.response;
    expect(state.parse({ state: STATE, districts: [DISTRICT] })).toEqual({
      state: STATE,
      districts: [DISTRICT],
    });
    expect(messages(state, 'none')).toEqual(['A state is { state, districts }.']);
    expect(messages(state, { state: STATE, districts: 'x' })).toEqual(['districts is a list.']);
    const district = logisticsRoutes.districtGet.response;
    const read = {
      district: DISTRICT,
      state: { code: 27, name: 'Maharashtra', on: true, districtsOn: 1 },
      warehouse: WAREHOUSE,
      subDistricts: [SUB_DISTRICT],
    };
    expect(district.parse(read)).toEqual(read);
    expect(messages(district, 'none')).toEqual([
      'A district is { district, state, warehouse, subDistricts }.',
    ]);
    expect(messages(district, { ...read, state: 'x' })).toEqual([
      "A district's state is { code, name, on, districtsOn }.",
    ]);
    expect(messages(district, { ...read, state: { ...read.state, districtsOn: -1 } })).toEqual([
      'districtsOn is 0 or more.',
    ]);
    expect(messages(district, { ...read, state: { ...read.state, code: 0 } })).toEqual([
      'code is an LGD code of 1 or more.',
    ]);
    // On and off are both a state's switch, and nothing else is.
    const withOn = (on: unknown) => ({ ...read, state: { ...read.state, on } });
    expect(messages(district, withOn(false))).toEqual([]);
    expect(district.safeParse(withOn('yes')).success).toBe(false);
    expect(messages(district, { ...read, subDistricts: 'x' })).toEqual(['subDistricts is a list.']);
    const subDistrict = logisticsRoutes.subDistrictGet.response;
    const place = {
      subDistrict: SUB_DISTRICT,
      district: { code: 490, name: 'Pune' },
      state: { code: 27, name: 'Maharashtra' },
      hub: null,
    };
    expect(subDistrict.parse(place)).toEqual(place);
    expect(messages(subDistrict, 'none')).toEqual([
      'A sub-district is { subDistrict, district, state, hub }.',
    ]);
    expect(messages(subDistrict, { ...place, state: 'x' })).toEqual(['A place is { code, name }.']);
  });

  it('an archive names the hub or the warehouse it is asked of', () => {
    for (const { body } of [logisticsRoutes.warehouseArchive, logisticsRoutes.hubArchive]) {
      expect(body.parse({ id: 'a'.repeat(24) })).toEqual({ id: 'a'.repeat(24) });
      expect(messages(body, { id: 'a hub' })).toEqual(['id is 24 hex characters.']);
      expect(messages(body, {})).toHaveLength(1);
    }
  });

  it('says why a hub or a warehouse is refused: a retired place, a pincode of another state, or a switch that is on', () => {
    const { warehouseSave, warehouseArchive, hubSave, hubArchive } = logisticsRoutes;
    expect(
      [warehouseSave, warehouseArchive, hubSave, hubArchive].map((route) =>
        Object.keys(route.errors),
      ),
    ).toEqual([
      ['LOGISTICS_PLACE_RETIRED', 'LOGISTICS_SITE_PINCODE_STATE'],
      ['LOGISTICS_AREA_SWITCH_ON'],
      ['LOGISTICS_PLACE_RETIRED', 'LOGISTICS_SITE_PINCODE_STATE'],
      ['LOGISTICS_AREA_SWITCH_ON'],
    ]);
  });
});

// A pincode's primary in each of its states, its "Needs a look", and the public check (D-531, D-534).
const HAVELI = {
  code: 4185,
  name: 'Haveli',
  district: { code: 490, name: 'Pune' },
  live: true,
};
const STATE_PINCODE = {
  pincode: '412110',
  state: { code: 27, name: 'Maharashtra' },
  otherStates: [],
  subDistricts: [
    { ...HAVELI, villages: 9 },
    { code: 4190, name: 'Mulshi', district: { code: 490, name: 'Pune' }, live: false, villages: 4 },
  ],
  primary: HAVELI,
  primaryBy: 'data',
  dataPrimary: 4185,
  review: true,
  movable: true,
};

describe('the pincodes and their primaries (D-531, D-534)', () => {
  const pincodeRoutes = () =>
    LOGISTICS_ROUTES.filter(
      (route) => route.id.startsWith('logistics.pincode') || route.id === 'logistics.area.mine',
    );

  it('each route at its method, path, apps, rate limit and code', () => {
    expect(
      pincodeRoutes().map((route) => [
        route.id,
        route.method,
        route.path,
        route.apps,
        route.rateLimit,
        route.stepUp,
        route.status,
      ]),
    ).toEqual([
      [
        'logistics.area.mine',
        'GET',
        '/api/v1/logistics/areas/mine',
        ['admin', 'super-admin', 'master'],
        'read',
        false,
        200,
      ],
      [
        'logistics.pincode.list',
        'GET',
        '/api/v1/logistics/areas/sub-districts/:subDistrictCode/pincodes',
        ['admin', 'super-admin', 'master'],
        'read',
        false,
        200,
      ],
      [
        'logistics.pincode.unmapped',
        'GET',
        '/api/v1/logistics/areas/sub-districts/:subDistrictCode/unmapped-pincodes',
        ['admin', 'super-admin', 'master'],
        'read',
        false,
        200,
      ],
      [
        'logistics.pincode.look',
        'POST',
        '/api/v1/logistics/pincodes/:pincode/look',
        ['admin', 'super-admin', 'master'],
        'write',
        false,
        204,
      ],
      [
        'logistics.pincode.look_again',
        'POST',
        '/api/v1/logistics/pincodes/:pincode/look-again',
        ['admin', 'super-admin', 'master'],
        'write',
        false,
        204,
      ],
      [
        'logistics.pincode.primary',
        'PUT',
        '/api/v1/logistics/pincodes/:pincode/primary',
        ['admin', 'super-admin', 'master'],
        'write',
        true,
        204,
      ],
      [
        'logistics.pincode.override',
        'PUT',
        '/api/v1/logistics/pincodes/:pincode/primary-outside',
        ['admin', 'super-admin', 'master'],
        'write',
        true,
        204,
      ],
      [
        'logistics.pincode.places',
        'GET',
        '/api/v1/logistics/pincodes/:pincode/places',
        ['admin', 'super-admin'],
        'read',
        false,
        200,
      ],
      [
        'logistics.pincode.check',
        'GET',
        '/api/v1/logistics/pincodes/:pincode',
        ['customer'],
        'search-public',
        false,
        200,
      ],
    ]);
    expect(logisticsRoutes.pincodeCheck.permission).toBe('public');
  });

  it('asks the Admin for a change and the map, a Super Admin or Master for a primary outside the data', () => {
    const { pincodeLook, pincodePrimary, pincodeOverride } = logisticsPermissions;
    expect(
      [pincodeLook, pincodePrimary, pincodeOverride].map((p) => [
        p.name,
        p.scope,
        p.authenticator,
        p.stepUp,
        p.subRoleAllowed,
      ]),
    ).toEqual([
      ['logistics.pincode.look', 'subDistrict', true, false, true],
      ['logistics.pincode.primary', 'subDistrict', true, true, false],
      ['logistics.pincode.override', 'district', true, true, false],
    ]);
    expect(logisticsRoutes.pincodeLook.permission).toBe(pincodeLook);
    expect(logisticsRoutes.pincodeLookAgain.permission).toBe(pincodeLook);
    expect(logisticsRoutes.pincodePrimary.permission).toBe(pincodePrimary);
    expect(logisticsRoutes.pincodeOverride.permission).toBe(pincodeOverride);
  });

  it('takes a new primary with its state and a reason, and says why one is refused', () => {
    const body = logisticsRoutes.pincodePrimary.body;
    const reason = 'Most of its villages are in Mulshi.';
    expect(body.parse({ stateCode: 27, subDistrictCode: 4190, reason: ` ${reason} ` })).toEqual({
      stateCode: 27,
      subDistrictCode: 4190,
      reason,
    });
    expect(messages(body, { stateCode: '27', subDistrictCode: 0, reason })).toEqual([
      'stateCode is an LGD code, a whole number.',
      'subDistrictCode is an LGD code of 1 or more.',
    ]);
    expect(messages(body, { stateCode: 27, subDistrictCode: 4190, reason: 'short' })).toEqual([
      'reason is 10 characters or more.',
    ]);
    expect(
      logisticsRoutes.pincodeOverride.body.parse({ stateCode: 27, subDistrictCode: 4190, reason }),
    ).toEqual({ stateCode: 27, subDistrictCode: 4190, reason });
    expect(messages(logisticsRoutes.pincodeLook.body, { stateCode: 1_000_000 })).toEqual([
      'stateCode is an LGD code of at most 6 digits.',
    ]);
    expect(messages(logisticsRoutes.pincodeLook.params, { pincode: '012345' })).toEqual([
      'pincode is six digits, the first not 0.',
    ]);
    for (const route of [logisticsRoutes.pincodePrimary, logisticsRoutes.pincodeOverride]) {
      expect(Object.keys(route.errors), route.id).toEqual([
        'LOGISTICS_PINCODE_STATE',
        'LOGISTICS_PRIMARY_OUTSIDE_DATA',
        'LOGISTICS_PRIMARY_LIVE_ELSEWHERE',
        'LOGISTICS_PLACE_RETIRED',
      ]);
    }
    expect(Object.keys(logisticsRoutes.pincodeLook.errors)).toEqual([
      'LOGISTICS_PINCODE_STATE',
      'LOGISTICS_PLACE_RETIRED',
    ]);
    expect([
      logisticsErrors.LOGISTICS_PINCODE_STATE,
      logisticsErrors.LOGISTICS_PRIMARY_OUTSIDE_DATA,
      logisticsErrors.LOGISTICS_PRIMARY_LIVE_ELSEWHERE,
    ]).toEqual([409, 409, 409]);
  });

  it('takes a look back with its state alone, where the data has more than one place (D-536)', () => {
    const route = logisticsRoutes.pincodeLookAgain;
    expect(route.body.parse({ stateCode: 27 })).toEqual({ stateCode: 27 });
    expect(messages(route.body, { stateCode: '27' })).toEqual([
      'stateCode is an LGD code, a whole number.',
    ]);
    expect(messages(route.params, { pincode: '43180' })).toEqual([
      'pincode is six digits, the first not 0.',
    ]);
    expect(route.errors).toEqual({
      LOGISTICS_PINCODE_STATE: 409,
      LOGISTICS_PINCODE_ONE_PLACE: 409,
      LOGISTICS_PLACE_RETIRED: 409,
    });
    expect(route.summary).toBe(
      'Takes "Looks right" back on a pincode in a state (D-536): "Needs a look" is on again, kept in the audit trail.',
    );
  });

  it("lists a sub-district's pincodes and its state's unmapped ones, each field in its own words", () => {
    const list = logisticsRoutes.subDistrictPincodes.response;
    expect(list.parse({ items: [STATE_PINCODE] })).toEqual({ items: [STATE_PINCODE] });
    expect(messages(list, { items: 'x' })).toEqual(['items is a list.']);
    expect(messages(statePincodeSchema, { ...STATE_PINCODE, primaryBy: 'seller' })).toEqual([
      'primaryBy is data or admin.',
    ]);
    expect(messages(statePincodeSchema, { ...STATE_PINCODE, review: 'yes' })).toEqual([
      'review is true or false.',
    ]);
    expect(messages(statePincodeSchema, { ...STATE_PINCODE, pincode: '41211' })).toEqual([
      'pincode is six digits, the first not 0.',
    ]);
    expect(
      messages(statePincodeSchema, {
        ...STATE_PINCODE,
        subDistricts: [{ ...HAVELI }],
      }),
    ).toEqual(['villages is a whole number.']);
    expect(statePincodeSchema.safeParse({ ...STATE_PINCODE, primary: null }).success).toBe(true);
    expect(messages(statePincodeSchema, { ...STATE_PINCODE, hub: 'Haveli hub' })).toEqual([
      'A pincode in a state is its sub-districts, its primary, who chose it and "Needs a look".',
    ]);
    const unmapped = {
      pincode: '403001',
      state: { code: 30, name: 'Goa' },
      otherStates: [{ code: 27, name: 'Maharashtra' }],
    };
    expect(logisticsRoutes.unmappedPincodes.response.parse({ items: [unmapped] })).toEqual({
      items: [unmapped],
    });
    expect(messages(unmappedPincodeSchema, { ...unmapped, otherStates: 'x' })).toEqual([
      'otherStates is a list.',
    ]);
  });

  it('says what is wrong with each part of a pincode, its places and its lists', () => {
    const extra = { hub: 'Haveli hub' };
    const [first] = STATE_PINCODE.subDistricts;
    const mine = { code: 4185, name: 'Haveli', district: HAVELI.district, state: HAVELI.district };
    const place = { subDistrict: 'Haveli', district: 'Pune', state: 'Maharashtra' };
    const checked = { state: STATE_PINCODE.state, place, available: true, delivery: null };
    const row = (changes: object) => ({ ...STATE_PINCODE, ...changes });
    const inData = (changes: object) => row({ subDistricts: [{ ...first, ...changes }] });
    const primary = (changes: object) => row({ primary: { ...HAVELI, ...changes } });
    const sub = (changes: object) => ({ wide: false, subDistricts: [{ ...mine, ...changes }] });
    const known = (states: unknown) => ({ status: 'known', pincode: '412110', states });
    const unmapped = { pincode: '403001', state: STATE_PINCODE.state, otherStates: [] };
    const noCode = 'code is an LGD code, a whole number.';
    const cases: [ZodType, unknown, string][] = [
      [statePincodeSchema, row({ pincode: 412110 }), 'pincode is text.'],
      [statePincodeSchema, row({ state: { code: 'MH', name: 'Maharashtra' } }), noCode],
      [statePincodeSchema, row({ otherStates: 'Goa' }), 'otherStates is a list.'],
      [statePincodeSchema, row({ subDistricts: 'Haveli' }), 'subDistricts is a list.'],
      [statePincodeSchema, inData({ code: 'x' }), noCode],
      [statePincodeSchema, inData({ live: 'yes' }), 'live is true or false.'],
      [
        statePincodeSchema,
        inData(extra),
        'A sub-district in the data is { code, name, district, live, villages }.',
      ],
      [statePincodeSchema, primary({ code: 'x' }), noCode],
      [statePincodeSchema, primary({ live: 'yes' }), 'live is true or false.'],
      [
        statePincodeSchema,
        primary(extra),
        'A sub-district of a pincode is { code, name, district, live }.',
      ],
      [
        statePincodeSchema,
        row({ dataPrimary: 'x' }),
        'dataPrimary is an LGD code, a whole number.',
      ],
      [statePincodeSchema, row({ movable: 'yes' }), 'movable is true or false.'],
      [
        unmappedPincodeSchema,
        { ...unmapped, ...extra },
        'An unmapped pincode is { pincode, state, otherStates }.',
      ],
      [myAreasSchema, sub({ code: 'x' }), noCode],
      [myAreasSchema, sub(extra), 'A sub-district of mine is { code, name, district, state }.'],
      [myAreasSchema, { wide: false, subDistricts: 'Haveli' }, 'subDistricts is a list.'],
      [
        myAreasSchema,
        { wide: false, subDistricts: [], ...extra },
        'My areas are { wide, subDistricts }.',
      ],
      [
        pincodeCheckSchema,
        known([{ ...checked, place: { ...place, ...extra } }]),
        'A place is { subDistrict, district, state }.',
      ],
      [
        pincodeCheckSchema,
        known([{ ...checked, available: 'yes' }]),
        'available is true or false.',
      ],
      [
        pincodeCheckSchema,
        known([{ ...checked, ...extra }]),
        'A state of a pincode is { state, place, available, delivery }.',
      ],
      [pincodeCheckSchema, known('Maharashtra'), 'states is a list.'],
      [
        logisticsRoutes.subDistrictPincodes.response,
        { items: [], ...extra },
        'The pincodes are { items }.',
      ],
      [
        logisticsRoutes.unmappedPincodes.response,
        { items: [], ...extra },
        'The unmapped pincodes are { items }.',
      ],
      [logisticsRoutes.unmappedPincodes.response, { items: 'none' }, 'items is a list.'],
    ];
    for (const [schema, value, message] of cases) {
      expect(messages(schema, value), message).toEqual([message]);
    }
  });

  it("gives the asker's sub-districts, or `wide` for a scope of a state or more", () => {
    const mine = {
      wide: false,
      subDistricts: [
        {
          code: 4185,
          name: 'Haveli',
          district: { code: 490, name: 'Pune' },
          state: { code: 27, name: 'Maharashtra' },
        },
      ],
    };
    expect(myAreasSchema.parse(mine)).toEqual(mine);
    expect(myAreasSchema.parse({ wide: true, subDistricts: [] })).toEqual({
      wide: true,
      subDistricts: [],
    });
    expect(
      messages(myAreasSchema, {
        wide: false,
        subDistricts: Array.from({ length: MY_SUB_DISTRICTS_MAX + 1 }, () => mine.subDistricts[0]),
      }),
    ).toEqual([`subDistricts has at most ${String(MY_SUB_DISTRICTS_MAX)}.`]);
    expect(messages(myAreasSchema, { wide: 'no', subDistricts: [] })).toEqual([
      'wide is true or false.',
    ]);
  });

  it('checks a pincode in public: each state with its place in words, never its hub', () => {
    const known = {
      status: 'known',
      pincode: '412110',
      states: [
        {
          state: { code: 27, name: 'Maharashtra' },
          place: { subDistrict: 'Haveli', district: 'Pune', state: 'Maharashtra' },
          available: true,
          delivery: {
            promise: { deliveryDay: '2026-12-23', orderBefore: '2026-12-22T08:30:00.000Z' },
            fee: { amount: 4_900, freeFrom: 49_900 },
            payOnDelivery: true,
          },
        },
      ],
    };
    expect(pincodeCheckSchema.parse(known)).toEqual(known);
    expect(pincodeCheckSchema.parse({ status: 'unknown', pincode: '999999' })).toEqual({
      status: 'unknown',
      pincode: '999999',
    });
    expect(pincodeCheckSchema.safeParse({ status: 'retired', pincode: '411001' }).success).toBe(
      true,
    );
    expect(
      pincodeCheckSchema.safeParse({
        ...known,
        states: [{ ...known.states[0], place: null, available: false, delivery: null }],
      }).success,
    ).toBe(true);
    expect(messages(pincodeCheckSchema, { ...known, states: [] })).toEqual([
      'states has at least one state.',
    ]);
    expect(
      pincodeCheckSchema.safeParse({
        ...known,
        states: [{ ...known.states[0], hub: 'Haveli hub' }],
      }).success,
    ).toBe(false);
    expect(messages(pincodeCheckSchema, { status: 'maybe', pincode: '412110' })).toEqual([
      'A pincode check is unknown, retired or known.',
    ]);
    expect(PINCODE_PRIMARY_BY).toEqual(['data', 'admin']);
  });

  it('audits a primary changed or looked at, with the state as its scope', () => {
    expect(logisticsAuditActions.actions.get('logistics.pincode.primaryChanged')?.shown).toEqual(
      new Set(['primary', 'primaryBy', 'review']),
    );
    expect(logisticsAuditActions.actions.get('logistics.pincode.lookedRight')?.shown).toEqual(
      new Set(['review']),
    );
    const again = logisticsAuditActions.actions.get('logistics.pincode.lookAgain');
    expect(again?.shown).toEqual(new Set(['review']));
    expect(again?.description).toBe(
      'A pincode in one of its states was marked to look at again: "Needs a look" came back.',
    );
  });

  it("tells a sub-district's shortfall of staff, role by role (AC-SUPER_ADMIN-1, D-022)", () => {
    const short = [{ role: 'deliveryPartner', has: 1, asked: 2 }];
    expect(messages(subDistrictAreaSchema, { ...SUB_DISTRICT, short })).toEqual([]);
    expect(messages(subDistrictAreaSchema, { ...SUB_DISTRICT, short: 'none' })).toEqual([
      'short is a list.',
    ]);
    expect(
      subDistrictAreaSchema.safeParse({
        ...SUB_DISTRICT,
        short: [{ role: 'receiving', has: 0, asked: 1 }],
      }).success,
    ).toBe(false);
    const shortOf = (seat: object) => ({
      ...SUB_DISTRICT,
      short: [{ role: 'hubManager', has: 0, asked: 1, ...seat }],
    });
    expect(messages(subDistrictAreaSchema, shortOf({ has: -1 }))).toEqual(['has is 0 or more.']);
    expect(messages(subDistrictAreaSchema, shortOf({ asked: -1 }))).toEqual([
      'asked is 0 or more.',
    ]);
  });

  const PLACE = { code: 4185, name: 'Haveli', district: { code: 490, name: 'Pune' } };
  const MAHARASHTRA = { code: 27, name: 'Maharashtra' };
  const KARNATAKA = { code: 29, name: 'Karnataka' };
  const PLACES = {
    pincode: '411001',
    known: true,
    states: [{ state: MAHARASHTRA, subDistricts: [PLACE] }],
  };

  it('tells where the master has a pincode, and says what is wrong with an answer', () => {
    expect(pincodePlacesSchema.parse(PLACES)).toEqual(PLACES);
    const none = { pincode: '999999', known: false, states: [] };
    expect(pincodePlacesSchema.parse(none)).toEqual(none);
    expect(messages(pincodePlacesSchema, { ...PLACES, known: 'yes' })).toEqual([
      'known is true or false.',
    ]);
    expect(messages(pincodePlacesSchema, { ...PLACES, states: 'none' })).toEqual([
      'states is a list.',
    ]);
    expect(messages(pincodePlacesSchema, { ...PLACES, states: ['none'] })).toEqual([
      'A state of a pincode is { state, subDistricts }.',
    ]);
    const withSubs = (subDistricts: unknown) => ({
      ...PLACES,
      states: [{ state: MAHARASHTRA, subDistricts }],
    });
    expect(messages(pincodePlacesSchema, withSubs('none'))).toEqual(['subDistricts is a list.']);
    expect(messages(pincodePlacesSchema, withSubs(['none']))).toEqual([
      'A sub-district of the data is { code, name, district }.',
    ]);
    expect(messages(pincodePlacesSchema, withSubs([{ ...PLACE, code: 0 }]))).toEqual([
      'code is an LGD code of 1 or more.',
    ]);
    expect(messages(pincodePlacesSchema, 'none')).toEqual([
      'The places of a pincode are { pincode, known, states }.',
    ]);
  });

  it("puts a hub's and a warehouse's pincode to its place: only another state stops it (D-537 rule 5)", () => {
    const pune = { stateCode: 27, districtCode: 490 };
    const haveli = { ...pune, subDistrictCode: 4185 };
    expect(sitePincodeStand(PLACES, pune)).toBe('here');
    expect(sitePincodeStand(PLACES, haveli)).toBe('here');
    expect(sitePincodeStand(PLACES, { ...pune, subDistrictCode: 4186 })).toBe('otherSubDistrict');
    expect(sitePincodeStand(PLACES, { stateCode: 27, districtCode: 491 })).toBe('otherDistrict');
    expect(sitePincodeStand(PLACES, { ...haveli, districtCode: 491 })).toBe('otherDistrict');
    expect(sitePincodeStand(PLACES, { stateCode: 29, districtCode: 550 })).toBe('otherState');

    // A pincode of two states is in both; in one of them the data gives it no sub-district.
    const two = { ...PLACES, states: [...PLACES.states, { state: KARNATAKA, subDistricts: [] }] };
    expect(sitePincodeStand(two, haveli)).toBe('here');
    expect(sitePincodeStand(two, { stateCode: 29, districtCode: 550 })).toBe('unknown');
    expect(sitePincodeStand({ pincode: '999999', known: false, states: [] }, haveli)).toBe(
      'unknown',
    );
    // Any of its sub-districts of the district will do.
    const mulshi = { ...PLACE, code: 4186, name: 'Mulshi' };
    const both = { ...PLACES, states: [{ state: MAHARASHTRA, subDistricts: [mulshi, PLACE] }] };
    expect(sitePincodeStand(both, haveli)).toBe('here');
  });

  it("asks a pincode's places with the areas' read, and a pincode of another state is a 422", () => {
    expect(logisticsRoutes.pincodePlaces.permission).toBe(logisticsPermissions.areaRead);
    expect(logisticsErrors.LOGISTICS_SITE_PINCODE_STATE).toBe(422);
  });

  it('counts the pincodes to look at as a gap of a sub-district', () => {
    expect(AREA_GAPS.at(-1)).toBe('pincodesToLook');
    expect(messages(subDistrictAreaSchema, { ...SUB_DISTRICT, pincodesToLook: -1 })).toEqual([
      'pincodesToLook is 0 or more.',
    ]);
  });
});
