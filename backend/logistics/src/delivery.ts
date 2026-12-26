// The delivery settings of the areas (TASK 10 §3.4, D-538): the fee, the cut-off and the trip, the
// working days, the closed days, the holidays and paying on delivery, set for India, a state, a
// district or a sub-district. The nearest one set is in force, setting by setting, and the holidays
// of every level add up. Every change writes its audit entry in the transaction of the change.
import type { Outbox } from '@beautinique/backend-events';
import {
  defineCollection,
  timeOf,
  withTransaction,
  type CollectionSpec,
} from '@beautinique/backend-mongo';
import { AppError, notFound } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  AUDIT_VALUE_MAX_LENGTH,
  auditChanges,
  DEFAULT_DELIVERY_TERMS,
  DEFAULT_STATE_HOLIDAYS,
  DELIVERY_BELOW_SHOWN,
  DELIVERY_LEVELS,
  DELIVERY_SETTINGS,
  deliveryPromise,
  HOLIDAYS_ADDED_FIELDS,
  HOLIDAYS_REMOVED_FIELDS,
  logisticsErrors,
  WEEKDAYS,
  type AreaLevel,
  type DeliveryArea,
  type DeliveryChange,
  type DeliveryLevel,
  type DeliverySetting,
  type DeliverySettings,
  type DeliveryTerms,
  type Holiday,
  type PublicDelivery,
} from '@beautinique/shared-contracts';
import type { Db, Filter, MongoClient } from 'mongodb';

import type { AreaOf, Reach } from './areas.ts';
import { appendAudit, auditAction, type AreaAsk } from './audit-entry.ts';
import {
  DISTRICTS,
  STATES,
  SUB_DISTRICTS,
  type DistrictRecord,
  type StateRecord,
  type SubDistrictRecord,
} from './places.ts';

export const AREA_SETTINGS = 'area_settings';

/** The settings of which the nearest is in force; the holidays add up. */
type NearestSetting = Exclude<DeliverySetting, 'holidays'>;

/** What an area sets itself: a setting it does not have comes from the area above it. */
export type OwnSettings = Partial<Pick<DeliveryTerms, NearestSetting>> &
  Pick<DeliveryTerms, 'holidays'>;

/**
 * An area's own settings, `india` or `<level>:<code>`. Where the area is, only the location master
 * says: an import can move a sub-district to another district. An area without a record has none of
 * its own, but for India and the states of `DEFAULT_STATE_HOLIDAYS`, which start with the first
 * settings (D-538 rule 4).
 */
export interface AreaSettingsRecord {
  _id: string;
  level: DeliveryLevel;
  code: number | null;
  settings: OwnSettings;
  /** Counts its changes: a change made from an older one is refused. */
  version: number;
  changedAt: Date;
  changedBy: string;
}

const paise = { bsonType: 'int', minimum: 0 };

export const areaSettingsCollection: CollectionSpec = defineCollection({
  name: AREA_SETTINGS,
  retention: 'ref',
  schema: {
    bsonType: 'object',
    required: ['level', 'code', 'settings', 'version', 'changedAt', 'changedBy'],
    properties: {
      _id: { bsonType: 'string' },
      level: { enum: [...DELIVERY_LEVELS] },
      code: { bsonType: ['int', 'null'], minimum: 1 },
      settings: {
        bsonType: 'object',
        required: ['holidays'],
        properties: {
          fee: {
            bsonType: 'object',
            required: ['amount', 'freeFrom'],
            properties: { amount: paise, freeFrom: paise },
          },
          times: { bsonType: 'object', required: ['cutOff', 'trip'] },
          deliveryDays: { bsonType: 'int', minimum: 0 },
          closedDays: { bsonType: 'array', items: { enum: [...WEEKDAYS] } },
          payOnDelivery: {
            bsonType: 'object',
            required: ['on', 'max', 'firstOrderMax'],
            properties: { on: { bsonType: 'bool' }, max: paise, firstOrderMax: paise },
          },
          holidays: {
            bsonType: 'array',
            items: { bsonType: 'object', required: ['name', 'date', 'yearly'] },
          },
        },
      },
      version: { bsonType: 'int', minimum: 1 },
      changedAt: { bsonType: 'date' },
      changedBy: { bsonType: 'string' },
    },
  },
  // Every area inside India that has settings of its own; those inside another go by their `_id`.
  indexes: [{ name: 'level_1_code_1', key: { level: 1, code: 1 } }],
  expiry: { never: 'A few thousand at most, one for each place: the settings in force.' },
  accountDelete: { none: 'A staff account id only, kept as the record of who changed a setting.' },
});

