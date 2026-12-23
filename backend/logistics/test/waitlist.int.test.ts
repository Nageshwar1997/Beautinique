import type { Actor } from '@beautinique/backend-server-kit';
import { queryPlanProblems, withTransaction } from '@beautinique/backend-mongo';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  waitlistDistrictSchema,
  WAITLIST_OPEN_MINUTES,
  WAITLIST_PINCODES_MAX,
  waitlistSummarySchema,
  type MyWaitlist,
} from '@beautinique/shared-contracts';
import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { WAITLIST, waitlistCollection } from '../src/waitlist-store.ts';
import { WAITLIST_BATCH } from '../src/waitlist.ts';
import { actorOf, openBench, type Bench } from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';
import { putPlaces } from './utils/parts.ts';

const runs = await integrationRuns('waitlist.int.test.ts');
const NOW = new Date('2026-12-23T06:00:00.000Z');
const clock = createFakeClock(NOW);
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const OPEN_MS = WAITLIST_OPEN_MINUTES * MINUTE;

const HAVELI = 4185;
const MULSHI = 4186;
const KARAD = 4190;
const KHANAPUR = 5501;

const MASTER = actorOf('master', 'master', { type: 'global' }, 'a', NOW);
const ADMIN = actorOf('admin', 'admin', { type: 'subDistrict', id: String(HAVELI) }, 'b', NOW);
const ASHA = actorOf('customer', 'customer', { type: 'self' }, 'c', NOW);
const RAVI = actorOf('customer', 'customer', { type: 'self' }, 'd', NOW);
const reason = 'Its homes are nearer to this hub.';

