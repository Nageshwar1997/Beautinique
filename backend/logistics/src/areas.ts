// The areas of logistics (TASK 10 §3.3, D-015, D-022, D-529): the switches of a state, a district and
// a sub-district with its hub, a district's main warehouse and a sub-district's hub with their
// staff rosters, and the one staff list of all. A switch goes on from the bottom: each checks only
// the level below it. A place is live when its own switch and every switch above it are on; live
// is never kept, it is worked out each time. Turned off, a place is "Closing" first (D-541 rule 5):
// off for new orders at once, and off for good by a timer, once its open orders are done. Every
// change writes its audit entry, and a switch's change its `logistics.area.changed` too, in the
// transaction of the change.
import {
  cancelTimer,
  onTimer,
  scheduleTimer,
  type Outbox,
  type TimerHandler,
} from '@beautinique/backend-events';
import {
  defineCollection,
  timeOf,
  withTransaction,
  type CollectionSpec,
} from '@beautinique/backend-mongo';
import { AppError, notFound, type Scope } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  AREA_CLOSING_MINUTES,
  AREA_LEVELS,
  areaChangedEvent,
  DEFAULT_STAFF_PLAN,
  HUB_STAFF_ROLES,
  logisticsErrors,
  STAFF_ROLE_LABELS,
  staffShortOf,
  WAREHOUSE_STAFF_ROLES,
  type AreaGap,
  type AreaLevel,
  type DistrictArea,
  type DistrictState,
  type Hub,
  type OpenWork,
  type PlaceRef,
  type StaffPlan,
  type StaffPlanPage,
  type StaffRole,
  type StateArea,
  type SubDistrictArea,
  type Warehouse,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';

import {
  DISTRICTS,
  STATES,
  SUB_DISTRICTS,
  type DistrictRecord,
  type StateRecord,
  type SubDistrictRecord,
} from './places.ts';
import {
  appendAudit,
  auditAction,
  SYSTEM_ACTOR,
  type AreaAsk,
  type AuditActionOf,
  type AuditEntry,
} from './audit-entry.ts';
import { nothingOpen, type OpenWorkReads } from './open-work.ts';
import { pincodesToLook, statesOfPincode } from './pincode-reads.ts';
import { assertSeen } from './seen.ts';
import {
  createStaffShort,
  type Short,
  type SiteLevel,
  type StaffShort,
  type ToldShort,
} from './staff-short.ts';
import { readWaiting, scheduleWaitlist } from './waitlist-store.ts';

export type { AreaAsk } from './audit-entry.ts';

export const AREA_SWITCHES = 'area_switches';
export const HUBS = 'hubs';
export const WAREHOUSES = 'warehouses';
export const STAFF_PLANS = 'staff_plans';

/**
 * A switch (D-015): `<level>:<code>`, with its place's state and, for a sub-district, its district,
 * so a state's switches are read at once. A place without one is off. The state's record also
 * counts the changes of its areas: the version of its `logistics.area.changed`, in order.
 */
export interface SwitchRecord {
  _id: string;
  level: AreaLevel;
  code: number;
  stateCode: number;
  /** A sub-district's district, a district's own code; null for a state. */
  districtCode: number | null;
  on: boolean;
  changedAt: Date | null;
  changedBy: string | null;
  /**
   * Turned off, and not off for good yet (D-541 rule 5): `on` is false for new orders, and the
   * timer takes this away from `offFrom` on, once nothing is open there.
   */
  closing?: { since: Date; offFrom: Date } | null;
  version?: number;
}

/** The timer that takes a closing area off for good; its ref is the switch's id. */
export const AREA_CLOSE_TIMER = 'logistics.area.close';
const CLOSING_MS = AREA_CLOSING_MINUTES * 60_000;
/** How often a closing area with orders or returns still open is looked at again. */
export const AREA_CLOSE_RETRY_MS = 15 * 60_000;

/** A seat of a roster (D-529 rule 2): a role and the email of who holds it. */
export interface Seat {
  role: StaffRole;
  email: string;
}

interface SiteRecord {
  _id: ObjectId;
  stateCode: number;
  districtCode: number;
  name: string;
  addressLines: string[];
  pincode: string;
  phone: string;
  roster: Seat[];
  /** A closed one is archived, never deleted: an old order may still name it. */
  archived: boolean;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string;
  /**
   * When its place's switch last went on. Written in that switch's transaction, so a save or an
   * archive of the site at the same moment conflicts with it and runs again after it.
   */
  lastOnAt?: Date;
  /** When it was last turned off, or went off for good: written for the same reason. */
  lastOffAt?: Date;
  /** What who answers for it was last told of its staff (D-549); none until it is first news. */
  told?: ToldShort;
}

/** A sub-district's hub (D-015: exactly one open at a time). */
export interface HubRecord extends SiteRecord {
  subDistrictCode: number;
}

/** A district's main warehouse (D-015: exactly one open at a time). */
export type WarehouseRecord = SiteRecord;

/** The one staff list (D-022), changed by Master; the start of D-123 until then. */
export interface StaffPlanRecord {
  _id: 'plan';
  hub: StaffPlan['hub'];
  warehouse: StaffPlan['warehouse'];
  changedAt: Date;
  changedBy: string;
}

const int = { bsonType: 'int', minimum: 1 };
const KEPT = {
  never: 'A few thousand at most, one for each place: the areas as they stand.',
};
const ACCOUNT_ID_ONLY = {
  none: 'A staff account id only, kept as the record of who changed an area.',
};

export const areaSwitchesCollection: CollectionSpec = defineCollection({
  name: AREA_SWITCHES,
  retention: 'ref',
  schema: {
    bsonType: 'object',
    required: ['level', 'code', 'stateCode', 'districtCode', 'on'],
    properties: {
      _id: { bsonType: 'string' },
      level: { enum: [...AREA_LEVELS] },
      code: int,
      stateCode: int,
      districtCode: { bsonType: ['int', 'null'], minimum: 1 },
      on: { bsonType: 'bool' },
      changedAt: { bsonType: ['date', 'null'] },
      changedBy: { bsonType: ['string', 'null'] },
      closing: {
        bsonType: ['object', 'null'],
        required: ['since', 'offFrom'],
        properties: { since: { bsonType: 'date' }, offFrom: { bsonType: 'date' } },
      },
      version: { bsonType: 'int', minimum: 0 },
    },
  },
  indexes: [
    // A state's switches, for its page and its event.
    { name: 'state_1_level_1', key: { stateCode: 1, level: 1 } },
    // The switches that are on, for the states' list and the staff list's live places.
    { name: 'on_1_level_1', key: { on: 1, level: 1 } },
  ],
  expiry: KEPT,
  accountDelete: ACCOUNT_ID_ONLY,
});

const siteSchema = (extra: Readonly<Record<string, unknown>>, required: readonly string[]) => ({
  bsonType: 'object',
  required: [
    'stateCode',
    'districtCode',
    'name',
    'addressLines',
    'pincode',
    'phone',
    'roster',
    'archived',
    ...required,
  ],
  properties: {
    stateCode: int,
    districtCode: int,
    name: { bsonType: 'string', minLength: 1, maxLength: 120 },
    addressLines: { bsonType: 'array', minItems: 1, maxItems: 3 },
    pincode: { bsonType: 'string', pattern: '^[1-9][0-9]{5}$' },
    phone: { bsonType: 'string', pattern: '^[0-9]{10,11}$' },
    roster: { bsonType: 'array' },
    archived: { bsonType: 'bool' },
    told: {
      bsonType: 'object',
      required: ['missing', 'version'],
      properties: {
        missing: { bsonType: ['object', 'null'] },
        version: { bsonType: 'int', minimum: 1 },
      },
    },
    ...extra,
  },
});

