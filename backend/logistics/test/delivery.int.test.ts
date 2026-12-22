import { randomUUID } from 'node:crypto';

import { createOutbox } from '@beautinique/backend-events';
import { createMongoClient, queryPlanProblems, releaseSchema } from '@beautinique/backend-mongo';
import { createServerKit, type Actor, type Registration } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  DELIVERY_BELOW_SHOWN,
  logisticsPermissions,
  logisticsRoutes,
  type DeliverySettings,
  type Holiday,
} from '@beautinique/shared-contracts';
import { ObjectId, type Db, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createAreas } from '../src/areas.ts';
import { logisticsCollections } from '../src/collections.ts';
import {
  AREA_SETTINGS,
  createDelivery,
  publicDeliveryOf,
  settingsInside,
  type AreaSettingsRecord,
} from '../src/delivery.ts';
import { createImports } from '../src/imports.ts';
import type { LogisticsLogger } from '../src/logger.ts';
import { createPincodes } from '../src/pincodes.ts';
import type { SubDistrictRecord } from '../src/places.ts';
import { logisticsRegistrations } from '../src/routes.ts';
import { LOGISTICS_SUBSCRIPTIONS } from '../src/service.ts';
import { holdTtls, integrationRuns, MONGO_URI } from './utils/mongo.ts';

const runs = await integrationRuns('delivery.int.test.ts');
// A Tuesday, 11:30 in India: before the first cut-off.
const NOW = new Date('2026-12-22T06:00:00.000Z');
const clock = createFakeClock(NOW);

const silent: LogisticsLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

/** An actor of an app with every logistics permission, in one scope. */
function actorOf(
  app: Actor['app'],
  role: string,
  scope: Actor['grants'][number]['scope'],
  id: string,
): Actor {
  return {
    accountId: id.repeat(24),
    personId: id.repeat(24),
    app,
    sessionId: `ses-${role}`,
    deviceId: `dev-${role}`,
    authenticator: true,
    stepUpUntil: NOW.getTime() + 60 * 60_000,
    grants: Object.values(logisticsPermissions).map((permission) => ({
      role,
      permission: permission.name,
      scope,
    })),
  };
}

const MASTER = actorOf('master', 'master', { type: 'global' }, 'a');
/** Someone of Master's app whose scope is one state: India is not theirs. */
const STATE_ONLY = actorOf('master', 'logisticsHead', { type: 'state', id: '27' }, 'b');
const SUPER_ADMIN = actorOf('super-admin', 'superAdmin', { type: 'district', id: '490' }, 'c');
const ADMIN = actorOf('admin', 'admin', { type: 'subDistrict', id: '4185' }, 'd');

const reason = 'The launch offer of this area.';
const FREE = { amount: 0, freeFrom: 0 };
const FIRST_FEE = { amount: 4_900, freeFrom: 49_900 };

const INDIA = { level: 'india', code: null, name: 'India' };
const MAHARASHTRA = { level: 'state', code: 27, name: 'Maharashtra' };
const PUNE = { level: 'district', code: 490, name: 'Pune' };
const HAVELI = { level: 'subDistrict', code: 4185, name: 'Haveli' };

/** The routes of each level, with the path's code: what a test asks by the area's name. */
const AREAS = {
  india: { route: 'logistics.india_delivery', params: {} },
  maharashtra: { route: 'logistics.state_delivery', params: { stateCode: '27' } },
  goa: { route: 'logistics.state_delivery', params: { stateCode: '30' } },
  pune: { route: 'logistics.district_delivery', params: { districtCode: '490' } },
  satara: { route: 'logistics.district_delivery', params: { districtCode: '491' } },
  haveli: { route: 'logistics.sub_district_delivery', params: { subDistrictCode: '4185' } },
  mulshi: { route: 'logistics.sub_district_delivery', params: { subDistrictCode: '4186' } },
  oldPune: { route: 'logistics.sub_district_delivery', params: { subDistrictCode: '4187' } },
} as const;
type AreaName = keyof typeof AREAS;