/** What a change's request says: the setting, the version the person saw, and why. */
export interface DeliveryRequest {
  change: DeliveryChange;
  version: number;
  reason: string;
}

export interface Delivery {
  /** India's settings; that the asker's scope is all of India is the route's check. */
  india(): Promise<DeliverySettings>;
  /** Changes one of India's settings; `role` is the grant's that let the change in. */
  changeIndia(request: DeliveryRequest, ask: AreaAsk, role: string): Promise<DeliverySettings>;
  /** An area's settings, each with the area it comes from (D-538 rule 2). */
  area(level: AreaLevel, code: number, reach: Reach): Promise<DeliverySettings>;
  /** Sets one setting of an area, or takes its own value away (D-538 rules 2 and 5). */
  changeArea(
    level: AreaLevel,
    code: number,
    request: DeliveryRequest,
    reach: Reach,
    ask: AreaAsk,
  ): Promise<DeliverySettings>;
}

export interface DeliveryOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
}

const INDIA: DeliveryArea = Object.freeze({ level: 'india', code: null, name: 'India' });

const keyOf = (level: DeliveryLevel, code: number | null): string =>
  code === null ? level : `${level}:${String(code)}`;

/** An area's own settings: its record's, or the first ones it starts with (D-538 rule 4). */
function ownOf(
  { level, code }: Pick<DeliveryArea, 'level' | 'code'>,
  record: Pick<AreaSettingsRecord, 'settings'> | null | undefined,
): OwnSettings {
  // India has every setting, a later one of the code too, whatever its record has.
  if (level === 'india') return { ...DEFAULT_DELIVERY_TERMS, ...record?.settings };
  if (record !== null && record !== undefined) return record.settings;
  const first = level === 'state' && code !== null ? DEFAULT_STATE_HOLIDAYS.get(code) : undefined;
  return { holidays: [...(first ?? [])] };
}

/** An area and what it sets itself. */
interface Level<A = DeliveryArea> {
  area: A;
  own: OwnSettings;
}

/** The nearest value of a setting, of areas from India down: India always has one. */
function nearest<A, K extends NearestSetting>(levels: readonly Level<A>[], setting: K) {
  const level = levels.findLast(({ own }) => own[setting] !== undefined);
  if (level === undefined) throw new RangeError(`No area has the setting ${setting}.`);
  return { value: level.own[setting] as DeliveryTerms[K], from: level.area };
}

/** The settings in force at the last of these areas, from India down. */
const termsOf = (levels: readonly Level<unknown>[]): DeliveryTerms => ({
  fee: nearest(levels, 'fee').value,
  times: nearest(levels, 'times').value,
  deliveryDays: nearest(levels, 'deliveryDays').value,
  closedDays: nearest(levels, 'closedDays').value,
  payOnDelivery: nearest(levels, 'payOnDelivery').value,
  holidays: levels.flatMap(({ own }) => own.holidays),
});

function promiseAt(terms: DeliveryTerms, now: Date): DeliverySettings['promise'] {
  const promise = deliveryPromise(terms, now);
  return promise === null
    ? null
    : { deliveryDay: promise.deliveryDay, orderBefore: promise.orderBefore.toISOString() };
}

const byDate = (a: Holiday, b: Holiday) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

