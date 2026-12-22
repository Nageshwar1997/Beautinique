// The areas of logistics (TASK 10 §3.3, D-015, D-022, D-529): the switches of a state, a district and
// a sub-district with its hub, a district's main warehouse and a sub-district's hub with their
// staff rosters, and the one staff list of all. A switch goes on from the bottom: each checks only
// the level below it. A place is live when its own switch and every switch above it are on; live
// is never kept, it is worked out each time. Every change writes its audit entry, and a switch's
// change its `logistics.area.changed` too, in the transaction of the change.
import type { Outbox } from '@beautinique/backend-events';
import { defineCollection, withTransaction, type CollectionSpec } from '@beautinique/backend-mongo';
import { AppError, notFound, type Scope } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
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
  type AreaAsk,
  type AuditActionOf,
  type AuditEntry,
} from './audit-entry.ts';
import { pincodesToLook, statesOfPincode } from './pincode-reads.ts';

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
  version?: number;
}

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
    // A district's hubs, for its Super Admin's page.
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
}

export interface Areas {
  /** The states that the actor's scopes reach, by name. */
  states(scopes: readonly Scope[]): Promise<StateArea[]>;
  state(code: number, reach: Reach): Promise<{ state: StateArea; districts: DistrictArea[] }>;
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
  archiveHub(code: number, reach: Reach, ask: AreaAsk): Promise<void>;
  saveWarehouse(code: number, input: SiteInput, reach: Reach, ask: AreaAsk): Promise<Warehouse>;
  archiveWarehouse(code: number, reach: Reach, ask: AreaAsk): Promise<void>;
  staffPlan(): Promise<StaffPlanPage>;
  changeStaffPlan(
    plan: StaffPlan,
    reason: string,
    ask: AreaAsk,
    role: string,
  ): Promise<StaffPlanPage>;
}

export interface AreasOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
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
});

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