const ROSTER_KEPT = {
  none: 'A roster holds the emails of the staff list’s seats, not accounts: its Admin or Super Admin takes one off, and the real grants take a role’s place (D-529 rule 2).',
};

export const hubsCollection: CollectionSpec = defineCollection({
  name: HUBS,
  retention: 'ref',
  schema: siteSchema({ subDistrictCode: int }, ['subDistrictCode']),
  indexes: [
    // One open hub a sub-district (D-015).
    {
      name: 'subDistrict_1_open',
      key: { subDistrictCode: 1 },
      unique: true,
      partialFilterExpression: { archived: false },
    },
    // A district's hubs, for its Super Admin's page and its state's.
    { name: 'district_1', key: { districtCode: 1 } },
  ],
  expiry: { never: 'A hub stays, archived when it closes: an old order may still name it.' },
  accountDelete: ROSTER_KEPT,
});

export const warehousesCollection: CollectionSpec = defineCollection({
  name: WAREHOUSES,
  retention: 'ref',
  schema: siteSchema({}, []),
  indexes: [
    // One open main warehouse a district (D-015).
    {
      name: 'district_1_open',
      key: { districtCode: 1 },
      unique: true,
      partialFilterExpression: { archived: false },
    },
    // A state's warehouses, for Master's side sheet.
    { name: 'state_1', key: { stateCode: 1 } },
  ],
  expiry: {
    never: 'A warehouse stays, archived when it closes: an old order may still name it.',
  },
  accountDelete: ROSTER_KEPT,
});

export const staffPlansCollection: CollectionSpec = defineCollection({
  name: STAFF_PLANS,
  retention: 'ref',
  schema: {
    bsonType: 'object',
    required: ['hub', 'warehouse', 'changedAt', 'changedBy'],
    properties: {
      _id: { enum: ['plan'] },
      hub: { bsonType: 'object' },
      warehouse: { bsonType: 'object' },
      changedAt: { bsonType: 'date' },
      changedBy: { bsonType: 'string' },
    },
  },
  indexes: [],
  expiry: { never: 'One record: the staff list in force.' },
  accountDelete: ACCOUNT_ID_ONLY,
});

/** Where a place is, by the codes of its levels, as `authorize` takes it. */
export interface AreaOf {
  state: string;
  district?: string;
  subDistrict?: string;
}

/**
 * Checks that the actor reaches a place, from the route's `authorize`: it throws a 404 when not,
 * and gives the role of the grant that reaches it, for the audit entry (D-486).
 */
export type Reach = (area: AreaOf) => string;

export interface SwitchChange {
  on: boolean;
  reason: string;
}

export interface SiteInput {
  name: string;
  addressLines: string[];
  pincode: string;
  phone: string;
  roster: Seat[];
  /** The last change of the record that its form was opened with; `null` for one to set up. */
  seen?: string | null | undefined;
}

export interface StaffPlanInput {
  plan: StaffPlan;
  reason: string;
  /** The last change of the list that its form was opened with; `null` for the starting one. */
  seen?: string | null | undefined;
}

/** Who and what a change comes from, for its event. */
export interface ChangeFrom {
  actor: { type: 'account' | 'system'; id: string };
  cause: string;
}

/** A place that is in use: it has an open hub or warehouse, or its switch is on or closing. */
export interface PlaceInUse {
  level: AreaLevel;
  code: number;
}

export interface Areas {
  /** The states that the actor's scopes reach, by name. */
  states(scopes: readonly Scope[]): Promise<StateArea[]>;
  state(code: number, reach: Reach): Promise<{ state: StateArea; districts: DistrictArea[] }>;
  /** These districts as the pages show them, with how many wait in each, already counted. */
  districtsOf(
    codes: readonly number[],
    waiting: ReadonlyMap<number, number>,
  ): Promise<DistrictArea[]>;
  district(
    code: number,
    reach: Reach,
  ): Promise<{
    district: DistrictArea;
    state: DistrictState;
    warehouse: Warehouse | null;
    subDistricts: SubDistrictArea[];
  }>;
  subDistrict(
    code: number,
    reach: Reach,
  ): Promise<{
    subDistrict: SubDistrictArea;
    district: PlaceRef;
    state: PlaceRef;
    hub: Hub | null;
  }>;
  switchState(code: number, change: SwitchChange, reach: Reach, ask: AreaAsk): Promise<StateArea>;
  switchDistrict(
    code: number,
    change: SwitchChange,
    reach: Reach,
    ask: AreaAsk,
  ): Promise<DistrictArea>;
  switchSubDistrict(
    code: number,
    change: SwitchChange,
    reach: Reach,
    ask: AreaAsk,
  ): Promise<SubDistrictArea>;
  saveHub(code: number, input: SiteInput, reach: Reach, ask: AreaAsk): Promise<Hub>;
  archiveHub(code: number, id: string, reach: Reach, ask: AreaAsk): Promise<void>;
  saveWarehouse(code: number, input: SiteInput, reach: Reach, ask: AreaAsk): Promise<Warehouse>;
  archiveWarehouse(code: number, id: string, reach: Reach, ask: AreaAsk): Promise<void>;
  staffPlan(): Promise<StaffPlanPage>;
  /** The whole list is written over, so a form opened before another change is refused (`seen`). */
  changeStaffPlan(input: StaffPlanInput, ask: AreaAsk, role: string): Promise<StaffPlanPage>;
  /** The places in use, for an import's dry run: only the ones that were opened, so few. */
  inUse(): Promise<PlaceInUse[]>;
  /**
   * In the last transaction of an import: every switch, hub and warehouse is under the district and
   * the state that the master has its place in now. It turns nothing on or off.
   */
  followMaster(session: ClientSession, from: ChangeFrom): Promise<void>;
  /** Takes a closing area off for good, once its time is up and nothing is open there. */
  readonly closeTimer: TimerHandler;
  /** Who answers for a place short of staff is told (D-549): its timer, and its first look. */
  readonly staffShort: Pick<StaffShort, 'timer' | 'begin'>;
}

export interface AreasOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  openWork: OpenWorkReads;
}

const appError = (code: keyof typeof logisticsErrors, message: string): AppError =>
  new AppError({ status: logisticsErrors[code], code, message });

const retired = (what: string) =>
  appError(
    'LOGISTICS_PLACE_RETIRED',
    `This ${what} is not in the last location import, so it takes no new hub, warehouse or switch.`,
  );

const switchKey = (level: AreaLevel, code: number) => `${level}:${String(code)}`;

/** How many seats of each role a roster has: one person may hold more than one role (D-054). */
function countsOf<R extends StaffRole>(roles: readonly R[], roster: readonly Seat[]) {
  const counts = Object.fromEntries(roles.map((role) => [role, 0])) as Record<R, number>;
  for (const seat of roster) {
    if (seat.role in counts) counts[seat.role as R] += 1;
  }
  return counts;
}

/** Whether a hub's or a warehouse's record is what its form has. */
const sameSite = (site: SiteRecord, input: SiteInput): boolean =>
  site.name === input.name &&
  site.pincode === input.pincode &&
  site.phone === input.phone &&
  JSON.stringify(site.addressLines) === JSON.stringify(input.addressLines) &&
  JSON.stringify(site.roster.map(({ role, email }) => [role, email])) ===
    JSON.stringify(input.roster.map(({ role, email }) => [role, email]));