/** An area's own settings after a change; the days in order, so the same days are the same value. */
function changed(own: OwnSettings, change: DeliveryChange): OwnSettings {
  if (change.setting === 'holidays') {
    return { ...own, holidays: change.value.toSorted(byDate) };
  }
  const rest = Object.fromEntries(
    Object.entries(own).filter(([setting]) => setting !== change.setting),
  ) as OwnSettings;
  if (change.value === null) return rest;
  if (change.setting === 'closedDays') {
    const closed = new Set(change.value);
    return { ...rest, closedDays: WEEKDAYS.filter((day) => closed.has(day)) };
  }
  return { ...rest, [change.setting]: change.value };
}

const holidayText = ({ name, date, yearly }: Holiday) =>
  yearly ? `${name} (every ${date.slice(5)})` : `${name} (${date})`;

/**
 * The holidays of `list` that `other` does not have, in these audit fields: as many whole holidays in
 * each as a shown value has room for, so none of a long list is lost.
 */
function holidaysBeyond(
  fields: readonly string[],
  list: readonly Holiday[],
  other: readonly Holiday[],
): Record<string, string> {
  const known = new Set(other.map(holidayText));
  const texts: string[] = [];
  for (const holiday of list.map(holidayText)) {
    if (known.has(holiday)) continue;
    const longer = [...texts.slice(-1), holiday].join(', ');
    if (texts.length > 0 && longer.length <= AUDIT_VALUE_MAX_LENGTH)
      texts[texts.length - 1] = longer;
    else texts.push(holiday);
  }
  return Object.fromEntries(
    fields.slice(0, texts.length).map((field, index) => [field, texts[index] as string]),
  );
}

const rupees = (amount: number | undefined) => (amount === undefined ? null : amount / 100);

/** What an audit entry shows of an area's own settings: plain values, `null` for one from above. */
function auditOf(own: OwnSettings, before: OwnSettings) {
  const { fee, times, deliveryDays, closedDays, payOnDelivery, holidays } = own;
  return {
    fee: rupees(fee?.amount),
    freeFrom: rupees(fee?.freeFrom),
    cutOff: times?.cutOff ?? null,
    trip: times?.trip ?? null,
    deliveryDays: deliveryDays ?? null,
    closedDays: closedDays === undefined ? null : closedDays.join(', ') || 'none',
    payOnDelivery: payOnDelivery?.on ?? null,
    payOnDeliveryMax: rupees(payOnDelivery?.max),
    firstOrderMax: rupees(payOnDelivery?.firstOrderMax),
    holidays: holidays.length,
    ...holidaysBeyond(HOLIDAYS_ADDED_FIELDS, holidays, before.holidays),
    ...holidaysBeyond(HOLIDAYS_REMOVED_FIELDS, before.holidays, holidays),
  };
}

/** The settings an area sets itself. */
const settingsSet = (own: OwnSettings): DeliverySetting[] =>
  DELIVERY_SETTINGS.filter((setting) =>
    setting === 'holidays' ? own.holidays.length > 0 : own[setting] !== undefined,
  );

/** A record that sets something: one whose every value was taken away stays, for its last change. */
const SETS_SOMETHING = DELIVERY_SETTINGS.map((setting) =>
  setting === 'holidays'
    ? { 'settings.holidays.0': { $exists: true } }
    : { [`settings.${setting}`]: { $exists: true } },
);

const rankOf = (level: DeliveryLevel) => DELIVERY_LEVELS.indexOf(level);

/**
 * The records of the areas inside an area that set something themselves. India's are all but its
 * own; a state's and a district's are those of the places the master has in them now.
 */
