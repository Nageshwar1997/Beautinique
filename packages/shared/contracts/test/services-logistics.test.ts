import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  LOCATION_ERRORS_SHOWN,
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
  PINCODE,
  splitLocationFile,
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

  it(`shows at most ${String(LOCATION_ERRORS_SHOWN)} errors, each { kind, key, message }`, () => {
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

describe('the routes of logistics (D-528)', () => {
  it('are Master’s only, each once', () => {
    expect(LOGISTICS_ROUTES).toEqual(Object.values(logisticsRoutes));
    for (const route of LOGISTICS_ROUTES) {
      expect(route.service).toBe('logistics');
      expect(route.apps).toEqual(['master']);
    }
    expect(new Set(LOGISTICS_ROUTES.map((route) => route.id)).size).toBe(LOGISTICS_ROUTES.length);
  });

  it('asks a fresh code only for the apply', () => {
    const fresh = LOGISTICS_ROUTES.filter((route) => route.stepUp).map((route) => route.id);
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
      LOGISTICS_ROUTES.map((route) => [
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
    expect([...logisticsAuditActions.actions.keys()]).toEqual(['logistics.location.imported']);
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
    expect(logisticsPermissions).toEqual({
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
