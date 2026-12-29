import { randomUUID } from 'node:crypto';

import { createMongoClient, releaseSchema } from '@beautinique/backend-mongo';
import type { Actor, Registration } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { AREA_CLOSING_MINUTES, logisticsPermissions } from '@beautinique/shared-contracts';
import { ObjectId, type Db, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { logisticsCollections } from '../src/collections.ts';
import { holdTtls, integrationRuns, MONGO_URI } from './utils/mongo.ts';
import { partsOn, type Parts } from './utils/parts.ts';

const runs = await integrationRuns('areas.int.test.ts');
const clock = createFakeClock(new Date('2026-12-21T06:00:00.000Z'));

// The clock moves past an area's closing time in these tests; the code stays fresh through it.
const fresh = () => clock.now().getTime() + 24 * 60 * 60_000;
const CLOSING_MS = AREA_CLOSING_MINUTES * 60_000;

/** An actor of an app with every area permission, in one scope. */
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
    stepUpUntil: fresh(),
    grants: Object.values(logisticsPermissions).map((permission) => ({
      role,
      permission: permission.name,
      scope,
    })),
  };
}

const MASTER = actorOf('master', 'master', { type: 'global' }, 'a');
const STATE_ADMIN = actorOf('super-admin', 'stateAdmin', { type: 'state', id: '27' }, 'f');
const SUPER_ADMIN = actorOf('super-admin', 'superAdmin', { type: 'district', id: '490' }, 'c');
const ADMIN = actorOf('admin', 'admin', { type: 'subDistrict', id: '4185' }, 'd');
const OLD_ADMIN = actorOf('admin', 'admin', { type: 'subDistrict', id: '4187' }, 'e');

const reason = 'Pune is ready for its first orders.';

const hubBody = (roster: { role: string; email: string }[]) => ({
  name: 'Haveli hub',
  addressLines: ['Plot 4, Market Yard'],
  pincode: '411037',
  phone: '02024260000',
  roster,
});

const FULL_HUB = [
  { role: 'hubManager', email: 'owner+hm@example.com' },
  { role: 'hubOperations', email: 'owner+ops@example.com' },
  { role: 'deliveryPartner', email: 'owner+dp1@example.com' },
  { role: 'deliveryPartner', email: 'owner+dp2@example.com' },
];

/** Whole after the test that asks for a third Delivery Partner, too. */
const BIGGER_HUB = [...FULL_HUB, { role: 'deliveryPartner', email: 'owner+dp3@example.com' }];

const FULL_WAREHOUSE = [
  { role: 'warehouseManager', email: 'owner+wm@example.com' },
  { role: 'receiving', email: 'owner+wm@example.com' },
  { role: 'pickPack', email: 'owner+pp@example.com' },
  { role: 'returnsQc', email: 'owner+qc@example.com' },
];