export async function settingsInside(
  db: Db,
  { level, code }: Pick<DeliveryArea, 'level' | 'code'>,
): Promise<Filter<AreaSettingsRecord>> {
  if (level === 'india' || code === null) {
    return { level: { $in: DELIVERY_LEVELS.slice(1) }, $or: SETS_SOMETHING };
  }
  const codesIn = async (collection: string, filter: Record<string, unknown>) => {
    const places = db.collection<{ _id: number }>(collection);
    const list = await places.find(filter, { projection: { _id: 1 }, ...timeOf() }).toArray();
    return list.map((place) => place._id);
  };
  const districts = level === 'state' ? await codesIn(DISTRICTS, { stateCode: code }) : [];
  const subDistricts = await codesIn(SUB_DISTRICTS, {
    districtCode: { $in: level === 'state' ? districts : [code] },
  });
  const keys = [
    ...districts.map((one) => keyOf('district', one)),
    ...subDistricts.map((one) => keyOf('subDistrict', one)),
  ];
  return { _id: { $in: keys }, $or: SETS_SOMETHING };
}

/**
 * What the public check tells of delivery at these sub-districts (D-538 rule 6), by code: one read
 * of the settings of them and of every area above them.
 */
export async function publicDeliveryOf(
  db: Db,
  places: readonly SubDistrictRecord[],
  now: Date,
): Promise<Map<number, PublicDelivery>> {
  if (places.length === 0) return new Map();
  const areasOf = (place: SubDistrictRecord) => [
    INDIA,
    { level: 'state' as const, code: place.stateCode },
    { level: 'district' as const, code: place.districtCode },
    { level: 'subDistrict' as const, code: place._id },
  ];
  const keys = new Set(
    places.flatMap((place) => areasOf(place).map(({ level, code }) => keyOf(level, code))),
  );
  const list = await db
    .collection<AreaSettingsRecord>(AREA_SETTINGS)
    .find({ _id: { $in: [...keys] } }, timeOf())
    .toArray();
  const records = new Map(list.map((record) => [record._id, record]));
  return new Map(
    places.map((place) => {
      const terms = termsOf(
        areasOf(place).map((area) => ({
          area,
          own: ownOf(area, records.get(keyOf(area.level, area.code))),
        })),
      );
      return [
        place._id,
        { promise: promiseAt(terms, now), fee: terms.fee, payOnDelivery: terms.payOnDelivery.on },
      ];
    }),
  );
}

/** An area to read or change, with the areas above it, India first and itself last. */
interface Target {
  areas: readonly DeliveryArea[];
  area: DeliveryArea;
}

const ALL_OF_INDIA: Target = Object.freeze({ areas: [INDIA], area: INDIA });