describe.skipIf(!runs)('the delivery settings on the real MongoDB (D-538)', () => {
  const dbName = `bq_test_logistics_delivery_${randomUUID().slice(0, 8)}`;
  let client: MongoClient;
  let db: Db;
  let registrations: Registration[];
  let requests = 0;

  const call = async (
    routeId: string,
    params: Record<string, string>,
    body: unknown,
    actor: Actor,
  ) => {
    requests += 1;
    const registration = registrations.find((one) => one.route.id === routeId);
    if (registration === undefined) throw new Error(`No route ${routeId}.`);
    return registration.run({
      params,
      query: {},
      body,
      headers: { 'x-beautinique-client-ip': '198.51.100.4', 'user-agent': 'Mozilla/5.0 (test)' },
      requestId: `req-delivery-${String(requests)}`,
      actor,
    });
  };
  const read = (area: AreaName, actor = MASTER) =>
    call(`${AREAS[area].route}.get`, AREAS[area].params, undefined, actor);
  /** A change of the settings as they are now, or of `version`, as the page that asks saw them. */
  const save = async (
    area: AreaName,
    setting: string,
    value: unknown,
    { actor = MASTER, version }: { actor?: Actor; version?: number } = {},
  ) =>
    call(
      `${AREAS[area].route}.change`,
      AREAS[area].params,
      {
        change: { setting, value },
        version: version ?? ((await read(area)).body as DeliverySettings).version,
        reason,
      },
      actor,
    );
  /** An area's settings, once the answer is a 200. */
  const settingsOf = async (area: AreaName, actor = MASTER) => {
    const answer = await read(area, actor);
    expect(answer.status).toBe(200);
    return answer.body as DeliverySettings;
  };
  const saved = async (area: AreaName, setting: string, value: unknown) => {
    const answer = await save(area, setting, value);
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    return answer.body as DeliverySettings;
  };

  const audits = async () =>
    (await db.collection('outbox').find({}).sort({ _id: 1 }).toArray()).map(
      (record) => (JSON.parse(String(record['payload'])) as { data: Record<string, unknown> }).data,
    );
  const records = () => db.collection<AreaSettingsRecord>(AREA_SETTINGS);
  const holidayNames = (settings: DeliverySettings) =>
    settings.holidays.map(({ name, from }) => [name, from.name]);

  beforeAll(async () => {
    client = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-logistics-delivery',
      maxPoolSize: 3,
    });
    db = client.db(dbName);
    await releaseSchema(db, logisticsCollections, { clock, owner: 'test' });
    await holdTtls(db);
    const importId = new ObjectId();
    const place = { formerNames: [], retired: false, importId, updatedAt: clock.now() };
    await db.collection('states').insertMany([
      { _id: 27 as never, name: 'Maharashtra', ...place },
      { _id: 30 as never, name: 'Goa', ...place },
    ]);
    await db.collection('districts').insertMany([
      { _id: 490 as never, name: 'Pune', stateCode: 27, ...place },
      { _id: 491 as never, name: 'Satara', stateCode: 27, ...place },
    ]);
    const subDistrict = (code: number, name: string, districtCode: number, retired = false) => ({
      _id: code as never,
      name,
      districtCode,
      stateCode: 27,
      ...place,
      retired,
    });
    await db
      .collection('sub_districts')
      .insertMany([
        subDistrict(4185, 'Haveli', 490),
        subDistrict(4186, 'Mulshi', 490),
        subDistrict(4187, 'Old Pune', 490, true),
        ...Array.from({ length: DELIVERY_BELOW_SHOWN + 5 }, (_, i) =>
          subDistrict(5000 + i, `Satara ${String(i)}`, 491),
        ),
      ]);
    const outbox = createOutbox({
      service: 'logistics',
      subscriptions: LOGISTICS_SUBSCRIPTIONS,
      clock,
    });
    const kit = createServerKit({ clock, logger: silent, actorOf: () => undefined });
    registrations = logisticsRegistrations({
      kit,
      imports: createImports({ client, db, clock, outbox, logger: silent, jobs: () => undefined }),
      areas: createAreas({ client, db, clock, outbox }),
      pincodes: createPincodes({ client, db, clock, outbox }),
      delivery: createDelivery({ client, db, clock, outbox }),
    });
  });

  // Each test starts as the service does the first time: no settings of anyone, no audit entry.
  beforeEach(async () => {
    clock.set(NOW);
    await records().deleteMany({});
    await db.collection('outbox').deleteMany({});
  });

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  it('starts with the first settings: India’s everywhere, and Maharashtra’s own day (D-538 rule 4)', async () => {
    expect(await settingsOf('india')).toEqual({
      area: INDIA,
      above: [],
      fee: { value: FIRST_FEE, from: INDIA, above: null },
      times: { value: { cutOff: '14:00', trip: '16:00' }, from: INDIA, above: null },
      deliveryDays: { value: 1, from: INDIA, above: null },
      closedDays: { value: ['sunday'], from: INDIA, above: null },
      payOnDelivery: {
        value: { on: true, max: 300_000, firstOrderMax: 150_000 },
        from: INDIA,
        above: null,
      },
      holidays: [
        { name: 'Republic Day', date: '2026-01-26', yearly: true, from: INDIA },
        { name: 'Independence Day', date: '2026-08-15', yearly: true, from: INDIA },
        { name: 'Gandhi Jayanti', date: '2026-10-02', yearly: true, from: INDIA },
      ],
      promise: { deliveryDay: '2026-12-23', orderBefore: '2026-12-22T08:30:00.000Z' },
      version: 0,
      changedAt: null,
      changedBy: null,
      below: { total: 1, items: [{ area: MAHARASHTRA, settings: ['holidays'] }] },
    });
    const haveli = await settingsOf('haveli', ADMIN);
    expect(haveli).toMatchObject({
      area: HAVELI,
      above: [INDIA, MAHARASHTRA, PUNE],
      fee: { value: FIRST_FEE, from: INDIA, above: { value: FIRST_FEE, from: INDIA } },
      changedAt: null,
      below: { total: 0, items: [] },
    });
    expect(holidayNames(haveli)).toEqual([
      ['Republic Day', 'India'],
      ['Maharashtra Day', 'Maharashtra'],
      ['Independence Day', 'India'],
      ['Gandhi Jayanti', 'India'],
    ]);
    // Goa has no holiday of its own.
    expect(holidayNames(await settingsOf('goa'))).toHaveLength(3);
    expect(await records().countDocuments()).toBe(0);
  });

  it('puts the nearest setting in force, one by one, and says where each is from (D-538 rule 2)', async () => {
    const free = await saved('pune', 'fee', FREE);
    expect(free).toMatchObject({
      area: PUNE,
      fee: { value: FREE, from: PUNE, above: { value: FIRST_FEE, from: INDIA } },
      times: { from: INDIA },
      version: 1,
      changedAt: NOW.toISOString(),
      changedBy: MASTER.accountId,
    });
    await saved('haveli', 'times', { cutOff: '10:00', trip: '11:00' });
    await saved('maharashtra', 'fee', { amount: 2_900, freeFrom: 29_900 });

    const haveli = await settingsOf('haveli', ADMIN);
    expect(haveli.fee).toEqual({ value: FREE, from: PUNE, above: { value: FREE, from: PUNE } });
    expect(haveli.times).toEqual({
      value: { cutOff: '10:00', trip: '11:00' },
      from: HAVELI,
      above: { value: { cutOff: '14:00', trip: '16:00' }, from: INDIA },
    });
    // Haveli's cut-off has passed at 11:30, Mulshi's has not: each has its own promise.
    expect(haveli.promise).toEqual({
      deliveryDay: '2026-12-24',
      orderBefore: '2026-12-23T04:30:00.000Z',
    });
    expect((await settingsOf('mulshi')).promise?.deliveryDay).toBe('2026-12-23');
    // Satara has the state's fee, Goa India's.
    expect((await settingsOf('satara')).fee).toMatchObject({
      value: { amount: 2_900 },
      from: MAHARASHTRA,
    });
    expect((await settingsOf('goa')).fee.from).toEqual(INDIA);

    // Each level names the areas inside it with settings of their own, the widest first.
    const inside = async (area: AreaName) =>
      (await settingsOf(area)).below.items.map(({ area: { name }, settings }) => [name, settings]);
    expect(await inside('india')).toEqual([
      ['Maharashtra', ['fee', 'holidays']],
      ['Pune', ['fee']],
      ['Haveli', ['times']],
    ]);
    expect(await inside('maharashtra')).toEqual([
      ['Pune', ['fee']],
      ['Haveli', ['times']],
    ]);
    expect(await inside('pune')).toEqual([['Haveli', ['times']]]);
    expect(await inside('satara')).toEqual([]);
    expect(await inside('goa')).toEqual([]);
  });

  it('changes India for everyone who has no value of their own', async () => {
    await saved('pune', 'deliveryDays', 0);
    const india = await saved('india', 'deliveryDays', 2);
    expect(india).toMatchObject({
      deliveryDays: { value: 2, from: INDIA, above: null },
      // The other first settings stay with India's first record.
      fee: { value: FIRST_FEE },
      promise: { deliveryDay: '2026-12-24' },
      changedBy: MASTER.accountId,
    });
    expect(india.holidays).toHaveLength(3);
    expect((await settingsOf('pune')).deliveryDays).toEqual({
      value: 0,
      from: PUNE,
      above: { value: 2, from: INDIA },
    });
    expect((await settingsOf('goa')).promise?.deliveryDay).toBe('2026-12-24');
    expect((await settingsOf('haveli')).promise?.deliveryDay).toBe('2026-12-22');
  });

  it('takes an area’s own value away: the one above is in force again, and the record stays', async () => {
    await saved('pune', 'payOnDelivery', { on: false, max: 0, firstOrderMax: 0 });
    clock.advance(60_000);
    const back = await saved('pune', 'payOnDelivery', null);
    expect(back.payOnDelivery).toMatchObject({ value: { on: true }, from: INDIA });
    expect(back.changedAt).toBe(new Date(NOW.getTime() + 60_000).toISOString());
    expect((await settingsOf('maharashtra')).below).toEqual({ total: 0, items: [] });
    expect((await records().findOne({ _id: 'district:490' }))?.settings).toEqual({ holidays: [] });
    // India has nothing above it.
    expect((await save('india', 'fee', null)).status).toBe(400);
  });

  it('AC-LOGISTICS-12: adds the holidays of every level up, and a promise passes over each', async () => {
    const holiday = (name: string, date: string): Holiday => ({ name, date, yearly: false });
    await saved('haveli', 'holidays', [
      holiday('A closed road', '2026-12-24'),
      holiday('The village fair', '2026-12-23'),
    ]);
    const haveli = await settingsOf('haveli');
    expect(holidayNames(haveli)).toEqual([
      ['Republic Day', 'India'],
      ['Maharashtra Day', 'Maharashtra'],
      ['Independence Day', 'India'],
      ['Gandhi Jayanti', 'India'],
      ['The village fair', 'Haveli'],
      ['A closed road', 'Haveli'],
    ]);
    expect(haveli.promise?.deliveryDay).toBe('2026-12-25');
    expect((await settingsOf('mulshi')).promise?.deliveryDay).toBe('2026-12-23');

    // Maharashtra's first day stays with its first record, until it is taken off.
    expect(holidayNames(await saved('maharashtra', 'deliveryDays', 1))).toContainEqual([
      'Maharashtra Day',
      'Maharashtra',
    ]);
    expect(holidayNames(await saved('maharashtra', 'holidays', []))).toEqual([
      ['Republic Day', 'India'],
      ['Independence Day', 'India'],
      ['Gandhi Jayanti', 'India'],
    ]);
    // Taken off, it does not come back as a first setting.
    await saved('maharashtra', 'deliveryDays', null);
    expect((await settingsOf('india')).below.items.map(({ area }) => area.name)).toEqual([
      'Haveli',
    ]);
  });

  it('writes who changed what and why in the audit, in plain values (D-538 rule 5)', async () => {
    await saved('pune', 'fee', FREE);
    await saved('india', 'closedDays', ['wednesday', 'sunday']);
    await saved('haveli', 'holidays', [
      { name: 'The village fair', date: '2026-12-23', yearly: false },
      { name: 'Haveli Day', date: '2026-03-04', yearly: true },
    ]);
    await saved('haveli', 'holidays', [{ name: 'Haveli Day', date: '2026-03-04', yearly: true }]);
    await saved('pune', 'fee', null);
    const entries = await audits();
    expect(entries.map((entry) => entry['action'])).toEqual(
      entries.map(() => 'logistics.deliverySettings.changed'),
    );
    expect(entries[0]).toMatchObject({
      actor: { accountId: MASTER.accountId, role: 'master', app: 'master' },
      target: { type: 'delivery_settings', id: 'district:490' },
      scope: { type: 'district', id: '490' },
      reason,
      ip: '198.51.100.4',
      result: 'succeeded',
      // From above it had no value of its own; the amounts are in rupees.
      changes: [
        { field: 'fee', shown: true, before: null, after: 0 },
        { field: 'freeFrom', shown: true, before: null, after: 0 },
      ],
    });
    expect(entries[1]).toMatchObject({
      target: { type: 'delivery_settings', id: 'india' },
      scope: { type: 'global' },
      changes: [{ field: 'closedDays', shown: true, before: 'sunday', after: 'sunday, wednesday' }],
    });
    expect(entries[2]?.['changes']).toEqual([
      { field: 'holidays', shown: true, before: 0, after: 2 },
      {
        field: 'holidaysAdded',
        shown: true,
        before: null,
        after: 'Haveli Day (every 03-04), The village fair (2026-12-23)',
      },
    ]);
    expect(entries[3]?.['changes']).toEqual([
      { field: 'holidays', shown: true, before: 2, after: 1 },
      {
        field: 'holidaysRemoved',
        shown: true,
        before: null,
        after: 'The village fair (2026-12-23)',
      },
    ]);
    expect(entries[4]?.['changes']).toEqual([
      { field: 'fee', shown: true, before: 0, after: null },
      { field: 'freeFrom', shown: true, before: 0, after: null },
    ]);
  });

  it('names every one of many holidays in the audit, and says "none" for a week with no closed day', async () => {
    const many = Array.from({ length: 50 }, (_, i) => ({
      name: `The holiday number ${String(i)}`,
      date: `${String(2030 + i)}-01-01`,
      yearly: false,
    }));
    await saved('goa', 'holidays', many);
    await saved('goa', 'closedDays', []);
    await saved('goa', 'holidays', many.slice(0, 1));
    const [added, open, removed] = (await audits()).map(
      (entry) => entry['changes'] as { field: string; before: unknown; after: string }[],
    );
    const texts = many.map(({ name, date }) => `${name} (${date})`);
    const named = (changes: typeof added, key: string) =>
      (changes ?? []).filter(({ field }) => field.startsWith(key)).map(({ after }) => after);
    // Whole holidays in each value, over as many values as they need.
    expect(named(added, 'holidaysAdded').join(', ')).toBe(texts.join(', '));
    expect(named(added, 'holidaysAdded').every((text) => text.length <= 200)).toBe(true);
    expect(added?.slice(0, 3).map(({ field }) => field)).toEqual([
      'holidays',
      'holidaysAdded',
      'holidaysAdded02',
    ]);
    expect(named(removed, 'holidaysRemoved').join(', ')).toBe(texts.slice(1).join(', '));
    expect(named(removed, 'holidaysAdded')).toEqual([]);
    expect(open).toEqual([{ field: 'closedDays', shown: true, before: null, after: 'none' }]);
  });

  it('audits the largest change of holidays: every one of a full list for another', async () => {
    // As many bytes as the contract allows, in letters of three bytes, on both sides.
    const list = (letter: string, month: string) =>
      Array.from({ length: 50 }, (_, i) => ({
        name: letter.repeat(22),
        date: `${String(2030 + i)}-${month}-01`,
        yearly: false,
      }));
    await saved('goa', 'holidays', list('\u0939', '01'));
    await saved('goa', 'holidays', list('\u0928', '02'));
    const [, changes] = (await audits()).map((entry) => entry['changes'] as { field: string }[]);
    expect(changes?.filter(({ field }) => field.startsWith('holidaysAdded'))).not.toEqual([]);
    expect(changes?.filter(({ field }) => field.startsWith('holidaysRemoved'))).not.toEqual([]);
  });

  it('writes nothing when the value is the same', async () => {
    await saved('india', 'fee', FIRST_FEE);
    await saved('pune', 'fee', null);
    expect(await records().countDocuments()).toBe(0);
    await saved('pune', 'closedDays', ['monday', 'friday']);
    clock.advance(60_000);
    const again = await saved('pune', 'closedDays', ['friday', 'monday']);
    expect(again.changedAt).toBe(NOW.toISOString());
    expect(await audits()).toHaveLength(1);
  });

  it('refuses a change made from older settings, so nothing added meanwhile is lost', async () => {
    const day = (name: string, date: string): Holiday => ({ name, date, yearly: false });
    const diwali = day('Diwali', '2026-11-08');
    const { version, holidays } = await settingsOf('india');
    const first = holidays.map(({ name, date, yearly }) => ({ name, date, yearly }));
    // Two people open India's holidays; one saves Diwali, then the other a list without it.
    expect((await save('india', 'holidays', [...first, diwali], { version })).status).toBe(200);
    const late = [...first, day('Holi', '2026-03-04')];
    expect(await save('india', 'holidays', late, { version })).toMatchObject({
      status: logisticsRoutes.deliveryIndiaChange.errors.LOGISTICS_DELIVERY_CHANGED,
      body: {
        error: {
          code: 'LOGISTICS_DELIVERY_CHANGED',
          message:
            'The delivery settings of India changed after you opened this. Close it, look at them again, then make your change.',
        },
      },
    });
    expect(holidayNames(await settingsOf('india')).map(([name]) => name)).toContain('Diwali');
    expect(await audits()).toHaveLength(1);
    // The same save again, its first answer lost on the way, is no change and no refusal.
    const again = await save('india', 'holidays', [...first, diwali], { version });
    expect(again).toMatchObject({ status: 200, body: { version: version + 1 } });
    expect(await audits()).toHaveLength(1);
  });

  it('keeps one of several first changes of an area made at once, and refuses the others', async () => {
    const answers = await Promise.all([
      save('pune', 'fee', FREE, { version: 0 }),
      save('pune', 'deliveryDays', 3, { version: 0 }),
      save('pune', 'closedDays', ['monday'], { version: 0 }),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
    expect((await settingsOf('pune')).version).toBe(1);
    expect(await audits()).toHaveLength(1);
  });

  it('keeps each area to its own people, and the changes to Master', async () => {
    const statusOf = async (answer: Promise<{ status: number }>) => (await answer).status;
    // A Super Admin reads their district and its sub-districts, an Admin their own sub-district.
    expect(await statusOf(read('pune', SUPER_ADMIN))).toBe(200);
    expect(await statusOf(read('haveli', SUPER_ADMIN))).toBe(200);
    expect(await statusOf(read('satara', SUPER_ADMIN))).toBe(404);
    expect(await statusOf(read('haveli', ADMIN))).toBe(200);
    expect(await statusOf(read('mulshi', ADMIN))).toBe(404);
    // Neither changes one, though the grant has the permission: the route is Master's app's alone.
    const refused = { status: 403, body: { error: { code: 'FORBIDDEN' } } };
    expect(await save('pune', 'fee', FREE, { actor: SUPER_ADMIN })).toMatchObject(refused);
    expect(await save('haveli', 'fee', FREE, { actor: ADMIN })).toMatchObject(refused);
    // Nor does someone of Master's app without the permission, at any level.
    const reader = {
      ...MASTER,
      grants: MASTER.grants.filter(
        ({ permission }) => permission !== logisticsPermissions.deliverySettingsChange.name,
      ),
    };
    for (const area of ['india', 'maharashtra', 'pune', 'haveli'] as const) {
      expect(await statusOf(read(area, reader)), area).toBe(200);
      expect(await save(area, 'fee', FREE, { actor: reader }), area).toMatchObject(refused);
    }
    // A scope of one state reaches its places, never India or another state.
    expect(await statusOf(save('pune', 'fee', FREE, { actor: STATE_ONLY }))).toBe(200);
    expect(await statusOf(read('india', STATE_ONLY))).toBe(404);
    expect(await statusOf(save('india', 'fee', FREE, { actor: STATE_ONLY }))).toBe(404);
    expect(await statusOf(read('goa', STATE_ONLY))).toBe(404);
    expect(await statusOf(save('goa', 'fee', FREE, { actor: STATE_ONLY }))).toBe(404);
    // A change asks a fresh code; a read does not.
    const stale = { ...MASTER, stepUpUntil: NOW.getTime() - 1 };
    expect(await statusOf(read('india', stale))).toBe(200);
    for (const area of ['india', 'maharashtra', 'pune', 'haveli'] as const) {
      expect(await save(area, 'fee', FREE, { actor: stale }), area).toMatchObject({
        body: { error: { code: 'STEP_UP_REQUIRED' } },
      });
    }
    expect(await audits()).toHaveLength(1);
  });

  it('says 404 for a place that is not, and does not change a retired one', async () => {
    const nowhere = [
      ['logistics.state_delivery', { stateCode: '99' }],
      ['logistics.district_delivery', { districtCode: '9999' }],
      ['logistics.sub_district_delivery', { subDistrictCode: '9999' }],
    ] as const;
    const body = { change: { setting: 'fee', value: FREE }, version: 0, reason };
    for (const [route, params] of nowhere) {
      expect((await call(`${route}.get`, params, undefined, MASTER)).status, route).toBe(404);
      expect((await call(`${route}.change`, params, body, MASTER)).status, route).toBe(404);
    }
    expect((await read('oldPune')).status).toBe(200);
    expect(await save('oldPune', 'fee', FREE)).toMatchObject({
      status: logisticsRoutes.deliverySubDistrictChange.errors.LOGISTICS_PLACE_RETIRED,
      body: {
        error: {
          code: 'LOGISTICS_PLACE_RETIRED',
          message:
            'This place is not in the last location import, so its delivery settings do not change.',
        },
      },
    });
    expect(await records().countDocuments()).toBe(0);
  });

  it('names the first areas of many, and counts them all', async () => {
    const settings = { holidays: [], deliveryDays: 2 };
    await records().insertMany(
      Array.from({ length: DELIVERY_BELOW_SHOWN + 5 }, (_, i) => ({
        _id: `subDistrict:${String(5000 + i)}`,
        level: 'subDistrict' as const,
        code: 5000 + i,
        settings,
        version: 1,
        changedAt: NOW,
        changedBy: MASTER.accountId,
      })),
    );
    const { below } = await settingsOf('satara');
    expect(below.total).toBe(DELIVERY_BELOW_SHOWN + 5);
    expect(below.items).toHaveLength(DELIVERY_BELOW_SHOWN);
    expect(below.items[0]).toEqual({
      area: { level: 'subDistrict', code: 5000, name: 'Satara 0' },
      settings: ['deliveryDays'],
    });
    // India's list has Maharashtra first, in its place among as many.
    const india = (await settingsOf('india')).below;
    expect(india.total).toBe(DELIVERY_BELOW_SHOWN + 6);
    expect(india.items).toHaveLength(DELIVERY_BELOW_SHOWN);
    expect(india.items[0]?.area).toEqual(MAHARASHTRA);
  });

  it('lists an area where the master has it now, after an import moved it', async () => {
    await saved('haveli', 'fee', FREE);
    const inside = async (area: AreaName) =>
      (await settingsOf(area)).below.items.map(({ area: { name } }) => name);
    expect(await inside('pune')).toEqual(['Haveli']);
    const subDistricts = db.collection<SubDistrictRecord>('sub_districts');
    await subDistricts.updateOne({ _id: 4185 }, { $set: { districtCode: 491 } });
    try {
      expect(await inside('pune')).toEqual([]);
      expect(await inside('satara')).toEqual(['Haveli']);
      expect(await inside('maharashtra')).toEqual(['Haveli']);
    } finally {
      await subDistricts.updateOne({ _id: 4185 }, { $set: { districtCode: 490 } });
    }
  });

  it('AC-LOGISTICS-12: tells the public the promise and the fee of each sub-district, in one read (D-538 rule 6)', async () => {
    await saved('haveli', 'fee', FREE);
    await saved('pune', 'payOnDelivery', { on: false, max: 0, firstOrderMax: 0 });
    const places = await db
      .collection<SubDistrictRecord>('sub_districts')
      .find({ _id: { $in: [4185, 5000] } })
      .toArray();
    const promise = { deliveryDay: '2026-12-23', orderBefore: '2026-12-22T08:30:00.000Z' };
    expect(await publicDeliveryOf(db, places, clock.now())).toEqual(
      new Map([
        [4185, { promise, fee: FREE, payOnDelivery: false }],
        [5000, { promise, fee: FIRST_FEE, payOnDelivery: true }],
      ]),
    );
    expect(await publicDeliveryOf(db, [], clock.now())).toEqual(new Map());
  });

  it('promises nothing where every day is a holiday for long', async () => {
    const day = (i: number) => new Date(NOW.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    const closed = (from: number) =>
      Array.from({ length: 50 }, (_, i) => ({
        name: `Closed ${String(from + i)}`,
        date: day(from + i),
        yearly: false,
      }));
    await saved('pune', 'holidays', closed(0));
    await saved('haveli', 'holidays', closed(50));
    expect((await settingsOf('haveli')).promise).toBeNull();
    const place = await db.collection<SubDistrictRecord>('sub_districts').findOne({ _id: 4185 });
    const told = await publicDeliveryOf(db, place === null ? [] : [place], clock.now());
    expect(told.get(4185)?.promise).toBeNull();
  });

  it('finds the areas inside one by an index (docs/ARCHITECTURE.md §10.4 rule 8)', async () => {
    const queries = [
      { name: 'settings.insideIndia', area: { level: 'india' as const, code: null } },
      { name: 'settings.insideState', area: { level: 'state' as const, code: 27 } },
      { name: 'settings.insideDistrict', area: { level: 'district' as const, code: 490 } },
    ];
    for (const { name, area } of queries) {
      const filter = await settingsInside(db, area);
      expect(await queryPlanProblems(db.collection(AREA_SETTINGS), { name, filter })).toEqual([]);
    }
  });
});
