import {
  logisticsPermissions,
  type DistrictArea,
  type Hub,
  type MyAreas,
  type PincodePlaces,
  type StateArea,
  type StatePincode,
  type SubDistrictArea,
} from '@beautinique/shared-contracts';

// Pune and its places, as the service answers: for the tests and the playground.

const { pincodeOverride, ...ofAdmin } = logisticsPermissions;
/** An Admin's own rights on a sub-district; a wider role has the move outside the data too. */
export const ADMIN_PERMISSIONS = [
  'identity.session.read',
  ...Object.values(ofAdmin).map((permission) => permission.name),
];
export const WIDE_PERMISSIONS = [...ADMIN_PERMISSIONS, pincodeOverride.name];

/** A code given a moment ago: the step-up holds for the whole test. */
export const FRESH = '2099-01-01T00:00:00.000Z';
export const OWNER_ID = '6750a1b2c3d4e5f6a7b8c9d0';

export const HAVELI = {
  code: 4185,
  name: 'Haveli',
  district: { code: 490, name: 'Pune' },
  state: { code: 27, name: 'Maharashtra' },
};
export const MULSHI = { ...HAVELI, code: 4186, name: 'Mulshi' };
export const KARAD = {
  ...HAVELI,
  code: 4190,
  name: 'Karad',
  district: { code: 491, name: 'Satara' },
};
export const mineOf = (...subDistricts: MyAreas['subDistricts']): MyAreas => ({
  wide: false,
  subDistricts,
});
export const WIDE: MyAreas = { wide: true, subDistricts: [] };

const off = { on: false, changedAt: null, changedBy: null };

export const GOA: StateArea = {
  code: 30,
  name: 'Goa',
  switch: off,
  live: false,
  districts: 2,
  districtsOn: 0,
  gaps: ['noDistrictOn'],
};
export const MAHARASHTRA: StateArea = {
  ...GOA,
  code: 27,
  name: 'Maharashtra',
  districts: 36,
  districtsOn: 1,
};
export const PUNE: DistrictArea = {
  code: 490,
  name: 'Pune',
  stateCode: 27,
  switch: off,
  live: false,
  warehouse: false,
  subDistricts: 14,
  subDistrictsOn: 1,
  gaps: ['noWarehouse'],
};

export const area = (overrides: Partial<SubDistrictArea> = {}): SubDistrictArea => ({
  code: 4185,
  name: 'Haveli',
  districtCode: 490,
  switch: off,
  live: false,
  hub: true,
  short: [],
  pincodesToLook: 0,
  gaps: [],
  ...overrides,
});

export const districtPage = (...subDistricts: SubDistrictArea[]) => ({
  district: PUNE,
  state: { code: 27, name: 'Maharashtra', on: false, districtsOn: 0 },
  warehouse: null,
  subDistricts,
});

/** The answers of the walk from the states to Pune's two sub-districts. */
export const WALK = {
  myAreas: () => Promise.resolve(WIDE),
  areaStates: () => Promise.resolve({ items: [GOA, MAHARASHTRA] }),
  areaState: () => Promise.resolve({ state: MAHARASHTRA, districts: [PUNE] }),
  areaDistrict: () =>
    Promise.resolve(
      districtPage(
        area({ pincodesToLook: 12, gaps: ['pincodesToLook'] }),
        area({ code: 4186, name: 'Mulshi', hub: false, gaps: ['noHub'] }),
      ),
    ),
};

export const hub = (overrides: Partial<Hub> = {}): Hub => ({
  id: 'a'.repeat(24),
  subDistrictCode: 4185,
  name: 'Haveli hub',
  addressLines: ['Plot 4, Market Yard', 'Gultekdi'],
  pincode: '411037',
  phone: '02024260000',
  roster: [
    { role: 'hubManager', email: 'owner+hm@example.com' },
    { role: 'hubOperations', email: 'owner+ops@example.com' },
    { role: 'deliveryPartner', email: 'owner+dp1@example.com' },
    { role: 'deliveryPartner', email: 'owner+dp2@example.com' },
  ],
  short: [],
  updatedAt: '2026-12-21T06:00:00.000Z',
  updatedBy: 'b'.repeat(24),
  ...overrides,
});

export const pageOf = (subDistrict = area(), its: Hub | null = hub()) => ({
  subDistrict,
  district: HAVELI.district,
  state: HAVELI.state,
  hub: its,
});

const inData = (code: number, name: string, villages: number, live = false) => ({
  code,
  name,
  district: HAVELI.district,
  live,
  villages,
});

/** 412108, in Mulshi and Haveli: Mulshi's by the data, and it needs a look. */
export const pincode = (overrides: Partial<StatePincode> = {}): StatePincode => ({
  pincode: '412108',
  state: HAVELI.state,
  otherStates: [],
  subDistricts: [inData(4186, 'Mulshi', 9), inData(4185, 'Haveli', 1)],
  primary: { code: 4186, name: 'Mulshi', district: HAVELI.district, live: false },
  primaryBy: 'data',
  dataPrimary: 4186,
  review: true,
  movable: true,
  ...overrides,
});

export const only = pincode({
  pincode: '411001',
  subDistricts: [inData(4185, 'Haveli', 12)],
  primary: { code: 4185, name: 'Haveli', district: HAVELI.district, live: false },
  dataPrimary: 4185,
  review: false,
});

/** Where the master has a pincode: in these sub-districts, each with its district and state. */
export const placesOf = (
  code: string,
  ...subDistricts: MyAreas['subDistricts']
): PincodePlaces => ({
  pincode: code,
  known: subDistricts.length > 0,
  states: [...new Map(subDistricts.map((sub) => [sub.state.code, sub.state])).values()].map(
    (state) => ({
      state,
      subDistricts: subDistricts
        .filter((sub) => sub.state.code === state.code)
        .map((sub) => ({ code: sub.code, name: sub.name, district: sub.district })),
    }),
  ),
});
