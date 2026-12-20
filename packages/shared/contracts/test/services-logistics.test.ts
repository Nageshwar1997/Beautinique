import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  LOCATION_PART_MAX_BYTES,
  LOCATION_PINCODE_SUB_DISTRICTS_MAX,
  LOCATION_ROW_KINDS,
  LOCATION_ROWS_MAX,
  locationDigest,
  locationFileSchema,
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
  type LocationFile,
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
  });
});