export function createDelivery({ client, db, clock, outbox }: DeliveryOptions): Delivery {
  const settingsChanged = auditAction('logistics.deliverySettings.changed');
  const records = db.collection<AreaSettingsRecord>(AREA_SETTINGS);
  const states = db.collection<StateRecord>(STATES);
  const districts = db.collection<DistrictRecord>(DISTRICTS);
  const subDistricts = db.collection<SubDistrictRecord>(SUB_DISTRICTS);

  /** A place that is in the master; one the last import did not have is there too, `retired`. */
  function found<T>(record: T | null): T {
    if (record === null) throw notFound();
    return record;
  }
  const stateArea = (record: StateRecord): DeliveryArea => ({
    level: 'state',
    code: record._id,
    name: record.name,
  });
  const districtArea = (record: DistrictRecord): DeliveryArea => ({
    level: 'district',
    code: record._id,
    name: record.name,
  });

  /** A place with the areas above it, once the actor's scope reaches it, and the role it is with. */
  async function targetOf(level: AreaLevel, code: number, reach: Reach) {
    const of = (
      place: { retired: boolean },
      areaOf: AreaOf,
      target: () => Promise<Target> | Target,
    ) => {
      const role = reach(areaOf);
      return Promise.resolve(target()).then((it) => ({ ...it, role, retired: place.retired }));
    };
    if (level === 'state') {
      const place = found(await states.findOne({ _id: code }, timeOf()));
      const area = stateArea(place);
      return of(place, { state: String(code) }, () => ({
        areas: [INDIA, area],
        area,
      }));
    }
    if (level === 'district') {
      const place = found(await districts.findOne({ _id: code }, timeOf()));
      const area = districtArea(place);
      return of(place, { state: String(place.stateCode), district: String(code) }, async () => ({
        areas: [
          INDIA,
          stateArea(found(await states.findOne({ _id: place.stateCode }, timeOf()))),
          area,
        ],
        area,
      }));
    }
    const place = found(await subDistricts.findOne({ _id: code }, timeOf()));
    const area: DeliveryArea = { level, code, name: place.name };
    return of(
      place,
      {
        state: String(place.stateCode),
        district: String(place.districtCode),
        subDistrict: String(code),
      },
      async () => {
        const [state, district] = await Promise.all([
          states.findOne({ _id: place.stateCode }, timeOf()),
          districts.findOne({ _id: place.districtCode }, timeOf()),
        ]);
        return {
          areas: [INDIA, stateArea(found(state)), districtArea(found(district)), area],
          area,
        };
      },
    );
  }

  /** The names of these places of a level, by code. */
  async function namesOf(level: AreaLevel, codes: number[]): Promise<Map<number, string>> {
    if (codes.length === 0) return new Map();
    const places = { state: states, district: districts, subDistrict: subDistricts }[level];
    const list = await places
      .find({ _id: { $in: codes } }, { projection: { name: 1 }, ...timeOf() })
      .toArray();
    return new Map(list.map((place) => [place._id, place.name]));
  }

  /** The states that still start with the first holidays: they have some, and no record (D-538 rule 4). */
  async function untouchedStates(): Promise<{ level: 'state'; code: number; own: OwnSettings }[]> {
    const codes = [...DEFAULT_STATE_HOLIDAYS.keys()];
    const [touched, names] = await Promise.all([
      records
        .find({ _id: { $in: codes.map((code) => keyOf('state', code)) } }, timeOf())
        .project<{ _id: string }>({ _id: 1 })
        .toArray(),
      namesOf('state', codes),
    ]);
    const known = new Set(touched.map(({ _id }) => _id));
    return codes
      .filter((code) => names.has(code) && !known.has(keyOf('state', code)))
      .map((code) => ({
        level: 'state' as const,
        code,
        own: ownOf({ level: 'state', code }, null),
      }));
  }

  /** The areas inside an area that set something themselves, the widest first (D-538 rule 2). */
  async function belowOf({ area }: Target): Promise<DeliverySettings['below']> {
    if (area.level === 'subDistrict') return { total: 0, items: [] };
    const match = await settingsInside(db, area);
    const [count, set, untouched] = await Promise.all([
      records.countDocuments(match, timeOf()),
      records
        .aggregate<AreaSettingsRecord & { level: AreaLevel; code: number }>(
          [
            { $match: match },
            { $set: { rank: { $indexOfArray: [DELIVERY_LEVELS, '$level'] } } },
            { $sort: { rank: 1, code: 1 } },
            { $limit: DELIVERY_BELOW_SHOWN },
          ],
          timeOf(),
        )
        .toArray(),
      area.level === 'india' ? untouchedStates() : [],
    ]);
    const shown = [
      ...untouched,
      ...set.map(({ level, code, settings }) => ({ level, code, own: settings })),
    ]
      .sort((a, b) => rankOf(a.level) - rankOf(b.level) || a.code - b.code)
      .slice(0, DELIVERY_BELOW_SHOWN);
    const codesOf = (level: AreaLevel) =>
      shown.filter((row) => row.level === level).map((row) => row.code);
    const [state, district, subDistrict] = await Promise.all([
      namesOf('state', codesOf('state')),
      namesOf('district', codesOf('district')),
      namesOf('subDistrict', codesOf('subDistrict')),
    ]);
    const names = { state, district, subDistrict };
    return {
      total: count + untouched.length,
      items: shown.map(({ level, code, own }) => ({
        // A place of the master is never deleted (D-528 rule 3), so each has its name.
        area: { level, code, name: names[level].get(code) ?? String(code) },
        settings: settingsSet(own),
      })),
    };
  }

  async function settingsOf(target: Target): Promise<DeliverySettings> {
    const { areas, area } = target;
    const [list, below] = await Promise.all([
      records
        .find({ _id: { $in: areas.map(({ level, code }) => keyOf(level, code)) } }, timeOf())
        .toArray(),
      belowOf(target),
    ]);
    const byKey = new Map(list.map((record) => [record._id, record]));
    const levels: Level[] = areas.map((each) => ({
      area: each,
      own: ownOf(each, byKey.get(keyOf(each.level, each.code))),
    }));
    const above = levels.slice(0, -1);
    const inForce = <K extends NearestSetting>(setting: K) => ({
      ...nearest(levels, setting),
      above: above.length === 0 ? null : nearest(above, setting),
    });
    const record = byKey.get(keyOf(area.level, area.code));
    return {
      area,
      above: above.map((level) => level.area),
      fee: inForce('fee'),
      times: inForce('times'),
      deliveryDays: inForce('deliveryDays'),
      closedDays: inForce('closedDays'),
      payOnDelivery: inForce('payOnDelivery'),
      holidays: levels
        .flatMap(({ area: from, own }) => own.holidays.map((holiday) => ({ ...holiday, from })))
        .sort(byDate),
      promise: promiseAt(termsOf(levels), clock.now()),
      version: record?.version ?? 0,
      changedAt: record?.changedAt.toISOString() ?? null,
      changedBy: record?.changedBy ?? null,
      below,
    };
  }

  async function change(
    { area }: Target,
    { change: to, version: seen, reason }: DeliveryRequest,
    ask: AreaAsk,
    role: string,
  ): Promise<void> {
    const _id = keyOf(area.level, area.code);
    await withTransaction(
      client,
      async (session) => {
        const record = await records.findOne({ _id }, { session });
        const own = ownOf(area, record);
        const settings = changed(own, to);
        const before = auditOf(own, own);
        const after = auditOf(settings, own);
        // The same value again changes nothing: no record, no audit entry.
        if (auditChanges(settingsChanged, before, after).length === 0) return;
        // Made from settings that are no longer there (docs/ARCHITECTURE.md §10.2 rule 5): a list of
        // holidays above all, which would take away the ones added meanwhile.
        const version = record?.version ?? 0;
        if (version !== seen) {
          throw new AppError({
            status: logisticsErrors.LOGISTICS_DELIVERY_CHANGED,
            code: 'LOGISTICS_DELIVERY_CHANGED',
            message: `The delivery settings of ${area.name} changed after you opened this. Close it, look at them again, then make your change.`,
          });
        }
        await records.replaceOne(
          { _id },
          {
            level: area.level,
            code: area.code,
            settings,
            version: version + 1,
            changedAt: clock.now(),
            changedBy: ask.actor.accountId,
          },
          { upsert: true, session },
        );
        await appendAudit(outbox, db, session, settingsChanged, {
          ask,
          role,
          target: { type: 'delivery_settings', id: _id },
          scope:
            area.level === 'india'
              ? { type: 'global' }
              : { type: area.level, id: String(area.code) },
          before,
          after,
          reason,
        });
      },
      { clock },
    );
  }

  return {
    india: () => settingsOf(ALL_OF_INDIA),

    async changeIndia(request, ask, role) {
      await change(ALL_OF_INDIA, request, ask, role);
      return settingsOf(ALL_OF_INDIA);
    },

    area: async (level, code, reach) => settingsOf(await targetOf(level, code, reach)),

    async changeArea(level, code, request, reach, ask) {
      const target = await targetOf(level, code, reach);
      if (target.retired) {
        throw new AppError({
          status: logisticsErrors.LOGISTICS_PLACE_RETIRED,
          code: 'LOGISTICS_PLACE_RETIRED',
          message:
            'This place is not in the last location import, so its delivery settings do not change.',
        });
      }
      await change(target, request, ask, target.role);
      return settingsOf(target);
    },
  };
}
