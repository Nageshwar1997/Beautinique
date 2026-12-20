import { describe, expect, it } from 'vitest';

import {
  LOCATION_PART_MAX_BYTES,
  LOCATION_ROW_KINDS,
  locationDigest,
  locationFileSchema,
  locationPartSchema,
  LOGISTICS_ROUTES,
  logisticsAuditActions,
  logisticsErrors,
  logisticsPermissions,
  logisticsRoutes,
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

describe('the parts of a file (D-528 rule 2)', () => {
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

  it('answers with its own errors, and audits the import', () => {
    expect(logisticsErrors.LOGISTICS_IMPORT_RUNNING).toBe(409);
    expect(logisticsErrors.LOGISTICS_PART_OUT_OF_RANGE).toBe(422);
    expect([...logisticsAuditActions.actions.keys()]).toEqual(['logistics.location.imported']);
  });
});