const samePlan = (one: StaffPlan, other: StaffPlan): boolean =>
  HUB_STAFF_ROLES.every((role) => one.hub[role] === other.hub[role]) &&
  WAREHOUSE_STAFF_ROLES.every((role) => one.warehouse[role] === other.warehouse[role]);

const shortText = (short: { role: StaffRole; has: number; asked: number }[]) =>
  short
    .map(({ role, has, asked }) => `${STAFF_ROLE_LABELS[role]} ${String(has)}/${String(asked)}`)
    .join(', ');

/** "12 pincodes need a look." (D-531 rule 7) */
const toLookText = (count: number) =>
  count === 1 ? '1 of its pincodes needs a look.' : `${String(count)} of its pincodes need a look.`;

/** What a switch lacks to go on, in words: the message of `LOGISTICS_AREA_NOT_READY`. */
function notReadyText(gaps: readonly AreaGap[], short: string, toLook = 0): string {
  const words: Record<AreaGap, string> = {
    retired: 'It is not in the last location import.',
    noHub: 'It has no hub yet.',
    hubStaffShort: `Its hub's staff list is short: ${short}.`,
    noWarehouse: 'It has no main warehouse yet.',
    warehouseStaffShort: `Its warehouse's staff list is short: ${short}.`,
    noSubDistrictOn: 'None of its sub-districts is on yet.',
    noDistrictOn: 'None of its districts is on yet.',
    pincodesToLook: toLookText(toLook),
  };
  return gaps.map((gap) => words[gap]).join(' ');
}

const switchView = (record: SwitchRecord | undefined) => ({
  on: record?.on ?? false,
  changedAt: record?.changedAt?.toISOString() ?? null,
  changedBy: record?.changedBy ?? null,
  closing:
    record?.closing == null
      ? null
      : {
          since: record.closing.since.toISOString(),
          offFrom: record.closing.offFrom.toISOString(),
        },
});

/** On, or not off for good yet: a place that still holds its hub, its warehouse and its state. */
const isHeld = (record: SwitchRecord | undefined | null): boolean =>
  record?.on === true || record?.closing != null;

const NO_OPEN_WORK: OpenWork = Object.freeze({ orders: 0, returns: 0 });

function siteView(record: SiteRecord) {
  return {
    id: record._id.toHexString(),
    name: record.name,
    addressLines: record.addressLines,
    pincode: record.pincode,
    phone: record.phone,
    updatedAt: record.updatedAt.toISOString(),
    updatedBy: record.updatedBy,
  };
}

/** What an audit entry says of a hub or a warehouse: the counts of its roster, never its people. */
function siteAudit<R extends StaffRole>(roles: readonly R[], record: SiteRecord | null) {
  if (record === null) return null;
  return {
    name: record.name,
    addressLines: record.addressLines,
    pincode: record.pincode,
    phone: record.phone,
    archived: record.archived,
    // Who holds a seat is only named as changed, never shown (D-486 rule 4).
    roster: record.roster,
    ...countsOf(roles, record.roster),
  };
}