describe.skipIf(!runs)('the waitlist of the pincodes not served yet (D-046, D-541)', () => {
  let bench: Bench;

  const join = (actor: Actor, pincode: string, stateCode = 27) =>
    bench.call('logistics.waitlist.join', actor, { params: { pincode }, body: { stateCode } });
  const leave = (actor: Actor, pincode: string) =>
    bench.call('logistics.waitlist.leave', actor, { params: { pincode } });
  const mine = async (actor: Actor) =>
    (await bench.call('logistics.waitlist.mine', actor)).body as MyWaitlist;
  const errorOf = (answer: { status: number; body?: unknown }) => [
    answer.status,
    (answer.body as { error?: { code: string } } | undefined)?.error?.code,
  ];
  const entries = () => bench.db.collection(WAITLIST);

  /** Writes entries of made-up accounts: `people` who each wait for all of these pincodes. */
  async function wait(
    people: number,
    pincodes: readonly string[],
    { stateCode = 27, daysAgo = 0 } = {},
  ) {
    const records = Array.from({ length: people }, () => new ObjectId().toHexString()).flatMap(
      (accountId) =>
        pincodes.map((pincode, i) => ({
          accountId,
          pincode,
          stateCode,
          slot: i + 1,
          joinedAt: new Date(clock.now().getTime() - daysAgo * DAY),
        })),
    );
    await entries().insertMany(records);
  }

  /** A switch turned on as its route does it, for a place that has all it needs. */
  async function open(level: 'state' | 'district' | 'subDistrict', code: number) {
    // Closing, so that "Keep it open" turns it on without a hub: only the switch matters here.
    await bench.putSwitch({ level, code, state: 27 }, false, {
      closing: { since: clock.now(), offFrom: clock.now() },
    });
    const at = {
      state: ['logistics.state.switch', 'stateCode'],
      district: ['logistics.district.switch', 'districtCode'],
      subDistrict: ['logistics.sub_district.switch', 'subDistrictCode'],
    }[level] as [string, string];
    const answer = await bench.call(at[0], MASTER, {
      params: { [at[1]]: String(code) },
      body: { on: true, reason: 'Opened for the test of its waitlist.' },
    });
    expect(answer.status).toBe(200);
  }

  beforeAll(async () => {
    bench = await openBench('waitlist', clock);
    await putPlaces(bench.db, NOW, {
      states: [
        [27, 'Maharashtra'],
        [29, 'Karnataka'],
      ],
      districts: [
        [490, 'Pune', 27],
        [491, 'Satara', 27],
        [550, 'Belagavi', 29],
      ],
      subDistricts: [
        [HAVELI, 'Haveli', 490, 27],
        [MULSHI, 'Mulshi', 490, 27],
        [KARAD, 'Karad', 491, 27],
        [KHANAPUR, 'Khanapur', 550, 29],
      ],
    });
    await bench.putPincode('411001', { 27: HAVELI });
    await bench.putPincode('411002', { 27: HAVELI });
    await bench.putPincode('412108', { 27: MULSHI });
    await bench.putPincode('415110', { 27: KARAD });
    await bench.putPincode('411060', { 27: null });
    await bench.putPincode('411061', { 27: null });
    await bench.putPincode('416001', { 27: MULSHI, 29: KHANAPUR });
    await bench.putPincode('499999', { 27: HAVELI }, { retired: true });
  });

  beforeEach(async () => {
    clock.set(NOW);
    for (const name of [WAITLIST, 'area_switches', 'timers', 'outbox']) {
      await bench.db.collection(name).deleteMany({});
    }
    // An earlier test may have mapped it.
    await bench.db
      .collection('pincodes')
      .updateOne(
        { _id: '411060' as never },
        { $set: { primary: null, primaryBy: 'data', updatedAt: new Date(0) } },
      );
  });

  afterAll(async () => {
    await bench.close();
  });

  it('AC-LOGISTICS-13: one entry a pincode, in the state its person chose', async () => {
    expect(await join(ASHA, '412108')).toMatchObject({
      status: 200,
      body: {
        items: [
          {
            pincode: '412108',
            state: { code: 27, name: 'Maharashtra' },
            place: { subDistrict: 'Mulshi', district: 'Pune', state: 'Maharashtra' },
            joinedAt: NOW.toISOString(),
            available: false,
          },
        ],
      },
    });
    clock.advance(MINUTE);
    expect(((await join(ASHA, '412108')).body as MyWaitlist).items).toHaveLength(1);
    // A pincode of two states: the same entry moves to the other one.
    await join(ASHA, '416001', 27);
    const moved = (await join(ASHA, '416001', 29)).body as MyWaitlist;
    expect(
      moved.items.map((item) => [item.pincode, item.state.name, item.place?.district]),
    ).toEqual([
      ['412108', 'Maharashtra', 'Pune'],
      ['416001', 'Karnataka', 'Belagavi'],
    ]);
    // One with no sub-district yet may be waited for too; it has no place in words.
    expect(((await join(RAVI, '411060')).body as MyWaitlist).items[0]?.place).toBeNull();
    expect((await mine(RAVI)).items).toHaveLength(1);
    expect(await entries().countDocuments()).toBe(3);

    expect((await leave(ASHA, '412108')).status).toBe(204);
    expect((await leave(ASHA, '412108')).status).toBe(204);
    expect((await mine(ASHA)).items.map((item) => item.pincode)).toEqual(['416001']);
    expect((await mine(RAVI)).items).toHaveLength(1);
  });

  it('refuses a pincode that is unknown, no longer in use, of another state, or served already', async () => {
    for (const level of ['state', 'district', 'subDistrict'] as const) {
      await bench.putSwitch(
        { level, code: { state: 27, district: 490, subDistrict: MULSHI }[level], state: 27 },
        true,
      );
    }
    expect(errorOf(await join(ASHA, '999999'))[0]).toBe(404);
    expect(errorOf(await join(ASHA, '499999'))).toEqual([409, 'LOGISTICS_PLACE_RETIRED']);
    expect(errorOf(await join(ASHA, '411001', 29))).toEqual([409, 'LOGISTICS_PINCODE_STATE']);
    expect(errorOf(await join(ASHA, '412108'))).toEqual([409, 'LOGISTICS_WAITLIST_SERVED']);
    // Of the two states of one pincode, only one is served.
    expect(errorOf(await join(ASHA, '416001', 27))).toEqual([409, 'LOGISTICS_WAITLIST_SERVED']);
    expect((await join(ASHA, '416001', 29)).status).toBe(200);
  });

  it('holds five pincodes an account, also for joins at the same moment', async () => {
    const all = ['411001', '411002', '412108', '415110', '411060', '411061', '416001'];
    const answers = await Promise.all(all.map((pincode) => join(ASHA, pincode)));
    expect(answers.filter((answer) => answer.status === 200)).toHaveLength(WAITLIST_PINCODES_MAX);
    for (const answer of answers.filter((one) => one.status !== 200)) {
      expect(errorOf(answer)).toEqual([409, 'LOGISTICS_WAITLIST_FULL']);
    }
    const own = await mine(ASHA);
    expect(own.items).toHaveLength(WAITLIST_PINCODES_MAX);
    // One taken away makes room for one.
    const first = own.items[0]?.pincode ?? '';
    await leave(ASHA, first);
    expect((await join(ASHA, first)).status).toBe(200);
  });

  it('two joins of one pincode at the same moment are one entry', async () => {
    const answers = await Promise.all(Array.from({ length: 5 }, () => join(ASHA, '412108')));
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200, 200, 200]);
    expect(await entries().countDocuments()).toBe(1);
  });

  it('AC-LOGISTICS-13: tells each person once, thirty minutes after their pincode is live', async () => {
    await join(ASHA, '412108');
    await join(RAVI, '412108');
    await join(RAVI, '415110');
    await open('state', 27);
    await open('district', 490);
    clock.advance(OPEN_MS);
    await bench.tick();
    // The state and the district are on, the sub-district is not: nobody is told.
    expect(await bench.events('logistics.waitlist.opened')).toEqual([]);

    await open('subDistrict', MULSHI);
    expect((await mine(ASHA)).items[0]).toMatchObject({ pincode: '412108', available: true });
    clock.advance(OPEN_MS - 1);
    await bench.tick();
    expect(await bench.events('logistics.waitlist.opened')).toEqual([]);
    clock.advance(1);
    await bench.tick();
    const told = await bench.events('logistics.waitlist.opened');
    expect(told.map((event) => event['data'])).toEqual([
      { accountId: ASHA.accountId, pincode: '412108', stateCode: 27 },
      { accountId: RAVI.accountId, pincode: '412108', stateCode: 27 },
    ]);
    expect(told[0]).toMatchObject({
      producer: 'logistics',
      actor: { type: 'system', id: 'logistics' },
      aggregate: { type: 'waitlist' },
    });
    // The entry is done; the other pincode is still waited for.
    expect((await mine(ASHA)).items).toEqual([]);
    expect((await mine(RAVI)).items.map((item) => item.pincode)).toEqual(['415110']);
    clock.advance(DAY);
    await bench.tick();
    expect(await bench.events('logistics.waitlist.opened')).toHaveLength(2);
  });

  it('a switch turned on and off by mistake tells nobody', async () => {
    await join(ASHA, '412108');
    await open('state', 27);
    await open('district', 490);
    await open('subDistrict', MULSHI);
    clock.advance(10 * MINUTE);
    await bench.call('logistics.sub_district.switch', MASTER, {
      params: { subDistrictCode: String(MULSHI) },
      body: { on: false, reason: 'It was turned on by mistake.' },
    });
    clock.advance(OPEN_MS);
    await bench.tick();
    expect(await bench.events('logistics.waitlist.opened')).toEqual([]);
    expect((await mine(ASHA)).items).toHaveLength(1);

    // Kept open just before: its thirty minutes start again.
    await open('subDistrict', MULSHI);
    clock.advance(OPEN_MS - MINUTE);
    await bench.tick();
    expect(await bench.events('logistics.waitlist.opened')).toEqual([]);
    clock.advance(MINUTE);
    await bench.tick();
    expect(await bench.events('logistics.waitlist.opened')).toHaveLength(1);
  });

  it('a pincode mapped to a live sub-district opens thirty minutes after that', async () => {
    await join(ASHA, '411060');
    for (const [level, code] of [
      ['state', 27],
      ['district', 490],
      ['subDistrict', HAVELI],
    ] as const) {
      await bench.putSwitch({ level, code, state: 27 }, true, { changedAt: new Date(0) });
    }
    const answer = await bench.call('logistics.pincode.primary', ADMIN, {
      params: { pincode: '411060' },
      body: { stateCode: 27, subDistrictCode: HAVELI, reason },
    });
    expect(answer.status).toBe(204);
    clock.advance(OPEN_MS);
    expect(await bench.tick()).toEqual(['logistics.waitlist.open pincode:27:411060']);
    expect(await bench.events('logistics.waitlist.opened')).toMatchObject([
      { data: { accountId: ASHA.accountId, pincode: '411060' } },
    ]);
  });

  it('looks again at a pincode that is not live long enough, and tells more than one batch', async () => {
    await wait(WAITLIST_BATCH + 30, ['411001']);
    await open('state', 27);
    await open('district', 490);
    await open('subDistrict', HAVELI);
    // Marked "Looks right" ten minutes on: the pincode's own record changed, so it waits a little.
    clock.advance(10 * MINUTE);
    await bench.db
      .collection('pincodes')
      .updateOne({ _id: '411001' as never }, { $set: { updatedAt: clock.now() } });
    clock.advance(20 * MINUTE);
    await bench.tick();
    expect(await bench.events('logistics.waitlist.opened')).toEqual([]);
    clock.advance(10 * MINUTE);
    await bench.tick();
    await bench.tick();
    const told = await bench.events('logistics.waitlist.opened');
    expect(told).toHaveLength(WAITLIST_BATCH + 30);
    expect(
      new Set(told.map((event) => (event['data'] as { accountId: string }).accountId)).size,
    ).toBe(WAITLIST_BATCH + 30);
    expect(await entries().countDocuments()).toBe(0);
    await bench.db
      .collection('pincodes')
      .updateOne({ _id: '411001' as never }, { $set: { updatedAt: new Date(0) } });
  });

  it('shows Master each district by its people, each person once, with what it lacks', async () => {
    await wait(3, ['412108']); // Pune, new
    await wait(2, ['411001', '411002', '412108'], { daysAgo: 40 }); // Pune, once each, older
    await wait(4, ['415110', '411001']); // Satara and Pune
    await wait(2, ['411060', '411061']); // no mapping
    await wait(1, ['416001'], { stateCode: 29 });
    const answer = await bench.call('logistics.waitlist.summary', MASTER);
    const summary = waitlistSummarySchema.parse(answer.body);
    expect(summary).toMatchObject({ people: 12, pincodes: 7 });
    expect(
      summary.districts.map((row) => [
        row.state.name,
        row.district.name,
        row.district.waiting,
        row.recent,
        row.pincodes,
      ]),
    ).toEqual([
      ['Maharashtra', 'Pune', 9, 7, 3],
      ['Maharashtra', 'Satara', 4, 4, 1],
      ['Karnataka', 'Belagavi', 1, 1, 1],
    ]);
    expect(summary.districts[0]?.district.gaps).toContain('noWarehouse');
    expect(summary.unmapped).toEqual([
      {
        state: { code: 27, name: 'Maharashtra' },
        people: 2,
        recent: 2,
        pincodes: [
          { pincode: '411060', people: 2, recent: 2 },
          { pincode: '411061', people: 2, recent: 2 },
        ],
      },
    ]);

    const pune = waitlistDistrictSchema.parse(
      (
        await bench.call('logistics.waitlist.district', MASTER, {
          params: { districtCode: '490' },
        })
      ).body,
    );
    expect(pune).toMatchObject({ district: { waiting: 9 }, recent: 7 });
    expect(
      pune.subDistricts.map((row) => [row.subDistrict.name, row.people, row.recent, row.pincodes]),
    ).toEqual([
      [
        'Haveli',
        6,
        4,
        [
          { pincode: '411001', people: 6, recent: 4 },
          { pincode: '411002', people: 2, recent: 0 },
        ],
      ],
      ['Mulshi', 5, 3, [{ pincode: '412108', people: 5, recent: 3 }]],
    ]);

    // The state's own page has the same people for its districts (D-541 rule 7).
    expect(
      (await bench.call('logistics.state.get', MASTER, { params: { stateCode: '27' } })).body,
    ).toMatchObject({
      districts: [
        { code: 490, waiting: 9 },
        { code: 491, waiting: 4 },
      ],
    });
    // No account comes out of any of it.
    expect(JSON.stringify([answer.body, pune])).not.toMatch(/accountId|[a-f0-9]{24}/);
  });

  it('has nobody waiting, and an unknown district is a 404', async () => {
    expect((await bench.call('logistics.waitlist.summary', MASTER)).body).toEqual({
      people: 0,
      pincodes: 0,
      districts: [],
      unmapped: [],
    });
    expect(
      (
        await bench.call('logistics.waitlist.district', MASTER, {
          params: { districtCode: '490' },
        })
      ).body,
    ).toMatchObject({ recent: 0, subDistricts: [] });
    expect(
      (await bench.call('logistics.waitlist.district', MASTER, { params: { districtCode: '9' } }))
        .status,
    ).toBe(404);
  });

  it('reads by its indexes, and goes with its account', async () => {
    await wait(20, ['411001', '412108']);
    await join(ASHA, '412108');
    await join(RAVI, '412108');
    for (const query of [
      { name: 'waitlist.mine', filter: { accountId: ASHA.accountId } },
      { name: 'waitlist.ofState', filter: { stateCode: 27 } },
      { name: 'waitlist.ofPincode', filter: { stateCode: 27, pincode: '412108' } },
    ]) {
      expect(await queryPlanProblems(entries(), query)).toEqual([]);
    }
    const { accountDelete } = waitlistCollection;
    if (!('run' in accountDelete)) throw new Error('An account takes its entries with it.');
    await withTransaction(
      bench.client,
      (session) =>
        accountDelete.run({ db: bench.db, session, accountId: new ObjectId(ASHA.accountId) }),
      { clock },
    );
    expect((await mine(ASHA)).items).toEqual([]);
    expect((await mine(RAVI)).items).toHaveLength(1);
  });
});