export function createAreas({ client, db, clock, outbox }: AreasOptions): Areas {
  const states = db.collection<StateRecord>(STATES);
  const districts = db.collection<DistrictRecord>(DISTRICTS);
  const subDistricts = db.collection<SubDistrictRecord>(SUB_DISTRICTS);
  const switches = db.collection<SwitchRecord>(AREA_SWITCHES);
  const hubs = db.collection<HubRecord>(HUBS);
  const warehouses = db.collection<WarehouseRecord>(WAREHOUSES);
  const plans = db.collection<StaffPlanRecord>(STAFF_PLANS);
  const switched = auditAction('logistics.area.switched');
  const hubSaved = auditAction('logistics.hub.saved');
  const warehouseSaved = auditAction('logistics.warehouse.saved');
  const planChanged = auditAction('logistics.staffPlan.changed');

  const s = (session?: ClientSession) => (session === undefined ? {} : { session });

  async function planOf(session?: ClientSession): Promise<StaffPlan> {
    const record = await plans.findOne({ _id: 'plan' }, s(session));
    return record === null
      ? { hub: { ...DEFAULT_STAFF_PLAN.hub }, warehouse: { ...DEFAULT_STAFF_PLAN.warehouse } }
      : { hub: record.hub, warehouse: record.warehouse };
  }

  async function stateOf(code: number): Promise<StateRecord> {
    const record = await states.findOne({ _id: code });
    if (record === null) throw notFound();
    return record;
  }
  async function districtOf(code: number): Promise<DistrictRecord> {
    const record = await districts.findOne({ _id: code });
    if (record === null) throw notFound();
    return record;
  }
  async function subDistrictOf(code: number): Promise<SubDistrictRecord> {
    const record = await subDistricts.findOne({ _id: code });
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

  /** A state's switches, by key: one read for its page, its gaps and its event. */
  async function switchesOfState(stateCode: number, session?: ClientSession) {
    const list = await switches.find({ stateCode }, s(session)).toArray();
    return new Map(list.map((record) => [record._id, record]));
  }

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

  const retiredGap = (place: { retired: boolean }): AreaGap[] => (place.retired ? ['retired'] : []);

  function subDistrictView(
    place: SubDistrictRecord,
    map: ReadonlyMap<string, SwitchRecord>,
    hub: HubRecord | null,
    plan: StaffPlan,
    toLook: number,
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
    counts: { subDistricts: number; subDistrictsOn: number },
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
      subDistricts: counts.subDistricts,
      subDistrictsOn: counts.subDistrictsOn,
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
    counts: { districts: number; districtsOn: number },
  ): StateArea {
    const on = record?.on ?? false;
    return {
      code: place._id,
      name: place.name,
      switch: switchView(record),
      // Nothing is above a state: it is live when its switch is on.
      live: on,
      districts: counts.districts,
      districtsOn: counts.districtsOn,
      gaps: [
        ...retiredGap(place),
        ...(counts.districtsOn === 0 ? (['noDistrictOn'] as AreaGap[]) : []),
      ],
    };
  }

  /** How many places of a level each parent has, left out when retired. */
  async function countBy(
    collection: typeof districts | typeof subDistricts,
    parent: 'stateCode' | 'districtCode',
    match: Record<string, unknown>,
  ): Promise<Map<number, number>> {
    const rows = await collection
      .aggregate<{ _id: number; count: number }>([
        { $match: { ...match, retired: false } },
        { $group: { _id: `$${parent}`, count: { $sum: 1 } } },
      ])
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

  async function stateArea(code: number, session?: ClientSession): Promise<StateArea> {
    const place = await states.findOne({ _id: code }, s(session));
    if (place === null) throw notFound();
    const map = await switchesOfState(code, session);
    const count = await districts.countDocuments({ stateCode: code, retired: false }, s(session));
    return stateView(place, map.get(switchKey('state', code)), {
      districts: count,
      districtsOn: onCountBy(map.values(), 'district', 'stateCode').get(code) ?? 0,
    });
  }

  async function districtArea(place: DistrictRecord, session?: ClientSession) {
    const [map, warehouse, plan, count] = await Promise.all([
      switchesOfState(place.stateCode, session),
      warehouses.findOne({ districtCode: place._id, archived: false }, s(session)),
      planOf(session),
      subDistricts.countDocuments({ districtCode: place._id, retired: false }, s(session)),
    ]);
    const on = onCountBy(map.values(), 'subDistrict', 'districtCode').get(place._id) ?? 0;
    return {
      view: districtView(place, map, warehouse, { subDistricts: count, subDistrictsOn: on }, plan),
      map,
      warehouse,
      plan,
    };
  }

  async function subDistrictArea(place: SubDistrictRecord, session?: ClientSession) {
    const [map, hub, plan, toLook] = await Promise.all([
      switchesOfState(place.stateCode, session),
      hubs.findOne({ subDistrictCode: place._id, archived: false }, s(session)),
      planOf(session),
      pincodesToLook(db, [place], session),
    ]);
    return {
      view: subDistrictView(place, map, hub, plan, toLook.get(place._id) ?? 0),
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
    ask: AreaAsk,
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
      actor: { type: 'account', id: ask.actor.accountId },
      correlationId: ask.requestId,
      causationId: ask.requestId,
      data: { ...change, live: live.sort(byCode), notLive: notLive.sort(byCode) },
    });
  }

  async function setSwitch(
    session: ClientSession,
    place: { level: AreaLevel; code: number; stateCode: number; districtCode: number | null },
    on: boolean,
    by: string,
  ) {
    await switches.updateOne(
      { _id: switchKey(place.level, place.code) },
      {
        $set: {
          level: place.level,
          code: place.code,
          stateCode: place.stateCode,
          districtCode: place.districtCode,
          on,
          changedAt: clock.now(),
          changedBy: by,
        },
      },
      { upsert: true, session },
    );
  }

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
   * audit entry and its event. The same state twice changes nothing and writes nothing.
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
        if (change.on) {
          if (place.retired) throw retired(place.what);
          const { gaps, short, toLook } = await readiness(session, place);
          if (gaps.length > 0) {
            throw appError(
              'LOGISTICS_AREA_NOT_READY',
              `This ${place.what} cannot be turned on yet. ${notReadyText(gaps, short, toLook)}`,
            );
          }
        }
        await setSwitch(session, place, change.on, ask.actor.accountId);
        const target = {
          type: place.level === 'subDistrict' ? 'sub_district' : place.level,
          id: String(place.code),
        };
        await audit(session, switched, {
          ask,
          role,
          target,
          scope: { type: place.level, id: String(place.code) },
          before: { on: was },
          after: { on: change.on },
          reason: change.reason,
        });
        // The last district of a state that is on goes off: the state goes off too (D-015). No
        // order is on its way yet; commerce's orders and returns hold it on once they come.
        if (place.level === 'district' && !change.on) {
          const map = await switchesOfState(place.stateCode, session);
          const stillOn =
            onCountBy(map.values(), 'district', 'stateCode').get(place.stateCode) ?? 0;
          if (stillOn === 0 && onIn(map, 'state', place.stateCode)) {
            await setSwitch(
              session,
              {
                level: 'state',
                code: place.stateCode,
                stateCode: place.stateCode,
                districtCode: null,
              },
              false,
              ask.actor.accountId,
            );
            await audit(session, switched, {
              ask,
              role,
              target: { type: 'state', id: String(place.stateCode) },
              scope: { type: 'state', id: String(place.stateCode) },
              before: { on: true },
              after: { on: false },
              reason: 'Its last district that was on was turned off.',
            });
          }
        }
        await areaChanged(
          session,
          { level: place.level, code: place.code, on: change.on, stateCode: place.stateCode },
          ask,
        );
      },
      { clock },
    );
  }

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
          .find({ _id: { $in: [stateCode, ...codes] } }, { projection: { name: 1 } })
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

  /** Makes or changes the open hub of a sub-district, or the main warehouse of a district. */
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
      scope: { type: AreaLevel; id: string };
    },
    role: string,
    ask: AreaAsk,
  ): Promise<SiteRecord> {
    return withTransaction(
      client,
      async (session) => {
        const now = clock.now();
        const before = await collection.findOne(filter, { session });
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
        return after;
      },
      { clock },
    );
  }

  async function archiveSite(
    collection: typeof hubs | typeof warehouses,
    filter: Record<string, number | boolean>,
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
        const current = await switches.findOne(
          { _id: switchKey(switchOf.level, switchOf.code) },
          { session },
        );
        if (current?.on === true) {
          throw appError(
            'LOGISTICS_AREA_SWITCH_ON',
            `Turn the ${switchOf.what}'s switch off before its ${log.type} is archived.`,
          );
        }
        const before = await collection.findOne(filter, { session });
        if (before === null) throw notFound();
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
      plans.findOne({ _id: 'plan' }),
      switches.find({ on: true }).toArray(),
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
        .find({ subDistrictCode: { $in: liveSubDistricts }, archived: false })
        .sort({ subDistrictCode: 1 })
        .toArray(),
      warehouses
        .find({ districtCode: { $in: [...liveDistricts] }, archived: false })
        .sort({ districtCode: 1 })
        .toArray(),
    ]);
    return {
      plan:
        record === null
          ? { hub: { ...DEFAULT_STAFF_PLAN.hub }, warehouse: { ...DEFAULT_STAFF_PLAN.warehouse } }
          : { hub: record.hub, warehouse: record.warehouse },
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
          .find(all ? {} : { _id: { $in: [...reached] } })
          .sort({ name: 1 })
          .toArray(),
        countBy(districts, 'stateCode', {}),
        switches.find({ level: 'state' }).toArray(),
        switches.find({ on: true, level: 'district' }).toArray(),
      ]);
      const byKey = new Map(stateSwitches.map((record) => [record._id, record]));
      const onCounts = onCountBy(districtsOn, 'district', 'stateCode');
      return list
        .filter((place) => !place.retired || byKey.get(switchKey('state', place._id))?.on === true)
        .map((place) =>
          stateView(place, byKey.get(switchKey('state', place._id)), {
            districts: districtCounts.get(place._id) ?? 0,
            districtsOn: onCounts.get(place._id) ?? 0,
          }),
        );
    },

    async state(code, reach) {
      const place = await stateOf(code);
      reach({ state: String(code) });
      const [map, list, stateWarehouses, plan] = await Promise.all([
        switchesOfState(code),
        districts.find({ stateCode: code }).sort({ name: 1 }).toArray(),
        warehouses.find({ stateCode: code, archived: false }).toArray(),
        planOf(),
      ]);
      const shown = list.filter(
        (district) => !district.retired || onIn(map, 'district', district._id),
      );
      const subCounts = await countBy(subDistricts, 'districtCode', {
        districtCode: { $in: shown.map((district) => district._id) },
      });
      const subOn = onCountBy(map.values(), 'subDistrict', 'districtCode');
      const byDistrict = new Map(stateWarehouses.map((record) => [record.districtCode, record]));
      const districtsOn = onCountBy(map.values(), 'district', 'stateCode').get(code) ?? 0;
      return {
        state: stateView(place, map.get(switchKey('state', code)), {
          districts: list.filter((district) => !district.retired).length,
          districtsOn,
        }),
        districts: shown.map((district) =>
          districtView(
            district,
            map,
            byDistrict.get(district._id) ?? null,
            {
              subDistricts: subCounts.get(district._id) ?? 0,
              subDistrictsOn: subOn.get(district._id) ?? 0,
            },
            plan,
          ),
        ),
      };
    },

    async district(code, reach) {
      const place = await districtOf(code);
      reach(areaOfDistrict(place));
      const { view, map, warehouse, plan } = await districtArea(place);
      const [list, districtHubs, state] = await Promise.all([
        subDistricts.find({ districtCode: code }).sort({ name: 1 }).toArray(),
        hubs.find({ districtCode: code, archived: false }).toArray(),
        stateOf(place.stateCode),
      ]);
      const byCode = new Map(districtHubs.map((hub) => [hub.subDistrictCode, hub]));
      const toLook = await pincodesToLook(db, list);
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
          .filter((sub) => !sub.retired || onIn(map, 'subDistrict', sub._id))
          .map((sub) =>
            subDistrictView(sub, map, byCode.get(sub._id) ?? null, plan, toLook.get(sub._id) ?? 0),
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
      return stateArea(code);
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

    async archiveHub(code, reach, ask) {
      const place = await subDistrictOf(code);
      const role = reach(areaOfSubDistrict(place));
      await archiveSite(
        hubs,
        { subDistrictCode: code, archived: false },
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

    async archiveWarehouse(code, reach, ask) {
      const place = await districtOf(code);
      const role = reach(areaOfDistrict(place));
      await archiveSite(
        warehouses,
        { districtCode: code, archived: false },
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

    staffPlan: staffPlanPage,

    async changeStaffPlan(plan, reason, ask, role) {
      await withTransaction(
        client,
        async (session) => {
          const before = await planOf(session);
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
        },
        { clock },
      );
      return staffPlanPage();
    },
  };
}