export function createAreas({ client, db, clock, outbox, openWork }: AreasOptions): Areas {
  const states = db.collection<StateRecord>(STATES);
  const districts = db.collection<DistrictRecord>(DISTRICTS);
  const subDistricts = db.collection<SubDistrictRecord>(SUB_DISTRICTS);
  const switches = db.collection<SwitchRecord>(AREA_SWITCHES);
  const hubs = db.collection<HubRecord>(HUBS);
  const warehouses = db.collection<WarehouseRecord>(WAREHOUSES);
  const plans = db.collection<StaffPlanRecord>(STAFF_PLANS);
  const switched = auditAction('logistics.area.switched');
  const closed = auditAction('logistics.area.closed');
  const hubSaved = auditAction('logistics.hub.saved');
  const warehouseSaved = auditAction('logistics.warehouse.saved');
  const planChanged = auditAction('logistics.staffPlan.changed');

  /** The list in force: the starting one until it is first changed. */
  const planIn = (record: StaffPlanRecord | null): StaffPlan =>
    record === null
      ? { hub: { ...DEFAULT_STAFF_PLAN.hub }, warehouse: { ...DEFAULT_STAFF_PLAN.warehouse } }
      : { hub: record.hub, warehouse: record.warehouse };

  const planOf = async (session?: ClientSession): Promise<StaffPlan> =>
    planIn(await plans.findOne({ _id: 'plan' }, timeOf(session)));

  async function stateOf(code: number): Promise<StateRecord> {
    const record = await states.findOne({ _id: code }, timeOf());
    if (record === null) throw notFound();
    return record;
  }
  async function districtOf(code: number): Promise<DistrictRecord> {
    const record = await districts.findOne({ _id: code }, timeOf());
    if (record === null) throw notFound();
    return record;
  }
  async function subDistrictOf(code: number): Promise<SubDistrictRecord> {
    const record = await subDistricts.findOne({ _id: code }, timeOf());
    if (record === null) throw notFound();
    return record;
  }

  const areaOfDistrict = (place: DistrictRecord): AreaOf => ({
    state: String(place.stateCode),
    district: String(place._id),
  });
  const areaOfSubDistrict = (place: SubDistrictRecord): AreaOf => ({
    state: String(place.stateCode),
    district: String(place.districtCode),
    subDistrict: String(place._id),
  });

  /** The switches of these states, by key: one read for a page, its gaps and its event. */
  async function switchesOfStates(stateCodes: readonly number[], session?: ClientSession) {
    const list = await switches.find({ stateCode: { $in: stateCodes } }, timeOf(session)).toArray();
    return new Map(list.map((record) => [record._id, record]));
  }
  const switchesOfState = (stateCode: number, session?: ClientSession) =>
    switchesOfStates([stateCode], session);

  const onIn = (map: ReadonlyMap<string, SwitchRecord>, level: AreaLevel, code: number) =>
    map.get(switchKey(level, code))?.on ?? false;

  function hubGaps(hub: HubRecord | null, plan: StaffPlan) {
    if (hub === null) return { gaps: ['noHub'] as AreaGap[], short: [] };
    const short = staffShortOf(plan.hub, countsOf(HUB_STAFF_ROLES, hub.roster));
    return { gaps: short.length > 0 ? (['hubStaffShort'] as AreaGap[]) : [], short };
  }

  function warehouseGaps(warehouse: WarehouseRecord | null, plan: StaffPlan) {
    if (warehouse === null) return { gaps: ['noWarehouse'] as AreaGap[], short: [] };
    const short = staffShortOf(plan.warehouse, countsOf(WAREHOUSE_STAFF_ROLES, warehouse.roster));
    return { gaps: short.length > 0 ? (['warehouseStaffShort'] as AreaGap[]) : [], short };
  }

  const staffShort = createStaffShort({
    db,
    clock,
    outbox,
    switches,
    hubs,
    warehouses,
    planOf,
    shortOf: (level, site, plan): Short =>
      level === 'subDistrict'
        ? hubGaps(site as HubRecord, plan).short
        : warehouseGaps(site, plan).short,
  });

  const retiredGap = (place: { retired: boolean }): AreaGap[] => (place.retired ? ['retired'] : []);

  function subDistrictView(
    place: SubDistrictRecord,
    map: ReadonlyMap<string, SwitchRecord>,
    hub: HubRecord | null,
    plan: StaffPlan,
    toLook: number,
    open: OpenWork,
  ): SubDistrictArea {
    const record = map.get(switchKey('subDistrict', place._id));
    const on = record?.on ?? false;
    const { gaps, short } = hubGaps(hub, plan);
    return {
      code: place._id,
      name: place.name,
      districtCode: place.districtCode,
      switch: switchView(record),
      live: on && onIn(map, 'district', place.districtCode) && onIn(map, 'state', place.stateCode),
      open,
      hub: hub !== null,
      short,
      pincodesToLook: toLook,
      gaps: [
        ...retiredGap(place),
        ...gaps,
        ...(toLook > 0 ? (['pincodesToLook'] as AreaGap[]) : []),
      ],
    };
  }

  function districtView(
    place: DistrictRecord,
    map: ReadonlyMap<string, SwitchRecord>,
    warehouse: WarehouseRecord | null,
    counts: Pick<DistrictArea, 'subDistricts' | 'subDistrictsOn' | 'hubs' | 'waiting' | 'open'>,
    plan: StaffPlan,
  ): DistrictArea {
    const record = map.get(switchKey('district', place._id));
    const on = record?.on ?? false;
    return {
      code: place._id,
      name: place.name,
      stateCode: place.stateCode,
      switch: switchView(record),
      live: on && onIn(map, 'state', place.stateCode),
      warehouse: warehouse !== null,
      ...counts,
      gaps: [
        ...retiredGap(place),
        ...warehouseGaps(warehouse, plan).gaps,
        ...(counts.subDistrictsOn === 0 ? (['noSubDistrictOn'] as AreaGap[]) : []),
      ],
    };
  }

  function stateView(
    place: StateRecord,
    record: SwitchRecord | undefined,
    counts: Pick<StateArea, 'districts' | 'districtsOn' | 'open'>,
  ): StateArea {
    const on = record?.on ?? false;
    return {
      code: place._id,
      name: place.name,
      switch: switchView(record),
      // Nothing is above a state: it is live when its switch is on.
      live: on,
      ...counts,
      gaps: [
        ...retiredGap(place),
        ...(counts.districtsOn === 0 ? (['noDistrictOn'] as AreaGap[]) : []),
      ],
    };
  }

  /** How many places of a kind each parent has. */
  async function countBy(
    collection: typeof districts | typeof subDistricts | typeof hubs,
    parent: 'stateCode' | 'districtCode',
    match: Record<string, unknown>,
  ): Promise<Map<number, number>> {
    const rows = await collection
      .aggregate<{ _id: number; count: number }>(
        [{ $match: match }, { $group: { _id: `$${parent}`, count: { $sum: 1 } } }],
        timeOf(),
      )
      .toArray();
    return new Map(rows.map((row) => [row._id, row.count]));
  }

  const onCountBy = (
    list: Iterable<SwitchRecord>,
    level: AreaLevel,
    parent: 'stateCode' | 'districtCode',
  ) => {
    const counts = new Map<number, number>();
    for (const record of list) {
      if (record.level !== level || !record.on) continue;
      const key = record[parent];
      if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  };

  // --- Reads -----------------------------------------------------------------------------------

  async function stateArea(place: StateRecord): Promise<StateArea> {
    const code = place._id;
    const [map, count, open] = await Promise.all([
      switchesOfState(code),
      districts.countDocuments({ stateCode: code, retired: false }, timeOf()),
      openWork.of('state', [code]),
    ]);
    return stateView(place, map.get(switchKey('state', code)), {
      districts: count,
      districtsOn: onCountBy(map.values(), 'district', 'stateCode').get(code) ?? 0,
      open: open.get(code) ?? NO_OPEN_WORK,
    });
  }

  /** How many wait in each district of these states (D-541 rule 7), each person once in each. */
  async function waitingIn(stateCodes: readonly number[]): Promise<Map<number, number>> {
    const waiting = await readWaiting(db, clock.now(), stateCodes);
    return new Map(
      [...waiting.countBy((one) => one.districtCode)].map(([code, count]) => [code, count.people]),
    );
  }

  /** Districts as the pages show them: one read of each kind, whatever their number. */
  async function districtViews(
    places: readonly DistrictRecord[],
    counted?: ReadonlyMap<number, number>,
  ) {
    const codes = places.map((place) => place._id);
    const stateCodes = [...new Set(places.map((place) => place.stateCode))];
    const here = { districtCode: { $in: codes } };
    const [map, sites, plan, subCounts, hubCounts, open, waiting] = await Promise.all([
      switchesOfStates(stateCodes),
      warehouses.find({ ...here, archived: false }, timeOf()).toArray(),
      planOf(),
      countBy(subDistricts, 'districtCode', { ...here, retired: false }),
      countBy(hubs, 'districtCode', { ...here, archived: false }),
      openWork.of('district', codes),
      counted ?? waitingIn(stateCodes),
    ]);
    const subOn = onCountBy(map.values(), 'subDistrict', 'districtCode');
    const byDistrict = new Map(sites.map((record) => [record.districtCode, record]));
    return {
      map,
      plan,
      warehouseOf: (code: number) => byDistrict.get(code) ?? null,
      views: places.map((place) =>
        districtView(
          place,
          map,
          byDistrict.get(place._id) ?? null,
          {
            open: open.get(place._id) ?? NO_OPEN_WORK,
            subDistricts: subCounts.get(place._id) ?? 0,
            subDistrictsOn: subOn.get(place._id) ?? 0,
            hubs: hubCounts.get(place._id) ?? 0,
            waiting: waiting.get(place._id) ?? 0,
          },
          plan,
        ),
      ),
    };
  }

  async function districtArea(place: DistrictRecord) {
    const { map, plan, warehouseOf, views } = await districtViews([place]);
    return { view: views[0] as DistrictArea, map, warehouse: warehouseOf(place._id), plan };
  }

  async function subDistrictArea(place: SubDistrictRecord) {
    const [map, hub, plan, toLook, open] = await Promise.all([
      switchesOfState(place.stateCode),
      hubs.findOne({ subDistrictCode: place._id, archived: false }, timeOf()),
      planOf(),
      pincodesToLook(db, [place]),
      openWork.of('subDistrict', [place._id]),
    ]);
    return {
      view: subDistrictView(
        place,
        map,
        hub,
        plan,
        toLook.get(place._id) ?? 0,
        open.get(place._id) ?? NO_OPEN_WORK,
      ),
      hub,
      plan,
    };
  }

  function hubView(hub: HubRecord, plan: StaffPlan): Hub {
    return {
      ...siteView(hub),
      subDistrictCode: hub.subDistrictCode,
      roster: hub.roster as Hub['roster'],
      short: staffShortOf(plan.hub, countsOf(HUB_STAFF_ROLES, hub.roster)),
    };
  }

  function warehouseView(warehouse: WarehouseRecord, plan: StaffPlan): Warehouse {
    return {
      ...siteView(warehouse),
      districtCode: warehouse.districtCode,
      roster: warehouse.roster as Warehouse['roster'],
      short: staffShortOf(plan.warehouse, countsOf(WAREHOUSE_STAFF_ROLES, warehouse.roster)),
    };
  }

  // --- Changes ---------------------------------------------------------------------------------

  /** A change's audit entry, in its transaction. */
  async function audit(session: ClientSession, action: AuditActionOf, entry: AuditEntry) {
    await appendAudit(outbox, db, session, action, entry);
  }

  /**
   * Tells commerce's copy which sub-districts of the state are on, and which of them are live now
   * (§2.4 rule 3). The state's record counts its changes: the event's version, in order.
   */
  async function areaChanged(
    session: ClientSession,
    change: { level: AreaLevel; code: number; on: boolean; stateCode: number },
    from: ChangeFrom,
  ) {
    const counted = await switches.findOneAndUpdate(
      { _id: switchKey('state', change.stateCode) },
      {
        $inc: { version: 1 },
        $setOnInsert: {
          level: 'state',
          code: change.stateCode,
          stateCode: change.stateCode,
          districtCode: null,
          on: false,
          changedAt: null,
          changedBy: null,
        },
      },
      { upsert: true, returnDocument: 'after', session },
    );
    const map = await switchesOfState(change.stateCode, session);
    const stateOn = onIn(map, 'state', change.stateCode);
    const live: number[] = [];
    const notLive: number[] = [];
    for (const record of map.values()) {
      if (record.level !== 'subDistrict' || !record.on) continue;
      const isLive =
        stateOn && record.districtCode !== null && onIn(map, 'district', record.districtCode);
      (isLive ? live : notLive).push(record.code);
    }
    const byCode = (a: number, b: number) => a - b;
    await outbox.append(db, session, areaChangedEvent, {
      aggregate: {
        type: 'state',
        id: String(change.stateCode),
        version: counted?.version ?? 1,
      },
      actor: from.actor,
      correlationId: from.cause,
      causationId: from.cause,
      data: { ...change, live: live.sort(byCode), notLive: notLive.sort(byCode) },
    });
  }

  async function setSwitch(
    session: ClientSession,
    place: { level: AreaLevel; code: number; stateCode: number; districtCode: number | null },
    to: Required<Pick<SwitchRecord, 'on' | 'changedAt' | 'changedBy' | 'closing'>>,
  ) {
    await switches.updateOne(
      { _id: switchKey(place.level, place.code) },
      {
        $set: {
          level: place.level,
          code: place.code,
          stateCode: place.stateCode,
          districtCode: place.districtCode,
          ...to,
        },
      },
      { upsert: true, session },
    );
  }

  /**
   * The switches, the hubs and the warehouses keep their place's district and state, and an import
   * may give the place others. All are compared with the master and not with the import's plan, so
   * a second run of the job does what the first did not, and a run with nothing moved writes
   * nothing. Each state with a moved switch that is on, the one it left and the one it came to,
   * tells commerce once which of its sub-districts are on, and which of them are live now.
   */
  async function followMaster(session: ClientSession, from: ChangeFrom): Promise<void> {
    // Nothing is above a state, so its own switch never moves.
    const switchRecords = await switches.find({ level: { $ne: 'state' } }, { session }).toArray();
    const hubRecords = await hubs.find({}, { session }).toArray();
    const warehouseRecords = await warehouses.find({}, { session }).toArray();
    const codesOf = (level: AreaLevel) =>
      switchRecords.filter((record) => record.level === level).map((record) => record.code);
    const districtCodes = [
      ...codesOf('district'),
      ...warehouseRecords.map((site) => site.districtCode),
    ];
    const subDistrictCodes = [
      ...codesOf('subDistrict'),
      ...hubRecords.map((hub) => hub.subDistrictCode),
    ];
    const above = new Map<string, { districtCode: number; stateCode: number }>();
    for (const { _id: code, stateCode } of await districts
      .find({ _id: { $in: districtCodes } }, { session })
      .toArray()) {
      above.set(switchKey('district', code), { districtCode: code, stateCode });
    }
    for (const { _id: code, districtCode, stateCode } of await subDistricts
      .find({ _id: { $in: subDistrictCodes } }, { session })
      .toArray()) {
      above.set(switchKey('subDistrict', code), { districtCode, stateCode });
    }
    /** Puts the records whose place has moved under its district and state of now. */
    const follow = async <
      R extends { _id: string | ObjectId; stateCode: number; districtCode: number | null },
    >(
      collection: string,
      records: readonly R[],
      placeOf: (record: R) => string,
    ) => {
      const moved = records.flatMap((record) => {
        const now = above.get(placeOf(record));
        return now === undefined ||
          (now.stateCode === record.stateCode && now.districtCode === record.districtCode)
          ? []
          : [{ record, now }];
      });
      if (moved.length > 0) {
        await db.collection<{ _id: string | ObjectId }>(collection).bulkWrite(
          moved.map(({ record, now }) => ({
            updateOne: { filter: { _id: record._id }, update: { $set: { ...now } } },
          })),
          { session },
        );
      }
      return moved;
    };
    const movedSwitches = await follow(AREA_SWITCHES, switchRecords, (record) => record._id);
    const movedHubs = await follow(HUBS, hubRecords, (hub) =>
      switchKey('subDistrict', hub.subDistrictCode),
    );
    const movedWarehouses = await follow(WAREHOUSES, warehouseRecords, (site) =>
      switchKey('district', site.districtCode),
    );
    // Other people answer for a place in another district or state: news that is open is theirs now.
    for (const { record, now } of movedHubs) {
      await staffShort.moved(session, 'subDistrict', { ...record, ...now }, from);
    }
    for (const { record, now } of movedWarehouses) {
      await staffShort.moved(session, 'district', { ...record, ...now }, from);
    }

    const touched = new Set(
      movedSwitches
        .filter(({ record }) => record.on)
        .flatMap(({ record, now }) => [record.stateCode, now.stateCode]),
    );
    for (const stateCode of [...touched].sort((a, b) => a - b)) {
      const state = await switches.findOne({ _id: switchKey('state', stateCode) }, { session });
      await areaChanged(
        session,
        { level: 'state', code: stateCode, on: state?.on ?? false, stateCode },
        from,
      );
    }
  }

  async function inUse(): Promise<PlaceInUse[]> {
    const [held, openHubs, openWarehouses] = await Promise.all([
      switches.find({ $or: [{ on: true }, { closing: { $ne: null } }] }).toArray(),
      hubs.find({ archived: false }).toArray(),
      warehouses.find({ archived: false }).toArray(),
    ]);
    const places = new Map<string, PlaceInUse>();
    const add = (level: AreaLevel, code: number) => {
      places.set(switchKey(level, code), { level, code });
    };
    for (const { level, code } of held) add(level, code);
    for (const { subDistrictCode } of openHubs) add('subDistrict', subDistrictCode);
    for (const { districtCode } of openWarehouses) add('district', districtCode);
    return [...places.values()];
  }

  const targetOf = (place: { level: AreaLevel; code: number }) => ({
    target: {
      type: place.level === 'subDistrict' ? 'sub_district' : place.level,
      id: String(place.code),
    },
    scope: { type: place.level, id: String(place.code) },
  });

  /** What an audit entry says of a switch, as it stands. */
  const switchAudit = (record: Pick<SwitchRecord, 'on' | 'closing'> | null) => ({
    on: record?.on ?? false,
    closing: record?.closing != null,
  });

  /**
   * Marks the hub or warehouse a switch going on reads: a save or an archive of it in the same
   * moment then conflicts with this transaction, and one of them runs again on what the other did.
   */
  async function markOn(
    collection: typeof hubs | typeof warehouses,
    id: ObjectId,
    session: ClientSession,
  ): Promise<void> {
    await (collection as typeof warehouses).updateOne(
      { _id: id },
      { $set: { lastOnAt: clock.now() } },
      { session },
    );
  }

  /**
   * What a place lacks to go on: only the level below it (D-529 rule 1). It marks the site it
   * reads (markOn), so a site changed at the same moment is never missed.
   */
  async function readiness(
    session: ClientSession,
    place: { level: AreaLevel; code: number; stateCode: number },
  ): Promise<{ gaps: AreaGap[]; short: string; toLook?: number }> {
    const plan = await planOf(session);
    if (place.level === 'subDistrict') {
      const hub = await hubs.findOne({ subDistrictCode: place.code, archived: false }, { session });
      if (hub !== null) await markOn(hubs, hub._id, session);
      const { gaps, short } = hubGaps(hub, plan);
      // Every pincode of its data looked at first (D-531 rule 7).
      const toLook =
        (await pincodesToLook(db, [{ _id: place.code, stateCode: place.stateCode }], session)).get(
          place.code,
        ) ?? 0;
      return {
        gaps: [...gaps, ...(toLook > 0 ? (['pincodesToLook'] as AreaGap[]) : [])],
        short: shortText(short),
        toLook,
      };
    }
    const map = await switchesOfState(place.stateCode, session);
    if (place.level === 'district') {
      const warehouse = await warehouses.findOne(
        { districtCode: place.code, archived: false },
        { session },
      );
      if (warehouse !== null) await markOn(warehouses, warehouse._id, session);
      const { gaps, short } = warehouseGaps(warehouse, plan);
      const anyOn =
        (onCountBy(map.values(), 'subDistrict', 'districtCode').get(place.code) ?? 0) > 0;
      return {
        gaps: [...gaps, ...(anyOn ? [] : (['noSubDistrictOn'] as AreaGap[]))],
        short: shortText(short),
      };
    }
    const anyOn = (onCountBy(map.values(), 'district', 'stateCode').get(place.code) ?? 0) > 0;
    return { gaps: anyOn ? [] : ['noDistrictOn'], short: '' };
  }

  /**
   * Turns a switch on or off in one transaction: its readiness when it goes on, the switch, its
   * audit entry and its event. The same state twice changes nothing and writes nothing. Turned
   * off, it is closing, and a timer takes it off for good (D-541 rule 5); turned on while closing,
   * it is kept open: it goes on as it was, so its readiness is not asked again (D-022).
   */
  async function turn(
    place: {
      level: AreaLevel;
      code: number;
      stateCode: number;
      districtCode: number | null;
      retired: boolean;
      what: string;
    },
    change: SwitchChange,
    role: string,
    ask: AreaAsk,
  ): Promise<void> {
    await withTransaction(
      client,
      async (session) => {
        const current = await switches.findOne(
          { _id: switchKey(place.level, place.code) },
          { session },
        );
        const was = current?.on ?? false;
        if (was === change.on) return;
        const keptOpen = change.on && current?.closing != null;
        if (change.on && !keptOpen) {
          if (place.retired) throw retired(place.what);
          const { gaps, short, toLook } = await readiness(session, place);
          if (gaps.length > 0) {
            throw appError(
              'LOGISTICS_AREA_NOT_READY',
              `This ${place.what} cannot be turned on yet. ${notReadyText(gaps, short, toLook)}`,
            );
          }
        }
        const now = clock.now();
        const by = {
          actor: { type: 'account', id: ask.actor.accountId },
          cause: ask.requestId,
        } as const;
        const to = {
          on: change.on,
          changedAt: now,
          changedBy: ask.actor.accountId,
          closing: change.on ? null : { since: now, offFrom: new Date(now.getTime() + CLOSING_MS) },
        };
        await setSwitch(session, place, to);
        const timer = { kind: AREA_CLOSE_TIMER, ref: switchKey(place.level, place.code) };
        if (to.closing !== null) {
          await scheduleTimer(db, { ...timer, dueAt: to.closing.offFrom }, { session });
          // Nothing is asked of its staff from now on, so no email says that it stays on (D-549 rule 1).
          if (place.level !== 'state') {
            await staffShort.off(session, place.level, place.code, by);
          }
        } else {
          if (keptOpen) {
            await cancelTimer(db, timer, { session });
            if (place.level !== 'state') {
              await staffShort.keptOpen(session, place.level, place.code);
            }
          }
          // Its pincodes may be served now: whoever waits is told once that has held (D-541 rule 3).
          await scheduleWaitlist(db, session, { stateCode: place.stateCode, by: timer.ref }, now);
        }
        await audit(session, switched, {
          ask,
          role,
          ...targetOf(place),
          before: switchAudit(current),
          after: switchAudit(to),
          reason: change.reason,
        });
        await areaChanged(
          session,
          { level: place.level, code: place.code, on: change.on, stateCode: place.stateCode },
          by,
        );
      },
      { clock },
    );
  }

  /**
   * Takes a closing area off for good (D-541 rule 5): from its time on, once no order or return is
   * open there; until then it is looked at again. As the last district of a state that is on goes
   * off, its state goes off too (D-015): no order can be open in it any more.
   */
  const closeTimer = onTimer(AREA_CLOSE_TIMER, async (due, { session }) => {
    const record = await switches.findOne({ _id: due.ref }, { session });
    // Kept open meanwhile, or off already.
    if (record?.closing == null) return;
    const now = clock.now();
    const lookAgain = (at: Date) =>
      scheduleTimer(db, { kind: AREA_CLOSE_TIMER, ref: due.ref, dueAt: at }, { session });
    if (now < record.closing.offFrom) {
      await lookAgain(record.closing.offFrom);
      return;
    }
    const open = await openWork.of(record.level, [record.code], session);
    if (!nothingOpen(open.get(record.code))) {
      await lookAgain(new Date(now.getTime() + AREA_CLOSE_RETRY_MS));
      return;
    }
    const cause = `timer-${due._id.toHexString()}`;
    // Who turned it off stays its last change's person; the time is when it went off.
    const off = { on: false, changedAt: now, changedBy: record.changedBy, closing: null };
    await setSwitch(session, record, off);
    await audit(session, closed, {
      ask: null,
      cause,
      ...targetOf(record),
      before: switchAudit(record),
      after: switchAudit(off),
      reason: null,
    });
    // Told in the very moment it was turned off, there may be news yet.
    if (record.level !== 'state') {
      await staffShort.off(session, record.level, record.code, { actor: SYSTEM_ACTOR, cause });
    }
    if (record.level !== 'district') return;
    const map = await switchesOfState(record.stateCode, session);
    const state = map.get(switchKey('state', record.stateCode));
    if (state?.on !== true) return;
    for (const one of map.values()) if (one.level === 'district' && isHeld(one)) return;
    await setSwitch(session, state, off);
    await audit(session, closed, {
      ask: null,
      cause,
      ...targetOf(state),
      before: switchAudit(state),
      after: switchAudit(off),
      reason: 'Its last district that was on went off.',
    });
    await areaChanged(
      session,
      { level: 'state', code: state.code, on: false, stateCode: state.code },
      { actor: SYSTEM_ACTOR, cause },
    );
  });

  /**
   * A hub's or a warehouse's address is in its own state (D-537 rule 5): its GST is that state's
   * (D-036). A pincode the master does not have, or has in another district, is only a warning of
   * the form, so it saves.
   */
  async function sitePincodeInState(
    what: 'hub' | 'warehouse',
    pincode: string,
    stateCode: number,
  ): Promise<void> {
    const codes = await statesOfPincode(db, pincode);
    if (codes === null || codes.includes(stateCode)) return;
    const names = new Map(
      (
        await states
          .find({ _id: { $in: [stateCode, ...codes] } }, { projection: { name: 1 }, ...timeOf() })
          .toArray()
      ).map((record) => [record._id, record.name]),
    );
    const nameOf = (code: number) => names.get(code) ?? 'another state';
    throw new AppError({
      status: logisticsErrors.LOGISTICS_SITE_PINCODE_STATE,
      code: 'LOGISTICS_SITE_PINCODE_STATE',
      message: `The pincode of this ${what} is in another state.`,
      details: {
        issues: [
          {
            path: 'pincode',
            message: `This pincode is in ${codes.map(nameOf).join(' and ')}, not in ${nameOf(stateCode)}.`,
          },
        ],
      },
    });
  }

  /**
   * Makes or changes the open hub of a sub-district, or the main warehouse of a district. The whole
   * record is written over, so a form opened before someone else's change is refused (`seen`).
   */
  async function saveSite<R extends HubRecord | WarehouseRecord>(
    collection: typeof hubs | typeof warehouses,
    filter: Record<string, number | boolean>,
    fields: Omit<
      R,
      '_id' | 'roster' | 'archived' | 'createdAt' | 'updatedAt' | 'updatedBy' | keyof SiteInput
    >,
    input: SiteInput,
    roles: readonly StaffRole[],
    log: {
      action: ReturnType<typeof auditAction>;
      type: 'hub' | 'warehouse';
      scope: { type: SiteLevel; id: string };
    },
    role: string,
    ask: AreaAsk,
  ): Promise<SiteRecord> {
    return withTransaction(
      client,
      async (session) => {
        const now = clock.now();
        const before = await collection.findOne(filter, { session });
        // The same values again, as after an answer that was lost, change nothing.
        if (before !== null && sameSite(before, input)) return before;
        assertSeen(input.seen, before?.updatedAt ?? null, log.type);
        const changes = {
          name: input.name,
          addressLines: input.addressLines,
          pincode: input.pincode,
          phone: input.phone,
          roster: input.roster,
          updatedAt: now,
          updatedBy: ask.actor.accountId,
        };
        let after: SiteRecord;
        if (before === null) {
          after = {
            _id: new ObjectId(),
            ...(fields as unknown as { stateCode: number; districtCode: number }),
            ...changes,
            archived: false,
            createdAt: now,
          };
          await (collection as typeof warehouses).insertOne(after, { session });
        } else {
          after = { ...before, ...changes };
          await collection.updateOne({ _id: before._id }, { $set: changes }, { session });
        }
        await audit(session, log.action, {
          ask,
          role,
          target: { type: log.type, id: after._id.toHexString() },
          scope: log.scope,
          before: siteAudit(roles, before),
          after: siteAudit(roles, after),
          reason: null,
        });
        await staffShort.saved(
          session,
          { level: log.scope.type, before, after },
          { actor: { type: 'account', id: ask.actor.accountId }, cause: ask.requestId },
        );
        return after;
      },
      { clock },
    );
  }

  /**
   * Archives the one site it is asked of, by its id: another one that has the place by now is not what
   * the person said yes to, and an archive cannot be taken back.
   */
  async function archiveSite(
    collection: typeof hubs | typeof warehouses,
    filter: { _id: ObjectId; archived: false; [place: string]: unknown },
    switchOf: { level: AreaLevel; code: number; what: string },
    roles: readonly StaffRole[],
    log: {
      action: ReturnType<typeof auditAction>;
      type: 'hub' | 'warehouse';
      scope: { type: AreaLevel; id: string };
    },
    role: string,
    ask: AreaAsk,
  ): Promise<void> {
    await withTransaction(
      client,
      async (session) => {
        // Before the switch: the place may be on with another one by now, and this one archived.
        const before = await collection.findOne(filter, { session });
        if (before === null) throw notFound();
        const current = await switches.findOne(
          { _id: switchKey(switchOf.level, switchOf.code) },
          { session },
        );
        if (isHeld(current)) {
          throw appError(
            'LOGISTICS_AREA_SWITCH_ON',
            current?.on === true
              ? `Turn the ${switchOf.what}'s switch off before its ${log.type} is archived.`
              : `The ${switchOf.what} is still closing. Its ${log.type} can be archived once it is off.`,
          );
        }
        const now = clock.now();
        const after = { ...before, archived: true, updatedAt: now, updatedBy: ask.actor.accountId };
        await collection.updateOne(
          { _id: before._id },
          { $set: { archived: true, updatedAt: now, updatedBy: ask.actor.accountId } },
          { session },
        );
        await audit(session, log.action, {
          ask,
          role,
          target: { type: log.type, id: before._id.toHexString() },
          scope: log.scope,
          before: siteAudit(roles, before),
          after: siteAudit(roles, after),
          reason: null,
        });
      },
      { clock },
    );
  }

  async function staffPlanPage(): Promise<StaffPlanPage> {
    const [record, on] = await Promise.all([
      plans.findOne({ _id: 'plan' }, timeOf()),
      switches.find({ on: true }, timeOf()).toArray(),
    ]);
    const statesOn = new Set<number>();
    for (const one of on) if (one.level === 'state') statesOn.add(one.code);
    const liveDistricts = new Set<number>();
    for (const one of on) {
      if (one.level === 'district' && statesOn.has(one.stateCode)) liveDistricts.add(one.code);
    }
    const liveSubDistricts: number[] = [];
    for (const one of on) {
      if (
        one.level === 'subDistrict' &&
        one.districtCode !== null &&
        liveDistricts.has(one.districtCode)
      ) {
        liveSubDistricts.push(one.code);
      }
    }
    const [liveHubs, liveWarehouses] = await Promise.all([
      hubs
        .find({ subDistrictCode: { $in: liveSubDistricts }, archived: false }, timeOf())
        .sort({ subDistrictCode: 1 })
        .toArray(),
      warehouses
        .find({ districtCode: { $in: [...liveDistricts] }, archived: false }, timeOf())
        .sort({ districtCode: 1 })
        .toArray(),
    ]);
    return {
      plan: planIn(record),
      changedAt: record?.changedAt.toISOString() ?? null,
      changedBy: record?.changedBy ?? null,
      liveHubs: liveHubs.map((hub) => ({
        subDistrictCode: hub.subDistrictCode,
        name: hub.name,
        has: countsOf(HUB_STAFF_ROLES, hub.roster),
      })),
      liveWarehouses: liveWarehouses.map((warehouse) => ({
        districtCode: warehouse.districtCode,
        name: warehouse.name,
        has: countsOf(WAREHOUSE_STAFF_ROLES, warehouse.roster),
      })),
    };
  }

  return {
    async states(scopes) {
      const all = scopes.some((scope) => scope.type === 'global' || scope.type === 'national');
      const reached = new Set(
        scopes.filter((scope) => scope.type === 'state').map((scope) => Number(scope.id)),
      );
      const [list, districtCounts, stateSwitches, districtsOn] = await Promise.all([
        states
          .find(all ? {} : { _id: { $in: [...reached] } }, timeOf())
          .sort({ name: 1 })
          .toArray(),
        countBy(districts, 'stateCode', { retired: false }),
        switches.find({ level: 'state' }, timeOf()).toArray(),
        switches.find({ on: true, level: 'district' }, timeOf()).toArray(),
      ]);
      const byKey = new Map(stateSwitches.map((record) => [record._id, record]));
      const onCounts = onCountBy(districtsOn, 'district', 'stateCode');
      const shown = list.filter(
        (place) => !place.retired || isHeld(byKey.get(switchKey('state', place._id))),
      );
      const open = await openWork.of(
        'state',
        shown.map((place) => place._id),
      );
      return shown.map((place) =>
        stateView(place, byKey.get(switchKey('state', place._id)), {
          districts: districtCounts.get(place._id) ?? 0,
          districtsOn: onCounts.get(place._id) ?? 0,
          open: open.get(place._id) ?? NO_OPEN_WORK,
        }),
      );
    },

    async state(code, reach) {
      const place = await stateOf(code);
      reach({ state: String(code) });
      const list = await districts.find({ stateCode: code }, timeOf()).sort({ name: 1 }).toArray();
      const [state, { views, map }] = await Promise.all([stateArea(place), districtViews(list)]);
      const retiredCodes = new Set(list.filter((one) => one.retired).map((one) => one._id));
      return {
        state,
        // One the last import has not is shown only while it is on, or closing.
        districts: views.filter(
          (view) =>
            !retiredCodes.has(view.code) || isHeld(map.get(switchKey('district', view.code))),
        ),
      };
    },

    async districtsOf(codes, waiting) {
      const list = await districts.find({ _id: { $in: [...codes] } }, timeOf()).toArray();
      return (await districtViews(list, waiting)).views;
    },

    async district(code, reach) {
      const place = await districtOf(code);
      reach(areaOfDistrict(place));
      const { view, map, warehouse, plan } = await districtArea(place);
      const [list, districtHubs, state] = await Promise.all([
        subDistricts.find({ districtCode: code }, timeOf()).sort({ name: 1 }).toArray(),
        hubs.find({ districtCode: code, archived: false }, timeOf()).toArray(),
        stateOf(place.stateCode),
      ]);
      const byCode = new Map(districtHubs.map((hub) => [hub.subDistrictCode, hub]));
      const [toLook, open] = await Promise.all([
        pincodesToLook(db, list),
        openWork.of(
          'subDistrict',
          list.map((sub) => sub._id),
        ),
      ]);
      return {
        district: view,
        state: {
          code: state._id,
          name: state.name,
          on: onIn(map, 'state', state._id),
          districtsOn: onCountBy(map.values(), 'district', 'stateCode').get(state._id) ?? 0,
        },
        warehouse: warehouse === null ? null : warehouseView(warehouse, plan),
        subDistricts: list
          .filter((sub) => !sub.retired || isHeld(map.get(switchKey('subDistrict', sub._id))))
          .map((sub) =>
            subDistrictView(
              sub,
              map,
              byCode.get(sub._id) ?? null,
              plan,
              toLook.get(sub._id) ?? 0,
              open.get(sub._id) ?? NO_OPEN_WORK,
            ),
          ),
      };
    },

    async subDistrict(code, reach) {
      const place = await subDistrictOf(code);
      reach(areaOfSubDistrict(place));
      const [{ view, hub, plan }, district, state] = await Promise.all([
        subDistrictArea(place),
        districtOf(place.districtCode),
        stateOf(place.stateCode),
      ]);
      return {
        subDistrict: view,
        district: { code: district._id, name: district.name },
        state: { code: state._id, name: state.name },
        hub: hub === null ? null : hubView(hub, plan),
      };
    },

    async switchState(code, change, reach, ask) {
      const place = await stateOf(code);
      const role = reach({ state: String(code) });
      await turn(
        {
          level: 'state',
          code,
          stateCode: code,
          districtCode: null,
          retired: place.retired,
          what: 'state',
        },
        change,
        role,
        ask,
      );
      return stateArea(place);
    },

    async switchDistrict(code, change, reach, ask) {
      const place = await districtOf(code);
      const role = reach(areaOfDistrict(place));
      await turn(
        {
          level: 'district',
          code,
          stateCode: place.stateCode,
          districtCode: code,
          retired: place.retired,
          what: 'district',
        },
        change,
        role,
        ask,
      );
      return (await districtArea(place)).view;
    },

    async switchSubDistrict(code, change, reach, ask) {
      const place = await subDistrictOf(code);
      const role = reach(areaOfSubDistrict(place));
      await turn(
        {
          level: 'subDistrict',
          code,
          stateCode: place.stateCode,
          districtCode: place.districtCode,
          retired: place.retired,
          what: 'sub-district',
        },
        change,
        role,
        ask,
      );
      return (await subDistrictArea(place)).view;
    },

    async saveHub(code, input, reach, ask) {
      const place = await subDistrictOf(code);
      const role = reach(areaOfSubDistrict(place));
      if (place.retired) throw retired('sub-district');
      await sitePincodeInState('hub', input.pincode, place.stateCode);
      const saved = await saveSite<HubRecord>(
        hubs,
        { subDistrictCode: code, archived: false },
        { stateCode: place.stateCode, districtCode: place.districtCode, subDistrictCode: code },
        input,
        HUB_STAFF_ROLES,
        { action: hubSaved, type: 'hub', scope: { type: 'subDistrict', id: String(code) } },
        role,
        ask,
      );
      return hubView(saved as HubRecord, await planOf());
    },

    async archiveHub(code, id, reach, ask) {
      const place = await subDistrictOf(code);
      const role = reach(areaOfSubDistrict(place));
      await archiveSite(
        hubs,
        { _id: new ObjectId(id), subDistrictCode: code, archived: false },
        { level: 'subDistrict', code, what: 'sub-district' },
        HUB_STAFF_ROLES,
        { action: hubSaved, type: 'hub', scope: { type: 'subDistrict', id: String(code) } },
        role,
        ask,
      );
    },

    async saveWarehouse(code, input, reach, ask) {
      const place = await districtOf(code);
      const role = reach(areaOfDistrict(place));
      if (place.retired) throw retired('district');
      await sitePincodeInState('warehouse', input.pincode, place.stateCode);
      const saved = await saveSite<WarehouseRecord>(
        warehouses,
        { districtCode: code, archived: false },
        { stateCode: place.stateCode, districtCode: code },
        input,
        WAREHOUSE_STAFF_ROLES,
        {
          action: warehouseSaved,
          type: 'warehouse',
          scope: { type: 'district', id: String(code) },
        },
        role,
        ask,
      );
      return warehouseView(saved, await planOf());
    },

    async archiveWarehouse(code, id, reach, ask) {
      const place = await districtOf(code);
      const role = reach(areaOfDistrict(place));
      await archiveSite(
        warehouses,
        { _id: new ObjectId(id), districtCode: code, archived: false },
        { level: 'district', code, what: 'district' },
        WAREHOUSE_STAFF_ROLES,
        {
          action: warehouseSaved,
          type: 'warehouse',
          scope: { type: 'district', id: String(code) },
        },
        role,
        ask,
      );
    },

    inUse,
    followMaster,
    closeTimer,
    staffShort,

    staffPlan: staffPlanPage,

    async changeStaffPlan({ plan, reason, seen }, ask, role) {
      await withTransaction(
        client,
        async (session) => {
          const record = await plans.findOne({ _id: 'plan' }, { session });
          const before = planIn(record);
          // The same list again, as after an answer that was lost, changes nothing.
          if (samePlan(before, plan)) return;
          assertSeen(seen, record?.changedAt ?? null, 'staff list');
          await plans.updateOne(
            { _id: 'plan' },
            {
              $set: {
                hub: plan.hub,
                warehouse: plan.warehouse,
                changedAt: clock.now(),
                changedBy: ask.actor.accountId,
              },
            },
            { upsert: true, session },
          );
          await audit(session, planChanged, {
            ask,
            role,
            target: { type: 'staff_plan', id: 'plan' },
            scope: { type: 'global' },
            before: { ...before.hub, ...before.warehouse },
            after: { ...plan.hub, ...plan.warehouse },
            reason,
          });
          await staffShort.planChanged(session, before, plan);
        },
        { clock },
      );
      return staffPlanPage();
    },
  };
}
