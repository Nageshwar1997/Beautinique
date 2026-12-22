import { randomUUID } from 'node:crypto';

import { createOutbox } from '@beautinique/backend-events';
import {
  createMongoClient,
  queryPlanProblems,
  releaseSchema,
  runDataMigrations,
} from '@beautinique/backend-mongo';
import { createServerKit, type Actor, type Registration } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { logisticsPermissions, type StatePincode } from '@beautinique/shared-contracts';
import { ObjectId, type Db, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AREA_SWITCHES, createAreas, type SwitchRecord } from '../src/areas.ts';
import { logisticsCollections } from '../src/collections.ts';
import { createDelivery } from '../src/delivery.ts';
import { createImports } from '../src/imports.ts';
import type { LogisticsLogger } from '../src/logger.ts';
import { pincodesOfData, pincodesOfPlace, pincodesUnmapped } from '../src/pincode-reads.ts';
import { createPincodes, pincodeStatesMigration } from '../src/pincodes.ts';
import { PINCODES, type PincodeRecord } from '../src/places.ts';
import { logisticsRegistrations } from '../src/routes.ts';
import { LOGISTICS_SUBSCRIPTIONS } from '../src/service.ts';
import { holdTtls, integrationRuns, MONGO_URI } from './utils/mongo.ts';

const runs = await integrationRuns('pincodes.int.test.ts');
const clock = createFakeClock(new Date('2026-12-22T06:00:00.000Z'));

/** What the first settings of India promise at that moment, a Tuesday before the cut-off (D-538). */
const FIRST_DELIVERY = {
  promise: { deliveryDay: '2026-12-23', orderBefore: '2026-12-22T08:30:00.000Z' },
  fee: { amount: 4_900, freeFrom: 49_900 },
  payOnDelivery: true,
};

const silent: LogisticsLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

type Scope = Actor['grants'][number]['scope'];

/** What an audit entry of a pincode is read for. */
interface AuditData {
  action: string;
  changes: unknown[];
}

/** An actor of an app with every permission of logistics but these, in each scope. */
function actorOf(
  app: Actor['app'],
  role: string,
  scopes: Scope[],
  id: string,
  without: readonly string[] = [],
): Actor {
  return {
    accountId: id.repeat(24),
    personId: id.repeat(24),
    app,
    sessionId: `ses-${role}-${id}`,
    deviceId: `dev-${role}-${id}`,
    authenticator: true,
    stepUpUntil: clock.now().getTime() + 10 * 60_000,
    grants: scopes.flatMap((scope) =>
      Object.values(logisticsPermissions)
        .filter((permission) => !without.includes(permission.name))
        .map((permission) => ({ role, permission: permission.name, scope })),
    ),
  };
}

const HAVELI = 4185;
const MULSHI = 4186;
const OLD_PUNE = 4187;
const KARAD = 4190;
const KHANAPUR = 5501;

const admin = (code: number, id: string) =>
  actorOf('admin', 'admin', [{ type: 'subDistrict', id: String(code) }], id, [
    logisticsPermissions.pincodeOverride.name,
  ]);
const MASTER = actorOf('master', 'master', [{ type: 'global' }], 'a');
const PUNE = actorOf('super-admin', 'superAdmin', [{ type: 'district', id: '490' }], 'b');
const HAVELI_ADMIN = admin(HAVELI, 'c');
const MULSHI_ADMIN = admin(MULSHI, 'd');
const KHANAPUR_ADMIN = admin(KHANAPUR, 'e');

const reason = 'The hub is nearer to most of its homes.';

