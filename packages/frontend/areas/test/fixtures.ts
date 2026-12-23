import {
  DEFAULT_DELIVERY_TERMS,
  DELIVERY_LEVELS,
  deliveryPromise,
  logisticsPermissions,
  type DeliveryArea,
  type DeliveryChange,
  type DeliveryLevel,
  type DeliverySettings,
  type DistrictArea,
  type Hub,
  type MyAreas,
  type PincodePlaces,
  type StateArea,
  type StatePincode,
  type SubDistrictArea,
} from '@beautinique/shared-contracts';

// Pune and its places, as the service answers: for the tests and the playground.

const { pincodeOverride, deliverySettingsChange, ...ofAdmin } = logisticsPermissions;
/**
 * An Admin's own rights on a sub-district; a wider role has the move outside the data too. Only
 * Master changes the delivery settings (D-538 rule 5).
 */
export const ADMIN_PERMISSIONS = [
  'identity.session.read',
  ...Object.values(ofAdmin).map((permission) => permission.name),
];
export const WIDE_PERMISSIONS = [...ADMIN_PERMISSIONS, pincodeOverride.name];
export const MASTER_PERMISSIONS = [...WIDE_PERMISSIONS, deliverySettingsChange.name];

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

const off = { on: false, changedAt: null, changedBy: null, closing: null };
const NOTHING_OPEN = { orders: 0, returns: 0 };

export const GOA: StateArea = {
  code: 30,
  name: 'Goa',
  switch: off,
  live: false,
  open: NOTHING_OPEN,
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
  open: NOTHING_OPEN,
  warehouse: false,
  subDistricts: 14,
  subDistrictsOn: 1,
  hubs: 1,
  waiting: 0,
  gaps: ['noWarehouse'],
};

export const area = (overrides: Partial<SubDistrictArea> = {}): SubDistrictArea => ({
  code: 4185,
  name: 'Haveli',
  districtCode: 490,
  switch: off,
  live: false,
  open: NOTHING_OPEN,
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

// --- Delivery (D-538) ------------------------------------------------------------------------------

/** A Tuesday, 11:30 am in India: before the cut-off of a working day. */
export const TUESDAY = new Date('2026-12-22T06:00:00.000Z');

const INDIA: DeliveryArea = { level: 'india', code: null, name: 'India' };
const DELIVERY_AREAS: readonly DeliveryArea[] = [
  INDIA,
  { level: 'state', code: 27, name: 'Maharashtra' },
  { level: 'district', code: 490, name: 'Pune' },
  { level: 'subDistrict', code: 4185, name: 'Haveli' },
];
const PUNE_FEE = { amount: 3_900, freeFrom: 29_900 };

const withPromise = (settings: DeliverySettings): DeliverySettings => {
  const { times, deliveryDays, closedDays, holidays } = settings;
  const promise = deliveryPromise(
    {
      times: times.value,
      deliveryDays: deliveryDays.value,
      closedDays: closedDays.value,
      holidays,
    },
    TUESDAY,
  );
  return {
    ...settings,
    promise:
      promise === null
        ? null
        : { deliveryDay: promise.deliveryDay, orderBefore: promise.orderBefore.toISOString() },
  };
};

/**
 * The delivery settings of India, Maharashtra, Pune or Haveli: India's first ones, Maharashtra's
 * own holiday, and a fee of Pune's own.
 */
export function deliveryOf(
  level: DeliveryLevel,
  overrides: Partial<DeliverySettings> = {},
): DeliverySettings {
  const at = DELIVERY_LEVELS.indexOf(level);
  const area = DELIVERY_AREAS[at] ?? INDIA;
  const [, state = INDIA, pune = INDIA] = DELIVERY_AREAS;
  const terms = DEFAULT_DELIVERY_TERMS;
  const ofIndia = <V>(value: V) => ({
    value,
    from: INDIA,
    above: at === 0 ? null : { value, from: INDIA },
  });
  const holiday = (from: DeliveryArea) => (one: DeliveryHoliday) => ({ ...one, from });
  return withPromise({
    area,
    above: DELIVERY_AREAS.slice(0, at),
    fee:
      at < 2
        ? ofIndia(terms.fee)
        : {
            value: PUNE_FEE,
            from: pune,
            above: at === 2 ? { value: terms.fee, from: INDIA } : { value: PUNE_FEE, from: pune },
          },
    times: ofIndia(terms.times),
    deliveryDays: ofIndia(terms.deliveryDays),
    closedDays: ofIndia([...terms.closedDays]),
    payOnDelivery: ofIndia(terms.payOnDelivery),
    holidays: [
      ...terms.holidays.map(holiday(INDIA)),
      ...(at === 0
        ? []
        : [holiday(state)({ name: 'Maharashtra Day', date: '2026-05-01', yearly: true })]),
    ].sort((one, two) => one.date.localeCompare(two.date)),
    promise: null,
    // Pune's fee was set the day before.
    version: level === 'district' ? 1 : 0,
    changedAt: level === 'district' ? '2026-12-21T06:00:00.000Z' : null,
    changedBy: level === 'district' ? OWNER_ID : null,
    below:
      at < 2 ? { total: 1, items: [{ area: pune, settings: ['fee'] }] } : { total: 0, items: [] },
    ...overrides,
  });
}
type DeliveryHoliday = Pick<DeliverySettings['holidays'][number], 'name' | 'date' | 'yearly'>;

/** The settings after a change, as the service answers it. */
export function afterChange(settings: DeliverySettings, change: DeliveryChange): DeliverySettings {
  const { area } = settings;
  const changed = {
    ...settings,
    version: settings.version + 1,
    changedAt: TUESDAY.toISOString(),
    changedBy: OWNER_ID,
  };
  if (change.setting === 'holidays') {
    return withPromise({
      ...changed,
      holidays: [
        ...settings.holidays.filter((one) => one.from.level !== area.level),
        ...change.value.map((one) => ({ ...one, from: area })),
      ].sort((one, two) => one.date.localeCompare(two.date)),
    });
  }
  const { above } = settings[change.setting];
  return withPromise({
    ...changed,
    [change.setting]:
      change.value === null
        ? { value: above?.value, from: above?.from, above }
        : { value: change.value, from: area, above },
  });
}