describe.skipIf(!runs)('the areas on the real MongoDB (D-529)', () => {
  const dbName = `bq_test_logistics_areas_${randomUUID().slice(0, 8)}`;
  let client: MongoClient;
  let db: Db;
  let registrations: Registration[];
  let tick: Parts['tick'];
  let requests = 0;

  const call = async (
    routeId: string,
    input: { params?: Record<string, string>; body?: unknown; actor?: Actor } = {},
  ) => {
    requests += 1;
    const registration = registrations.find((one) => one.route.id === routeId);
    if (registration === undefined) throw new Error(`No route ${routeId}.`);
    return registration.run({
      params: input.params ?? {},
      query: {},
      body: input.body,
      headers: { 'x-beautinique-client-ip': '198.51.100.4', 'user-agent': 'Mozilla/5.0 (test)' },
      requestId: `req-areas-${String(requests)}`,
      actor: input.actor ?? MASTER,
    });
  };

  /** Archives the hub that Haveli has now, asked of a place; an id nobody has when it has none. */
  const archiveHub = async (subDistrictCode = '4185') => {
    const hub = await db.collection('hubs').findOne({ subDistrictCode: 4185, archived: false });
    return call('logistics.hub.archive', {
      params: { subDistrictCode },
      body: { id: hub?._id.toHexString() ?? 'f'.repeat(24) },
      actor: ADMIN,
    });
  };
  const events = async (type: string) =>
    (await db.collection('outbox').find({ type }).sort({ _id: 1 }).toArray()).map(
      (record) => JSON.parse(String(record['payload'])) as Record<string, unknown>,
    );

  beforeAll(async () => {
    client = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-logistics-areas',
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
    await db.collection('sub_districts').insertMany([
      { _id: 4185 as never, name: 'Haveli', districtCode: 490, stateCode: 27, ...place },
      { _id: 4186 as never, name: 'Mulshi', districtCode: 490, stateCode: 27, ...place },
      {
        _id: 4187 as never,
        name: 'Old Pune',
        districtCode: 490,
        stateCode: 27,
        ...place,
        retired: true,
      },
    ]);
    ({ registrations, tick } = partsOn({ client, db, clock }));
  });

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  it('AC-LOGISTICS-2, AC-SUPER_ADMIN-1: opens Pune from the bottom: a hub and its staff, the warehouse, then the state', async () => {
    // Nothing is on: each state says what it lacks, by name.
    expect(await call('logistics.state.list')).toMatchObject({
      status: 200,
      body: {
        items: [
          { code: 30, name: 'Goa', live: false, districts: 0, gaps: ['noDistrictOn'] },
          { code: 27, name: 'Maharashtra', districts: 2, districtsOn: 0, gaps: ['noDistrictOn'] },
        ],
      },
    });
    expect(
      await call('logistics.state.switch', {
        params: { stateCode: '27' },
        body: { on: true, reason },
      }),
    ).toMatchObject({
      status: 409,
      body: {
        error: {
          code: 'LOGISTICS_AREA_NOT_READY',
          message: 'This state cannot be turned on yet. None of its districts is on yet.',
        },
      },
    });

    // The Admin's sub-district: no hub, then a hub short of its staff, then a full one.
    const turnHaveli = (on: boolean, actor = ADMIN) =>
      call('logistics.sub_district.switch', {
        params: { subDistrictCode: '4185' },
        body: { on, reason },
        actor,
      });
    expect((await turnHaveli(true)).body).toMatchObject({
      error: { message: 'This sub-district cannot be turned on yet. It has no hub yet.' },
    });
    const short = await call('logistics.hub.save', {
      params: { subDistrictCode: '4185' },
      body: hubBody(FULL_HUB.slice(0, 1).concat(FULL_HUB.slice(3))),
      actor: ADMIN,
    });
    expect(short).toMatchObject({
      status: 200,
      body: {
        subDistrictCode: 4185,
        updatedBy: ADMIN.accountId,
        short: [
          { role: 'hubOperations', has: 0, asked: 1 },
          { role: 'deliveryPartner', has: 1, asked: 2 },
        ],
      },
    });
    expect((await turnHaveli(true)).body).toMatchObject({
      error: {
        message:
          "This sub-district cannot be turned on yet. Its hub's staff list is short: Hub Operations 0/1, Delivery Partner 1/2.",
      },
    });
    // The Super Admin's district says which roles its hub is short of (D-022, D-537 rule 2).
    const districtNow = await call('logistics.district.get', {
      params: { districtCode: '490' },
      actor: SUPER_ADMIN,
    });
    expect(districtNow).toMatchObject({
      status: 200,
      body: {
        district: { gaps: ['noWarehouse', 'noSubDistrictOn'] },
        state: { code: 27, name: 'Maharashtra', on: false, districtsOn: 0 },
        warehouse: null,
        subDistricts: [
          {
            code: 4185,
            hub: true,
            short: [
              { role: 'hubOperations', has: 0, asked: 1 },
              { role: 'deliveryPartner', has: 1, asked: 2 },
            ],
            gaps: ['hubStaffShort'],
          },
          { code: 4186, hub: false, short: [], gaps: ['noHub'] },
        ],
      },
    });
    const full = await call('logistics.hub.save', {
      params: { subDistrictCode: '4185' },
      body: hubBody(FULL_HUB),
      actor: ADMIN,
    });
    expect(full).toMatchObject({
      status: 200,
      body: { id: (short.body as { id: string }).id, short: [] },
    });
    expect(await turnHaveli(true)).toMatchObject({
      status: 200,
      body: {
        code: 4185,
        switch: { on: true, changedBy: ADMIN.accountId },
        live: false,
        hub: true,
        short: [],
        gaps: [],
      },
    });

    // The Super Admin's district: its warehouse and a sub-district on.
    const turnPune = (on: boolean) =>
      call('logistics.district.switch', {
        params: { districtCode: '490' },
        body: { on, reason },
        actor: SUPER_ADMIN,
      });
    expect((await turnPune(true)).body).toMatchObject({
      error: { message: 'This district cannot be turned on yet. It has no main warehouse yet.' },
    });
    expect(
      await call('logistics.warehouse.save', {
        params: { districtCode: '490' },
        body: { ...hubBody(FULL_WAREHOUSE), name: 'Pune warehouse' },
        actor: SUPER_ADMIN,
      }),
    ).toMatchObject({ status: 200, body: { districtCode: 490, short: [] } });
    expect(await turnPune(true)).toMatchObject({
      status: 200,
      body: { code: 490, live: false, warehouse: true, subDistrictsOn: 1, gaps: [] },
    });

    // Master's state: now live, and Haveli with it.
    expect(
      await call('logistics.state.switch', {
        params: { stateCode: '27' },
        body: { on: true, reason },
      }),
    ).toMatchObject({ status: 200, body: { code: 27, live: true, districtsOn: 1, gaps: [] } });
    expect(
      await call('logistics.sub_district.get', {
        params: { subDistrictCode: '4185' },
        actor: ADMIN,
      }),
    ).toMatchObject({
      status: 200,
      body: {
        subDistrict: { live: true, pincodesToLook: 0 },
        district: { code: 490, name: 'Pune' },
        state: { code: 27, name: 'Maharashtra' },
        hub: { roster: FULL_HUB, short: [] },
      },
    });
    expect(await call('logistics.state.get', { params: { stateCode: '27' } })).toMatchObject({
      status: 200,
      body: {
        state: { live: true },
        districts: [
          {
            code: 490,
            name: 'Pune',
            live: true,
            warehouse: true,
            subDistricts: 2,
            subDistrictsOn: 1,
          },
          {
            code: 491,
            name: 'Satara',
            live: false,
            warehouse: false,
            gaps: ['noWarehouse', 'noSubDistrictOn'],
          },
        ],
      },
    });

    // Each switch told commerce's copy, in order: Haveli is live only once the state is on.
    const changed = await events('logistics.area.changed');
    expect(changed.map((event) => [event['aggregate'], event['data']])).toEqual([
      [
        { type: 'state', id: '27', version: 1 },
        { level: 'subDistrict', code: 4185, on: true, stateCode: 27, live: [], notLive: [4185] },
      ],
      [
        { type: 'state', id: '27', version: 2 },
        { level: 'district', code: 490, on: true, stateCode: 27, live: [], notLive: [4185] },
      ],
      [
        { type: 'state', id: '27', version: 3 },
        { level: 'state', code: 27, on: true, stateCode: 27, live: [4185], notLive: [] },
      ],
    ]);
  });

  it('AC-ADMIN-5, AC-SUPER_ADMIN-5: audits each change with its role and reason, and never a person of a roster', async () => {
    const audits = await events('logistics.audit.recorded');
    const data = audits.map((event) => event['data'] as Record<string, unknown>);
    expect(
      data.map((entry) => [entry['action'], (entry['actor'] as { role: string }).role]),
    ).toEqual([
      ['logistics.hub.saved', 'admin'],
      ['logistics.hub.saved', 'admin'],
      ['logistics.area.switched', 'admin'],
      ['logistics.warehouse.saved', 'superAdmin'],
      ['logistics.area.switched', 'superAdmin'],
      ['logistics.area.switched', 'master'],
    ]);
    expect(data[2]).toMatchObject({
      target: { type: 'sub_district', id: '4185' },
      scope: { type: 'subDistrict', id: '4185' },
      changes: [{ field: 'on', shown: true, before: false, after: true }],
      reason,
      ip: '198.51.100.4',
    });
    expect(data[1]?.['changes']).toEqual([
      { field: 'deliveryPartner', shown: true, before: 1, after: 2 },
      { field: 'hubOperations', shown: true, before: 0, after: 1 },
      { field: 'roster', shown: false },
    ]);
    expect(JSON.stringify(audits)).not.toContain('@example.com');
  });

  it('keeps a place in its area: an Admin sees only their sub-district, and a stale code is refused', async () => {
    expect(
      (
        await call('logistics.sub_district.get', {
          params: { subDistrictCode: '4186' },
          actor: ADMIN,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call('logistics.hub.save', {
          params: { subDistrictCode: '4186' },
          body: hubBody(FULL_HUB),
          actor: ADMIN,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call('logistics.district.get', {
          params: { districtCode: '9999' },
          actor: SUPER_ADMIN,
        })
      ).status,
    ).toBe(404);
    // A switch asks for a fresh code (D-185); a hub's record does not.
    const stale = { ...ADMIN, stepUpUntil: clock.now().getTime() };
    expect(
      (
        await call('logistics.sub_district.switch', {
          params: { subDistrictCode: '4185' },
          body: { on: false, reason },
          actor: stale,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call('logistics.hub.save', {
          params: { subDistrictCode: '4185' },
          body: hubBody(FULL_HUB),
          actor: stale,
        })
      ).status,
    ).toBe(200);
    // An Admin's app does not reach Master's state switch.
    expect(
      (
        await call('logistics.state.switch', {
          params: { stateCode: '27' },
          body: { on: false, reason },
          actor: ADMIN,
        })
      ).status,
    ).toBe(403);
  });

  it('AC-SUPER_ADMIN-2: another district is not there for a Super Admin: read, switch and warehouse', async () => {
    const params = { districtCode: '491' };
    const before = await db.collection('outbox').countDocuments();
    for (const [route, body] of [
      ['logistics.district.get', undefined],
      ['logistics.district.switch', { on: true, reason }],
      ['logistics.warehouse.save', hubBody(FULL_WAREHOUSE)],
      ['logistics.warehouse.archive', { id: 'a'.repeat(24) }],
    ] as const) {
      const answer = await call(route, { params, body, actor: SUPER_ADMIN });
      expect(answer, route).toMatchObject({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
    }
    expect(await db.collection('warehouses').countDocuments({ districtCode: 491 })).toBe(0);
    expect(await db.collection('outbox').countDocuments()).toBe(before);
    // The state above the district is out of their reach too, for its switch.
    expect(
      (
        await call('logistics.state.switch', {
          params: { stateCode: '27' },
          body: { on: false, reason },
          actor: SUPER_ADMIN,
        })
      ).status,
    ).toBe(403);
  });

  it('takes no hub for a retired place, and archives none while its switch is on', async () => {
    expect(
      await call('logistics.hub.save', {
        params: { subDistrictCode: '4187' },
        body: hubBody(FULL_HUB),
        actor: OLD_ADMIN,
      }),
    ).toMatchObject({ status: 409, body: { error: { code: 'LOGISTICS_PLACE_RETIRED' } } });
    expect(await archiveHub()).toMatchObject({
      status: 409,
      body: { error: { code: 'LOGISTICS_AREA_SWITCH_ON' } },
    });
    // A place with no hub, and the hub of another place asked of it.
    expect((await archiveHub('4186')).status).toBe(404);
    // Turning on what is on writes nothing.
    const before = await db.collection('outbox').countDocuments();
    expect(
      (
        await call('logistics.sub_district.switch', {
          params: { subDistrictCode: '4185' },
          body: { on: true, reason },
          actor: ADMIN,
        })
      ).status,
    ).toBe(200);
    expect(await db.collection('outbox').countDocuments()).toBe(before);
  });

  it('the staff list is of all of India: a role of one area does not reach it (404)', async () => {
    for (const actor of [ADMIN, SUPER_ADMIN, STATE_ADMIN]) {
      // Its own app is turned away before that (403): the plan is read in Master only.
      expect((await call('logistics.staff_plan.get', { actor })).status, actor.app).toBe(403);
      expect(
        await call('logistics.staff_plan.get', { actor: { ...actor, app: 'master' } }),
        actor.sessionId,
      ).toMatchObject({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
    }
  });

  it("shows the staff list with the live places' counts, and a short hub warns but stays on", async () => {
    expect(await call('logistics.staff_plan.get')).toMatchObject({
      status: 200,
      body: {
        plan: { hub: { deliveryPartner: 2 } },
        changedAt: null,
        liveHubs: [
          { subDistrictCode: 4185, has: { hubManager: 1, hubOperations: 1, deliveryPartner: 2 } },
        ],
        liveWarehouses: [
          {
            districtCode: 490,
            has: { warehouseManager: 1, receiving: 1, pickPack: 1, returnsQc: 1 },
          },
        ],
      },
    });
    const plan = {
      hub: { hubManager: 1, hubOperations: 1, deliveryPartner: 3 },
      warehouse: { warehouseManager: 1, receiving: 1, pickPack: 1, returnsQc: 1 },
    };
    expect(
      await call('logistics.staff_plan.change', {
        body: { plan, reason: 'More partners for the festival days.', seen: null },
      }),
    ).toMatchObject({ status: 200, body: { plan, changedBy: MASTER.accountId } });
    expect(
      await call('logistics.sub_district.get', {
        params: { subDistrictCode: '4185' },
        actor: ADMIN,
      }),
    ).toMatchObject({
      body: {
        subDistrict: { switch: { on: true }, live: true, gaps: ['hubStaffShort'] },
        hub: { short: [{ role: 'deliveryPartner', has: 2, asked: 3 }] },
      },
    });
    const [last] = (await events('logistics.audit.recorded')).slice(-1);
    expect(last?.['data']).toMatchObject({
      action: 'logistics.staffPlan.changed',
      scope: { type: 'global' },
      changes: [{ field: 'deliveryPartner', shown: true, before: 2, after: 3 }],
      reason: 'More partners for the festival days.',
    });
  });

  it('turns the state off with its last district (D-015), and the hub then archives', async () => {
    // The Super Admin's page knows it beforehand, though the state itself is out of their scope.
    expect(
      await call('logistics.district.get', {
        params: { districtCode: '490' },
        actor: SUPER_ADMIN,
      }),
    ).toMatchObject({ status: 200, body: { state: { on: true, districtsOn: 1 } } });
    expect(
      (await call('logistics.state.get', { params: { stateCode: '27' }, actor: SUPER_ADMIN }))
        .status,
    ).toBe(404);
    expect(
      await call('logistics.district.switch', {
        params: { districtCode: '490' },
        body: { on: false, reason: 'The warehouse is moving this week.' },
        actor: SUPER_ADMIN,
      }),
    ).toMatchObject({
      status: 200,
      body: { switch: { on: false, closing: { since: clock.now().toISOString() } }, live: false },
    });
    // It is closing: its state stays on until its last district is off for good (D-541 rule 5).
    expect(await call('logistics.state.get', { params: { stateCode: '27' } })).toMatchObject({
      body: { state: { switch: { on: true }, districtsOn: 0 } },
    });
    const [changed] = (await events('logistics.area.changed')).slice(-1);
    expect(changed).toMatchObject({
      aggregate: { version: 4 },
      data: { level: 'district', code: 490, on: false, live: [], notLive: [4185] },
    });
    clock.advance(CLOSING_MS);
    expect(await tick()).toContain('logistics.area.close district:490');
    expect(await call('logistics.state.get', { params: { stateCode: '27' } })).toMatchObject({
      body: {
        state: { switch: { on: false, closing: null }, live: false, districtsOn: 0 },
        districts: [{ code: 490, switch: { on: false, closing: null } }, { code: 491 }],
      },
    });
    const switched = (await events('logistics.audit.recorded'))
      .map((event) => event['data'] as Record<string, unknown>)
      .slice(-3);
    // The person turned it off; the system took it, and then its state, off for good.
    expect(
      switched.map((entry) => [entry['action'], entry['target'], entry['actor'], entry['reason']]),
    ).toEqual([
      [
        'logistics.area.switched',
        { type: 'district', id: '490' },
        expect.objectContaining({ role: 'superAdmin' }),
        'The warehouse is moving this week.',
      ],
      ['logistics.area.closed', { type: 'district', id: '490' }, null, null],
      [
        'logistics.area.closed',
        { type: 'state', id: '27' },
        null,
        'Its last district that was on went off.',
      ],
    ]);
    await call('logistics.sub_district.switch', {
      params: { subDistrictCode: '4185' },
      body: { on: false, reason },
      actor: ADMIN,
    });
    // The hub still has work to finish while its sub-district is closing.
    expect(await archiveHub()).toMatchObject({
      status: 409,
      body: {
        error: {
          code: 'LOGISTICS_AREA_SWITCH_ON',
          message: 'The sub-district is still closing. Its hub can be archived once it is off.',
        },
      },
    });
    clock.advance(CLOSING_MS);
    await tick();
    expect((await archiveHub()).status).toBe(204);
    expect(
      await call('logistics.sub_district.get', {
        params: { subDistrictCode: '4185' },
        actor: ADMIN,
      }),
    ).toMatchObject({ body: { subDistrict: { hub: false, gaps: ['noHub'] }, hub: null } });
  });

  it('an archive of a hub that is archived already is not there, though the next one is on', async () => {
    const save = () =>
      call('logistics.hub.save', {
        params: { subDistrictCode: '4185' },
        body: hubBody(BIGGER_HUB),
        actor: ADMIN,
      });
    const turn = (on: boolean) =>
      call('logistics.sub_district.switch', {
        params: { subDistrictCode: '4185' },
        body: { on, reason },
        actor: ADMIN,
      });
    const { id } = (await save()).body as { id: string };
    expect((await archiveHub()).status).toBe(204);
    await save();
    expect((await turn(true)).status).toBe(200);
    expect(
      await call('logistics.hub.archive', {
        params: { subDistrictCode: '4185' },
        body: { id },
        actor: ADMIN,
      }),
    ).toMatchObject({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
    await turn(false);
    clock.advance(CLOSING_MS);
    await tick();
    expect((await archiveHub()).status).toBe(204);
  });

  it('a switch going on and its hub archived at the same moment never leave it on without a hub', async () => {
    const hubs = db.collection('hubs');
    for (let round = 0; round < 5; round += 1) {
      expect(
        (
          await call('logistics.hub.save', {
            params: { subDistrictCode: '4185' },
            body: hubBody(BIGGER_HUB),
            actor: ADMIN,
          })
        ).status,
      ).toBe(200);
      const [turned, archived] = await Promise.all([
        call('logistics.sub_district.switch', {
          params: { subDistrictCode: '4185' },
          body: { on: true, reason },
          actor: ADMIN,
        }),
        archiveHub(),
      ]);
      const open = await hubs.findOne({ subDistrictCode: 4185, archived: false });
      if (turned.status === 200) {
        // The switch went first: the archive saw it on, and the hub it marked stays open.
        expect(archived).toMatchObject({ status: 409 });
        expect(open?.['lastOnAt']).toEqual(clock.now());
        await call('logistics.sub_district.switch', {
          params: { subDistrictCode: '4185' },
          body: { on: false, reason },
          actor: ADMIN,
        });
        clock.advance(CLOSING_MS);
        await tick();
        await archiveHub();
      } else {
        // The archive went first: the switch found no hub, and was refused for nothing else.
        expect([turned.status, archived.status]).toEqual([409, 204]);
        expect(turned.body).toMatchObject({
          error: { message: 'This sub-district cannot be turned on yet. It has no hub yet.' },
        });
        expect(open).toBeNull();
      }
    }
  });
});