describe.skipIf(!runs)('the pincodes on the real MongoDB (D-531, D-534)', () => {
  const dbName = `bq_test_logistics_pincodes_${randomUUID().slice(0, 8)}`;
  const importId = new ObjectId();
  const at = clock.now();
  let client: MongoClient;
  let db: Db;
  let registrations: Registration[];
  let requests = 0;

  const call = async (
    routeId: string,
    input: { params?: Record<string, string>; body?: unknown; actor?: Actor | 'none' } = {},
  ) => {
    requests += 1;
    const registration = registrations.find((one) => one.route.id === routeId);
    if (registration === undefined) throw new Error(`No route ${routeId}.`);
    return registration.run({
      params: input.params ?? {},
      query: {},
      body: input.body,
      headers: { 'x-beautinique-client-ip': '198.51.100.4', 'user-agent': 'Mozilla/5.0 (test)' },
      requestId: `req-pincodes-${String(requests)}`,
      actor: input.actor === 'none' ? undefined : (input.actor ?? MASTER),
    });
  };

  const record = (pincode: string) =>
    db.collection<PincodeRecord>(PINCODES).findOne({ _id: pincode });

  const audits = async (action: string) =>
    (
      await db
        .collection('outbox')
        .find({ type: 'logistics.audit.recorded' })
        .sort({ _id: 1 })
        .toArray()
    )
      .map((entry) => (JSON.parse(String(entry['payload'])) as { data: AuditData }).data)
      .filter((data) => data.action === action);

  const listOf = async (code: number, actor: Actor) => {
    const answer = await call('logistics.pincode.list', {
      params: { subDistrictCode: String(code) },
      actor,
    });
    expect(answer.status).toBe(200);
    return (answer.body as { items: StatePincode[] }).items;
  };

  const look = (pincode: string, stateCode: number, actor: Actor) =>
    call('logistics.pincode.look', { params: { pincode }, body: { stateCode }, actor });

  const lookAgain = (pincode: string, stateCode: number, actor: Actor) =>
    call('logistics.pincode.look_again', { params: { pincode }, body: { stateCode }, actor });

  const move = (
    pincode: string,
    subDistrictCode: number,
    actor: Actor,
    { stateCode = 27, outside = false } = {},
  ) =>
    call(outside ? 'logistics.pincode.override' : 'logistics.pincode.primary', {
      params: { pincode },
      body: { stateCode, subDistrictCode, reason },
      actor,
    });

  const errorOf = (answer: { status: number; body?: unknown }) => [
    answer.status,
    (answer.body as { error?: { code: string } } | undefined)?.error?.code,
  ];

  /** Turns the switches of a sub-district, its district and its state on, as they would be live. */
  async function live(code: number, district: number, state: number) {
    const switches = db.collection<SwitchRecord>(AREA_SWITCHES);
    const one = (level: SwitchRecord['level'], place: number, of: number | null) => ({
      updateOne: {
        filter: { _id: `${level}:${String(place)}` },
        update: {
          $set: {
            level,
            code: place,
            stateCode: state,
            districtCode: of,
            on: true,
            changedAt: at,
            changedBy: MASTER.accountId,
          },
        },
        upsert: true,
      },
    });
    await switches.bulkWrite([
      one('state', state, null),
      one('district', district, district),
      one('subDistrict', code, district),
    ]);
  }

  beforeAll(async () => {
    client = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-logistics-pincodes',
      maxPoolSize: 3,
    });
    db = client.db(dbName);
    await releaseSchema(db, logisticsCollections, { clock, owner: 'test' });
    await holdTtls(db);
    const place = { formerNames: [], retired: false, importId, updatedAt: at };
    await db.collection('states').insertMany([
      { _id: 27 as never, name: 'Maharashtra', ...place },
      { _id: 29 as never, name: 'Karnataka', ...place },
    ]);
    await db.collection('districts').insertMany([
      { _id: 490 as never, name: 'Pune', stateCode: 27, ...place },
      { _id: 491 as never, name: 'Satara', stateCode: 27, ...place },
      { _id: 550 as never, name: 'Belagavi', stateCode: 29, ...place },
    ]);
    const sub = (code: number, name: string, districtCode: number, stateCode: number) => ({
      _id: code as never,
      name,
      districtCode,
      stateCode,
      ...place,
    });
    await db
      .collection('sub_districts')
      .insertMany([
        sub(HAVELI, 'Haveli', 490, 27),
        sub(MULSHI, 'Mulshi', 490, 27),
        { ...sub(OLD_PUNE, 'Old Pune', 490, 27), retired: true },
        sub(KARAD, 'Karad', 491, 27),
        sub(KHANAPUR, 'Khanapur', 550, 29),
      ]);
    const pincode = (
      id: string,
      states: number[],
      subDistricts: PincodeRecord['subDistricts'],
      primary: number | null,
      extra: Partial<PincodeRecord> = {},
    ): PincodeRecord => ({
      _id: id,
      states,
      subDistricts,
      dataPrimary: primary,
      primary,
      primaryBy: 'data',
      review: subDistricts.length > 1,
      retired: false,
      importId,
      updatedAt: at,
      ...extra,
    });
    await db.collection<PincodeRecord>(PINCODES).insertMany([
      pincode('411001', [27], [{ code: HAVELI, villages: 12 }], HAVELI),
      pincode('411099', [27], [], null),
      pincode(
        '412108',
        [27],
        [
          { code: HAVELI, villages: 3 },
          { code: MULSHI, villages: 9 },
        ],
        MULSHI,
      ),
      // Of two states, as ST-1's import left them: one primary for both, no `others`.
      pincode('413999', [27, 29], [{ code: KHANAPUR, villages: 4 }], KHANAPUR),
      pincode(
        '416001',
        [27, 29],
        [
          { code: HAVELI, villages: 2 },
          { code: MULSHI, villages: 5 },
          { code: KHANAPUR, villages: 20 },
        ],
        KHANAPUR,
      ),
      pincode('499999', [27], [{ code: HAVELI, villages: 1 }], HAVELI, { retired: true }),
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

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  it('reads a pincode of two states right even before its migration', async () => {
    const rows = await listOf(HAVELI, HAVELI_ADMIN);
    expect(rows.map((row) => [row.pincode, row.primary?.name, row.review])).toEqual([
      ['411001', 'Haveli', false],
      ['412108', 'Mulshi', true],
      ['416001', 'Mulshi', true],
    ]);
    expect((await listOf(KHANAPUR, KHANAPUR_ADMIN)).map((row) => row.pincode)).toEqual([
      '413999',
      '416001',
    ]);
  });

  it('AC-LOGISTICS-1: gives each pincode of two states its primary in each, once (the migration)', async () => {
    const options = { clock, owner: 'test', batchSize: 1, opsPerSecond: 1_000 };
    expect(await runDataMigrations(db, [pincodeStatesMigration()], options)).toEqual({
      kind: 'done',
      ran: ['2026-12-pincode-states'],
    });
    expect(await record('416001')).toMatchObject({
      dataPrimary: MULSHI,
      primary: MULSHI,
      primaryBy: 'data',
      review: true,
      others: [
        { state: 29, dataPrimary: KHANAPUR, primary: KHANAPUR, primaryBy: 'data', review: false },
      ],
    });
    // None in Maharashtra: unmapped there, Khanapur's in Karnataka.
    expect(await record('413999')).toMatchObject({
      primary: null,
      review: false,
      others: [{ state: 29, primary: KHANAPUR }],
    });
    expect(await record('411001')).not.toHaveProperty('others');
    expect(await runDataMigrations(db, [pincodeStatesMigration()], options)).toEqual({
      kind: 'done',
      ran: [],
    });
  });

  it('reads every list by an index (docs/ARCHITECTURE.md §10.4 rule 8)', async () => {
    const collection = db.collection(PINCODES);
    const queries = [
      { name: 'pincodes.ofPlace', filter: pincodesOfPlace(HAVELI, 27) },
      { name: 'pincodes.unmapped', filter: pincodesUnmapped(27) },
      { name: 'pincodes.ofData', filter: pincodesOfData([HAVELI, MULSHI]) },
    ];
    for (const query of queries) expect(await queryPlanProblems(collection, query)).toEqual([]);
  });

  it('lists a sub-district’s pincodes with their places, and only to its own Admins', async () => {
    const rows = await listOf(HAVELI, HAVELI_ADMIN);
    expect(rows[2]).toEqual({
      pincode: '416001',
      state: { code: 27, name: 'Maharashtra' },
      otherStates: [{ code: 29, name: 'Karnataka' }],
      subDistricts: [
        {
          code: MULSHI,
          name: 'Mulshi',
          district: { code: 490, name: 'Pune' },
          live: false,
          villages: 5,
        },
        {
          code: HAVELI,
          name: 'Haveli',
          district: { code: 490, name: 'Pune' },
          live: false,
          villages: 2,
        },
      ],
      primary: { code: MULSHI, name: 'Mulshi', district: { code: 490, name: 'Pune' }, live: false },
      primaryBy: 'data',
      dataPrimary: MULSHI,
      review: true,
      movable: true,
    });
    for (const routeId of ['logistics.pincode.list', 'logistics.pincode.unmapped']) {
      const params = { subDistrictCode: String(HAVELI) };
      expect((await call(routeId, { params, actor: MULSHI_ADMIN })).status).toBe(404);
      expect((await call(routeId, { params, actor: 'none' })).status).toBe(401);
    }
  });

  it('lists the pincodes with no sub-district in the state (D-531 rule 4)', async () => {
    const unmapped = async (code: number, actor: Actor) =>
      (
        await call('logistics.pincode.unmapped', {
          params: { subDistrictCode: String(code) },
          actor,
        })
      ).body;
    expect(await unmapped(HAVELI, HAVELI_ADMIN)).toEqual({
      items: [
        { pincode: '411099', state: { code: 27, name: 'Maharashtra' }, otherStates: [] },
        {
          pincode: '413999',
          state: { code: 27, name: 'Maharashtra' },
          otherStates: [{ code: 29, name: 'Karnataka' }],
        },
      ],
    });
    expect(await unmapped(KHANAPUR, KHANAPUR_ADMIN)).toEqual({ items: [] });
  });

  it('says how many pincodes need a look, and refuses the switch until none does (D-531 rule 7)', async () => {
    const page = await call('logistics.sub_district.get', {
      params: { subDistrictCode: String(MULSHI) },
      actor: MULSHI_ADMIN,
    });
    expect(page.body).toMatchObject({
      subDistrict: { pincodesToLook: 2, gaps: ['noHub', 'pincodesToLook'] },
    });
    const turn = () =>
      call('logistics.sub_district.switch', {
        params: { subDistrictCode: String(MULSHI) },
        body: { on: true, reason },
        actor: MULSHI_ADMIN,
      });
    expect((await turn()).body).toMatchObject({
      error: {
        code: 'LOGISTICS_AREA_NOT_READY',
        message:
          'This sub-district cannot be turned on yet. It has no hub yet. 2 of its pincodes need a look.',
      },
    });
    // The district's page counts each of its sub-districts, by its own state's look.
    const district = await call('logistics.district.get', {
      params: { districtCode: '490' },
      actor: PUNE,
    });
    expect(
      (district.body as { subDistricts: { name: string; pincodesToLook: number }[] }).subDistricts
        .filter((sub) => sub.pincodesToLook > 0)
        .map((sub) => [sub.name, sub.pincodesToLook]),
    ).toEqual([
      ['Haveli', 2],
      ['Mulshi', 2],
    ]);
  });

  it('takes "Looks right" from an Admin of the pincode’s data, once, and audits it', async () => {
    expect((await look('416001', 27, KHANAPUR_ADMIN)).status).toBe(404);
    expect(errorOf(await look('412108', 29, MULSHI_ADMIN))).toEqual([
      409,
      'LOGISTICS_PINCODE_STATE',
    ]);
    expect((await look('411077', 27, MULSHI_ADMIN)).status).toBe(404);
    expect(errorOf(await look('499999', 27, HAVELI_ADMIN))).toEqual([
      409,
      'LOGISTICS_PLACE_RETIRED',
    ]);
    // No fresh code: it changes no pincode's place.
    const stale = { ...HAVELI_ADMIN, stepUpUntil: clock.now().getTime() };
    expect((await look('416001', 27, stale)).status).toBe(204);
    expect((await look('416001', 27, HAVELI_ADMIN)).status).toBe(204);
    expect(await record('416001')).toMatchObject({
      primary: MULSHI,
      primaryBy: 'data',
      review: false,
      others: [{ state: 29, primary: KHANAPUR }],
    });
    expect(await audits('logistics.pincode.lookedRight')).toEqual([
      expect.objectContaining({
        target: { type: 'pincode', id: '416001' },
        scope: { type: 'state', id: '27' },
        changes: [{ field: 'review', shown: true, before: true, after: false }],
        reason: null,
      }),
    ]);
  });

  it('takes "Looks right" back with "Look again", in that state alone, once, and audits it (D-536)', async () => {
    const toLookOf = async (code: number) => {
      const answer = await call('logistics.sub_district.get', {
        params: { subDistrictCode: String(code) },
      });
      return (answer.body as { subDistrict: { pincodesToLook: number } }).subDistrict
        .pincodesToLook;
    };
    const before = [await toLookOf(HAVELI), await toLookOf(MULSHI)];
    // Refused as "Looks right" is: out of the actor's areas, another state, a retired pincode.
    expect((await lookAgain('416001', 27, KHANAPUR_ADMIN)).status).toBe(404);
    expect(errorOf(await lookAgain('412108', 29, MULSHI_ADMIN))).toEqual([
      409,
      'LOGISTICS_PINCODE_STATE',
    ]);
    expect(errorOf(await lookAgain('499999', 27, HAVELI_ADMIN))).toEqual([
      409,
      'LOGISTICS_PLACE_RETIRED',
    ]);
    // One sub-district in the data of that state, or none, has nothing to choose from.
    for (const [pincode, stateCode] of [
      ['411001', 27],
      ['416001', 29],
    ] as const) {
      expect(errorOf(await lookAgain(pincode, stateCode, MASTER)), pincode).toEqual([
        409,
        'LOGISTICS_PINCODE_ONE_PLACE',
      ]);
    }
    expect(await audits('logistics.pincode.lookAgain')).toEqual([]);

    // No fresh code, and the same again changes nothing and writes no second entry.
    const stale = { ...MULSHI_ADMIN, stepUpUntil: clock.now().getTime() };
    expect((await lookAgain('416001', 27, stale)).status).toBe(204);
    expect((await lookAgain('416001', 27, HAVELI_ADMIN)).status).toBe(204);
    expect(await record('416001')).toMatchObject({
      primary: MULSHI,
      primaryBy: 'data',
      review: true,
      others: [{ state: 29, primary: KHANAPUR, review: false }],
    });
    expect([await toLookOf(HAVELI), await toLookOf(MULSHI)]).toEqual(
      before.map((count) => count + 1),
    );
    const [entry, ...more] = await audits('logistics.pincode.lookAgain');
    expect(more).toEqual([]);
    expect(entry).toMatchObject({
      actor: { accountId: MULSHI_ADMIN.accountId, role: 'admin' },
      target: { type: 'pincode', id: '416001' },
      scope: { type: 'state', id: '27' },
      changes: [{ field: 'review', shown: true, before: false, after: true }],
      reason: null,
    });

    // Looked at once more, it is right again.
    expect((await look('416001', 27, HAVELI_ADMIN)).status).toBe(204);
    expect(await record('416001')).toMatchObject({ primary: MULSHI, review: false });
    expect([await toLookOf(HAVELI), await toLookOf(MULSHI)]).toEqual(before);
    expect(await audits('logistics.pincode.lookedRight')).toHaveLength(2);
  });

  it('AC-ADMIN-5: moves a primary among the data’s sub-districts, with a fresh code and a reason', async () => {
    const stale = { ...HAVELI_ADMIN, stepUpUntil: clock.now().getTime() };
    expect((await move('412108', HAVELI, stale)).status).toBe(403);
    expect(errorOf(await move('412108', KARAD, HAVELI_ADMIN))).toEqual([
      409,
      'LOGISTICS_PRIMARY_OUTSIDE_DATA',
    ]);
    expect(errorOf(await move('412108', KHANAPUR, HAVELI_ADMIN))).toEqual([
      409,
      'LOGISTICS_PINCODE_STATE',
    ]);
    expect(errorOf(await move('412108', OLD_PUNE, HAVELI_ADMIN))).toEqual([
      409,
      'LOGISTICS_PLACE_RETIRED',
    ]);
    expect((await move('412108', HAVELI, KHANAPUR_ADMIN)).status).toBe(404);
    expect((await move('412108', HAVELI, HAVELI_ADMIN)).status).toBe(204);
    // The same again changes nothing, and writes no second entry.
    expect((await move('412108', HAVELI, HAVELI_ADMIN)).status).toBe(204);
    expect(await record('412108')).toMatchObject({
      dataPrimary: MULSHI,
      primary: HAVELI,
      primaryBy: 'admin',
      review: false,
    });
    const [entry, ...more] = await audits('logistics.pincode.primaryChanged');
    expect(more).toEqual([]);
    expect(entry).toMatchObject({
      actor: { accountId: HAVELI_ADMIN.accountId, role: 'admin' },
      target: { type: 'pincode', id: '412108' },
      scope: { type: 'state', id: '27' },
      reason,
    });
    expect(entry?.changes).toEqual(
      expect.arrayContaining([
        { field: 'primary', shown: true, before: MULSHI, after: HAVELI },
        { field: 'primaryBy', shown: true, before: 'data', after: 'admin' },
        { field: 'review', shown: true, before: true, after: false },
      ]),
    );
    // Still in its data, so still on Mulshi's page.
    expect((await listOf(MULSHI, MULSHI_ADMIN)).map((row) => row.pincode)).toContain('412108');
  });

  it('changes one state of a pincode of two, and leaves the other', async () => {
    expect((await move('416001', HAVELI, HAVELI_ADMIN)).status).toBe(204);
    expect(await record('416001')).toMatchObject({
      primary: HAVELI,
      primaryBy: 'admin',
      others: [{ state: 29, primary: KHANAPUR, primaryBy: 'data' }],
    });
  });

  it('a pincode served by its live primary moves only by that sub-district’s Admin or above (D-534 rule 3)', async () => {
    await live(HAVELI, 490, 27);
    const seen = (await listOf(MULSHI, MULSHI_ADMIN)).find((row) => row.pincode === '412108');
    expect(seen).toMatchObject({ primary: { name: 'Haveli', live: true }, movable: false });
    const refused = await move('412108', MULSHI, MULSHI_ADMIN);
    expect(errorOf(refused)).toEqual([409, 'LOGISTICS_PRIMARY_LIVE_ELSEWHERE']);
    expect(refused.body).toMatchObject({
      error: { message: 'Haveli serves this pincode now. Its Admin can move it.' },
    });
    // Its own Admin moves it away; the district's Super Admin could too.
    expect((await move('412108', MULSHI, HAVELI_ADMIN)).status).toBe(204);
    expect((await move('412108', HAVELI, PUNE)).status).toBe(204);
  });

  it('maps an unmapped pincode only on a sub-district of the asker’s own', async () => {
    expect((await move('411099', HAVELI, MULSHI_ADMIN)).status).toBe(404);
    expect((await move('411099', MULSHI, MULSHI_ADMIN)).status).toBe(204);
    expect(await record('411099')).toMatchObject({ primary: MULSHI, primaryBy: 'admin' });
    // Mulshi serves it with no data of its own: it is on its page, and gone from the list.
    const row = (await listOf(MULSHI, MULSHI_ADMIN)).find((one) => one.pincode === '411099');
    expect(row).toMatchObject({ subDistricts: [], dataPrimary: null, primary: { name: 'Mulshi' } });
    // Mapped but not live there: another Admin takes it on theirs.
    expect((await move('411099', HAVELI, HAVELI_ADMIN)).status).toBe(204);
    expect(errorOf(await move('411099', MULSHI, MULSHI_ADMIN))).toEqual([
      409,
      'LOGISTICS_PRIMARY_LIVE_ELSEWHERE',
    ]);
    // The Maharashtra side of a pincode of two states, with Karnataka's left as it is.
    expect((await move('413999', MULSHI, MULSHI_ADMIN)).status).toBe(204);
    expect(await record('413999')).toMatchObject({
      primary: MULSHI,
      others: [{ state: 29, primary: KHANAPUR }],
    });
  });

  it('gives a pincode to a sub-district outside its data only by a role above (D-534 rule 4)', async () => {
    expect((await move('411001', MULSHI, HAVELI_ADMIN, { outside: true })).status).toBe(403);
    expect((await move('411001', KARAD, PUNE, { outside: true })).status).toBe(404);
    expect((await move('411001', MULSHI, PUNE, { outside: true })).status).toBe(204);
    expect(await record('411001')).toMatchObject({
      dataPrimary: HAVELI,
      primary: MULSHI,
      primaryBy: 'admin',
    });
    expect((await move('411001', KARAD, MASTER, { outside: true })).status).toBe(204);
    expect(errorOf(await move('411001', KHANAPUR, MASTER, { outside: true }))).toEqual([
      409,
      'LOGISTICS_PINCODE_STATE',
    ]);
  });

  it('gives an Admin their sub-districts, and a role above the walk from the states (D-534 rule 1)', async () => {
    const mine = async (actor: Actor) => (await call('logistics.area.mine', { actor })).body;
    const haveli = {
      code: HAVELI,
      name: 'Haveli',
      district: { code: 490, name: 'Pune' },
      state: { code: 27, name: 'Maharashtra' },
    };
    expect(await mine(HAVELI_ADMIN)).toEqual({ wide: false, subDistricts: [haveli] });
    const several = actorOf(
      'admin',
      'admin',
      [
        { type: 'subDistrict', id: String(HAVELI) },
        { type: 'subDistrict', id: String(KHANAPUR) },
        { type: 'subDistrict', id: String(OLD_PUNE) },
      ],
      'f',
    );
    expect(
      ((await mine(several)) as { subDistricts: { name: string }[] }).subDistricts.map(
        (one) => one.name,
      ),
    ).toEqual(['Khanapur', 'Haveli']);
    expect(await mine(PUNE)).toMatchObject({
      wide: false,
      subDistricts: [{ name: 'Haveli' }, { name: 'Mulshi' }],
    });
    expect(await mine(MASTER)).toEqual({ wide: true, subDistricts: [] });
    const state = actorOf('master', 'manager', [{ type: 'state', id: '27' }], '1');
    expect(await mine(state)).toEqual({ wide: true, subDistricts: [] });
  });

  it("tells where a pincode is, for a hub's or a warehouse's address (D-537 rule 5)", async () => {
    const places = (pincode: string, actor: Actor) =>
      call('logistics.pincode.places', { params: { pincode }, actor });
    const pune = { code: 490, name: 'Pune' };
    expect(await places('412108', PUNE)).toMatchObject({
      status: 200,
      body: {
        pincode: '412108',
        known: true,
        states: [
          {
            state: { code: 27, name: 'Maharashtra' },
            subDistricts: [
              { code: HAVELI, name: 'Haveli', district: pune },
              { code: MULSHI, name: 'Mulshi', district: pune },
            ],
          },
        ],
      },
    });
    expect(await places('413999', HAVELI_ADMIN)).toMatchObject({
      status: 200,
      body: {
        known: true,
        states: [
          { state: { code: 27 }, subDistricts: [] },
          {
            state: { code: 29, name: 'Karnataka' },
            subDistricts: [{ code: KHANAPUR, district: { code: 550, name: 'Belagavi' } }],
          },
        ],
      },
    });
    // One the last import retired, and one the master never had, are the same: not known.
    for (const pincode of ['499999', '999999']) {
      expect(await places(pincode, PUNE), pincode).toMatchObject({
        status: 200,
        body: { pincode, known: false, states: [] },
      });
    }
    // It has no use in Master, and none without a sign-in.
    expect((await places('412108', MASTER)).status).toBe(403);
    expect(
      (await call('logistics.pincode.places', { params: { pincode: '412108' }, actor: 'none' }))
        .status,
    ).toBe(401);
  });

  it("refuses a hub's and a warehouse's pincode of another state, and takes one it only doubts (D-537 rule 5)", async () => {
    const site = (pincode: string, role: string) => ({
      name: 'Pune site',
      addressLines: ['Plot 4, Market Yard'],
      pincode,
      phone: '02024260000',
      roster: [{ role, email: 'owner+wm@example.com' }],
    });
    const warehouse = (pincode: string) =>
      call('logistics.warehouse.save', {
        params: { districtCode: '490' },
        body: site(pincode, 'warehouseManager'),
        actor: PUNE,
      });
    const hub = (pincode: string) =>
      call('logistics.hub.save', {
        params: { subDistrictCode: String(HAVELI) },
        body: site(pincode, 'hubManager'),
        actor: HAVELI_ADMIN,
      });
    await db.collection<PincodeRecord>(PINCODES).insertOne({
      _id: '590001',
      states: [29],
      subDistricts: [{ code: KHANAPUR, villages: 3 }],
      dataPrimary: KHANAPUR,
      primary: KHANAPUR,
      primaryBy: 'data',
      review: false,
      retired: false,
      importId,
      updatedAt: at,
    });
    for (const [save, what] of [
      [warehouse, 'warehouse'],
      [hub, 'hub'],
    ] as const) {
      expect(await save('590001'), what).toMatchObject({
        status: 422,
        body: {
          error: {
            code: 'LOGISTICS_SITE_PINCODE_STATE',
            message: `The pincode of this ${what} is in another state.`,
            details: {
              issues: [
                {
                  path: 'pincode',
                  message: 'This pincode is in Karnataka, not in Maharashtra.',
                },
              ],
            },
          },
        },
      });
    }
    expect(await db.collection('warehouses').countDocuments({ pincode: '590001' })).toBe(0);
    expect(await db.collection('hubs').countDocuments({ pincode: '590001' })).toBe(0);
    // Here, of two states, of no sub-district, retired, and not in the master: each saves.
    for (const pincode of ['411001', '413999', '411099', '499999', '999999']) {
      expect((await warehouse(pincode)).status, pincode).toBe(200);
      expect((await hub(pincode)).status, pincode).toBe(200);
    }
  });

  it('AC-LOGISTICS-1: tells anyone whether a pincode is served, by state, and nothing of a hub (D-531 rule 6)', async () => {
    const check = async (pincode: string) =>
      call('logistics.pincode.check', { params: { pincode }, actor: 'none' });
    expect(await check('412108')).toMatchObject({
      status: 200,
      body: {
        status: 'known',
        pincode: '412108',
        states: [
          {
            state: { code: 27, name: 'Maharashtra' },
            place: { subDistrict: 'Haveli', district: 'Pune', state: 'Maharashtra' },
            available: true,
            delivery: FIRST_DELIVERY,
          },
        ],
      },
    });
    expect((await check('416001')).body).toMatchObject({
      states: [
        { available: true, delivery: FIRST_DELIVERY },
        {
          state: { code: 29 },
          place: { subDistrict: 'Khanapur' },
          available: false,
          delivery: null,
        },
      ],
    });
    expect((await check('499999')).body).toEqual({ status: 'retired', pincode: '499999' });
    expect((await check('411077')).body).toEqual({ status: 'unknown', pincode: '411077' });
    expect((await check('04110')).status).toBe(400);
  });
});
