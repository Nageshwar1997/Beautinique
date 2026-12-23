import { createFakeClock } from '@beautinique/shared-clock';
import { AREA_CLOSING_MINUTES, type OpenWork } from '@beautinique/shared-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { AREA_CLOSE_RETRY_MS } from '../src/areas.ts';
import type { OpenWorkSource } from '../src/open-work.ts';
import { actorOf, openBench, type Bench } from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';
import { putPlaces } from './utils/parts.ts';

const runs = await integrationRuns('closing.int.test.ts');
const NOW = new Date('2026-12-23T06:00:00.000Z');
const clock = createFakeClock(NOW);
const MINUTE = 60_000;
const CLOSING_MS = AREA_CLOSING_MINUTES * MINUTE;

const MASTER = actorOf('master', 'master', { type: 'global' }, 'a', NOW);
const PUNE = actorOf('super-admin', 'superAdmin', { type: 'district', id: '490' }, 'b', NOW);
const HAVELI = actorOf('admin', 'admin', { type: 'subDistrict', id: '4185' }, 'c', NOW);

const reason = 'The hub is moving to a bigger place.';

// The open orders and returns of the tests, by level and code: no real source is there yet.
const work = new Map<string, OpenWork>();
const orders: OpenWorkSource = {
  name: 'orders',
  count: (level, codes) =>
    Promise.resolve(
      new Map(
        codes.flatMap((code) => {
          const open = work.get(`${level}:${String(code)}`);
          return open === undefined ? [] : [[code, { ...open, returns: 0 }] as const];
        }),
      ),
    ),
};
const returns: OpenWorkSource = {
  name: 'returns',
  count: (level, codes) =>
    Promise.resolve(
      new Map(
        codes.flatMap((code) => {
          const open = work.get(`${level}:${String(code)}`);
          return open === undefined ? [] : [[code, { ...open, orders: 0 }] as const];
        }),
      ),
    ),
};

describe.skipIf(!runs)('an area turned off closes first (D-022, D-300, D-541 rule 5)', () => {
  let bench: Bench;

  const switchDistrict = (on: boolean, code = '490') =>
    bench.call('logistics.district.switch', code === '490' ? PUNE : MASTER, {
      params: { districtCode: code },
      body: { on, reason },
    });
  const switchHaveli = (on: boolean) =>
    bench.call('logistics.sub_district.switch', HAVELI, {
      params: { subDistrictCode: '4185' },
      body: { on, reason },
    });
  const state = async () =>
    (await bench.call('logistics.state.get', MASTER, { params: { stateCode: '27' } })).body as {
      state: Record<string, unknown>;
      districts: Record<string, unknown>[];
    };
  const pendingTimers = () =>
    bench.db.collection('timers').find({ status: 'pending' }).sort({ kind: 1, ref: 1 }).toArray();

  beforeAll(async () => {
    bench = await openBench('closing', clock, [orders, returns]);
    await putPlaces(bench.db, NOW, {
      states: [[27, 'Maharashtra']],
      districts: [
        [490, 'Pune', 27],
        [491, 'Satara', 27],
      ],
      subDistricts: [
        [4185, 'Haveli', 490, 27],
        [4186, 'Mulshi', 490, 27],
        [4190, 'Karad', 491, 27],
      ],
    });
  });

  // Each test starts with Pune live through Haveli, and nothing else.
  beforeEach(async () => {
    clock.set(NOW);
    work.clear();
    for (const name of ['area_switches', 'timers', 'outbox']) {
      await bench.db.collection(name).deleteMany({});
    }
    await bench.putSwitch({ level: 'state', code: 27, state: 27 }, true);
    await bench.putSwitch({ level: 'district', code: 490, state: 27 }, true);
    await bench.putSwitch({ level: 'subDistrict', code: 4185, state: 27 }, true);
  });

  afterAll(async () => {
    await bench.close();
  });

  it('AC-SUPER_ADMIN-4: takes no new order at once, and is off after its time when nothing is open', async () => {
    const off = await switchHaveli(false);
    const offFrom = new Date(NOW.getTime() + CLOSING_MS);
    expect(off).toMatchObject({
      status: 200,
      body: {
        switch: {
          on: false,
          closing: { since: NOW.toISOString(), offFrom: offFrom.toISOString() },
        },
        live: false,
        open: { orders: 0, returns: 0 },
      },
    });
    // The event goes with the switch: checkout stops now, not in half an hour.
    expect((await bench.events('logistics.area.changed'))[0]).toMatchObject({
      actor: { type: 'account', id: HAVELI.accountId },
      data: { level: 'subDistrict', code: 4185, on: false, live: [], notLive: [] },
    });
    expect(await bench.tick()).toEqual([]);
    clock.advance(CLOSING_MS);
    expect(await bench.tick()).toEqual(['logistics.area.close subDistrict:4185']);
    expect(
      await bench.call('logistics.sub_district.get', HAVELI, {
        params: { subDistrictCode: '4185' },
      }),
    ).toMatchObject({
      body: {
        subDistrict: {
          switch: {
            on: false,
            closing: null,
            changedAt: offFrom.toISOString(),
            changedBy: HAVELI.accountId,
          },
        },
      },
    });
    // Two moments in the trail: the person's, with their reason, and the system's.
    const trail = await bench.audits();
    expect(
      trail.map((entry) => [
        entry.action,
        entry.actor?.role ?? null,
        entry.reason,
        entry.requestId === null,
      ]),
    ).toEqual([
      ['logistics.area.switched', 'admin', reason, false],
      ['logistics.area.closed', null, null, true],
    ]);
    expect(trail[0]?.changes).toEqual([
      { field: 'closing', shown: true, before: false, after: true },
      { field: 'on', shown: true, before: true, after: false },
    ]);
    expect(trail[1]?.changes).toEqual([
      { field: 'closing', shown: true, before: true, after: false },
    ]);
    // No order could come in the meantime, so the end has no event of its own.
    expect(await bench.events('logistics.area.changed')).toHaveLength(1);
  });

  it('AC-SUPER_ADMIN-4: stays closing while an order or a return is open, and goes off once they are done', async () => {
    work.set('district:490', { orders: 3, returns: 1 });
    expect(await switchDistrict(false)).toMatchObject({
      body: { open: { orders: 3, returns: 1 }, switch: { on: false } },
    });
    clock.advance(CLOSING_MS);
    await bench.tick();
    work.set('district:490', { orders: 0, returns: 1 });
    expect((await state()).districts[0]).toMatchObject({
      code: 490,
      switch: { closing: { since: NOW.toISOString() } },
      open: { orders: 0, returns: 1 },
    });
    // It is looked at again, not every minute.
    clock.advance(AREA_CLOSE_RETRY_MS - 1);
    expect(await bench.tick()).toEqual([]);
    clock.advance(1);
    expect(await bench.tick()).toEqual(['logistics.area.close district:490']);
    expect((await state()).state).toMatchObject({ switch: { on: true } });

    work.clear();
    clock.advance(AREA_CLOSE_RETRY_MS);
    await bench.tick();
    // Its last district is off for good: the state goes with it, by the system.
    expect(await state()).toMatchObject({
      state: { switch: { on: false, closing: null } },
      districts: [{ code: 490, switch: { on: false, closing: null } }, { code: 491 }],
    });
    expect((await bench.events('logistics.area.changed')).at(-1)).toMatchObject({
      actor: { type: 'system', id: 'logistics' },
      data: { level: 'state', code: 27, on: false, live: [], notLive: [4185] },
    });
    expect(await pendingTimers()).toEqual([]);
  });

  it('is kept open again in its closing time, without a new look at its hub', async () => {
    await switchHaveli(false);
    clock.advance(10 * MINUTE);
    // It has no hub record here at all: a new "Turn on" would be refused, "Keep it open" is not.
    expect(await switchHaveli(true)).toMatchObject({
      status: 200,
      body: { switch: { on: true, closing: null }, live: true, gaps: expect.any(Array) as unknown },
    });
    expect((await bench.audits('logistics.area.switched'))[1]?.changes).toEqual([
      { field: 'closing', shown: true, before: true, after: false },
      { field: 'on', shown: true, before: false, after: true },
    ]);
    expect((await pendingTimers()).map((timer) => timer['kind'] as string)).toEqual([
      'logistics.waitlist.open',
    ]);
    clock.advance(CLOSING_MS);
    await bench.tick();
    expect(await bench.audits('logistics.area.closed')).toEqual([]);

    // Off for good, it needs all it lacks again.
    await switchHaveli(false);
    clock.advance(CLOSING_MS);
    await bench.tick();
    expect(await switchHaveli(true)).toMatchObject({
      status: 409,
      body: { error: { code: 'LOGISTICS_AREA_NOT_READY' } },
    });
  });

  it('turned off twice, it closes once, from the first time', async () => {
    await switchHaveli(false);
    clock.advance(20 * MINUTE);
    expect(await switchHaveli(false)).toMatchObject({
      status: 200,
      body: { switch: { closing: { since: NOW.toISOString() } } },
    });
    expect(await bench.audits()).toHaveLength(1);
    clock.advance(10 * MINUTE);
    expect(await bench.tick()).toEqual(['logistics.area.close subDistrict:4185']);
  });

  it('keeps the state on while another of its districts is on, or still closing', async () => {
    await bench.putSwitch({ level: 'district', code: 491, state: 27 }, true);
    await switchDistrict(false);
    clock.advance(20 * MINUTE);
    await switchDistrict(false, '491');
    clock.advance(10 * MINUTE);
    expect(await bench.tick()).toEqual(['logistics.area.close district:490']);
    expect((await state()).state).toMatchObject({ switch: { on: true }, districtsOn: 0 });
    clock.advance(20 * MINUTE);
    await bench.tick();
    expect((await state()).state).toMatchObject({ switch: { on: false } });
    const [last] = (await bench.audits('logistics.area.closed')).slice(-1);
    expect(last).toMatchObject({
      target: { type: 'state', id: '27' },
      scope: { type: 'state', id: '27' },
      reason: 'Its last district that was on went off.',
    });
  });

  it('a state turned off closes on its own, and its district later finds it off', async () => {
    const off = (on: boolean) =>
      bench.call('logistics.state.switch', MASTER, {
        params: { stateCode: '27' },
        body: { on, reason },
      });
    expect(await off(false)).toMatchObject({ body: { switch: { on: false }, live: false } });
    await switchDistrict(false);
    clock.advance(CLOSING_MS);
    expect((await bench.tick()).sort()).toEqual([
      'logistics.area.close district:490',
      'logistics.area.close state:27',
    ]);
    const closed = await bench.audits('logistics.area.closed');
    expect(closed.map((entry) => entry.target.id).sort()).toEqual(['27', '490']);
  });

  it("a place the last import does not have stays in the lists until it is off, and can't come back", async () => {
    await bench.db
      .collection('sub_districts')
      .updateOne({ _id: 4185 as never }, { $set: { retired: true } });
    const codes = async () =>
      (
        (await bench.call('logistics.district.get', PUNE, { params: { districtCode: '490' } }))
          .body as { subDistricts: { code: number }[] }
      ).subDistricts.map((one) => one.code);
    try {
      await switchHaveli(false);
      expect(await codes()).toEqual([4185, 4186]);
      expect((await switchHaveli(true)).status).toBe(200);
      await switchHaveli(false);
      clock.advance(CLOSING_MS);
      await bench.tick();
      expect(await codes()).toEqual([4186]);
      expect(await switchHaveli(true)).toMatchObject({
        status: 409,
        body: { error: { code: 'LOGISTICS_PLACE_RETIRED' } },
      });
    } finally {
      await bench.db
        .collection('sub_districts')
        .updateOne({ _id: 4185 as never }, { $set: { retired: false } });
    }
  });
});
