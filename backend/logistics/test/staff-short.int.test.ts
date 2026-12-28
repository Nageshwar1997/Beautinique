import { createFakeClock } from '@beautinique/shared-clock';
import {
  AREA_CLOSING_MINUTES,
  DEFAULT_STAFF_PLAN,
  STAFF_SHORT_MINUTES,
  staffShortChangedEvent,
} from '@beautinique/shared-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { STAFF_SHORT_BATCH, STAFF_SHORT_TIMER } from '../src/staff-short.ts';
import { actorOf, openBench, type Bench } from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';
import { putPlaces } from './utils/parts.ts';

const runs = await integrationRuns('staff-short.int.test.ts');
const NOW = new Date('2026-12-28T06:00:00.000Z');
const clock = createFakeClock(NOW);
const MINUTE = 60_000;
const SHORT_MS = STAFF_SHORT_MINUTES * MINUTE;

const MASTER = actorOf('master', 'master', { type: 'global' }, 'a', NOW);
const PUNE = actorOf('super-admin', 'superAdmin', { type: 'district', id: '490' }, 'b', NOW);
const HAVELI = actorOf('admin', 'admin', { type: 'subDistrict', id: '4185' }, 'c', NOW);

const reason = 'The staff list follows the work.';

type Seat = { role: string; email: string };
const HUB: Seat[] = [
  { role: 'hubManager', email: 'hm@example.com' },
  { role: 'hubOperations', email: 'ops@example.com' },
  { role: 'deliveryPartner', email: 'dp1@example.com' },
  { role: 'deliveryPartner', email: 'dp2@example.com' },
];
const WAREHOUSE: Seat[] = [
  { role: 'warehouseManager', email: 'wm@example.com' },
  { role: 'receiving', email: 'rc@example.com' },
  { role: 'pickPack', email: 'pp@example.com' },
  { role: 'returnsQc', email: 'qc@example.com' },
];
/** A roster without the seats of some people. */
const without = (roster: Seat[], ...gone: string[]) =>
  roster.filter((seat) => !gone.includes(seat.email.split('@')[0] ?? ''));

describe.skipIf(!runs)('a place short of staff (D-022, D-549)', () => {
  let bench: Bench;

  const body = (roster: Seat[], name = 'Haveli hub') => ({
    name,
    addressLines: ['Plot 4, Market Yard'],
    pincode: '411037',
    phone: '02024260000',
    roster,
  });
  const saveHub = async (roster: Seat[], name?: string) => {
    expect(
      await bench.call('logistics.hub.save', HAVELI, {
        params: { subDistrictCode: '4185' },
        body: body(roster, name),
      }),
    ).toMatchObject({ status: 200 });
  };
  const saveWarehouse = async (roster: Seat[]) => {
    expect(
      await bench.call('logistics.warehouse.save', PUNE, {
        params: { districtCode: '490' },
        body: body(roster, 'Pune warehouse'),
      }),
    ).toMatchObject({ status: 200 });
  };
  const switchHaveli = (on: boolean) =>
    bench.call('logistics.sub_district.switch', HAVELI, {
      params: { subDistrictCode: '4185' },
      body: { on, reason },
    });
  const changePlan = async (hub: Partial<Record<string, number>>, warehouse = {}) => {
    expect(
      await bench.call('logistics.staff_plan.change', MASTER, {
        body: {
          plan: {
            hub: { ...DEFAULT_STAFF_PLAN.hub, ...hub },
            warehouse: { ...DEFAULT_STAFF_PLAN.warehouse, ...warehouse },
          },
          reason,
          // The list of the tests is the default: nobody has changed it yet.
          seen: null,
        },
      }),
    ).toMatchObject({ status: 200 });
  };
  /** What was told, oldest first; each is an event the contract takes. */
  const told = async () =>
    (await bench.events('logistics.staffShort.changed')).map((event) => {
      const { aggregate, data } = staffShortChangedEvent.schema.parse(event);
      return {
        version: aggregate.version,
        name: data.name,
        short: data.short.map(({ role, has, asked }) => `${role} ${String(has)}/${String(asked)}`),
      };
    });
  const pending = () =>
    bench.db
      .collection('timers')
      .find({ kind: STAFF_SHORT_TIMER, status: 'pending' })
      .sort({ ref: 1 })
      .toArray();
  const after = async (ms: number) => {
    clock.advance(ms);
    return (await bench.tick()).filter((ran) => ran.startsWith(STAFF_SHORT_TIMER));
  };

  beforeAll(async () => {
    bench = await openBench('staff-short', clock);
    await putPlaces(bench.db, NOW, {
      states: [[27, 'Maharashtra']],
      districts: [[490, 'Pune', 27]],
      subDistricts: [
        [4185, 'Haveli', 490, 27],
        [4186, 'Mulshi', 490, 27],
      ],
    });
  });

  // Each test starts with Pune and Haveli live and whole, and nothing told.
  beforeEach(async () => {
    clock.set(NOW);
    for (const name of ['area_switches', 'timers', 'outbox', 'hubs', 'warehouses', 'staff_plans']) {
      await bench.db.collection(name).deleteMany({});
    }
    await saveHub(HUB);
    await saveWarehouse(WAREHOUSE);
    await bench.putSwitch({ level: 'state', code: 27, state: 27 }, true);
    await bench.putSwitch({ level: 'district', code: 490, state: 27 }, true);
    await bench.putSwitch({ level: 'subDistrict', code: 4185, state: 27 }, true);
  });

  afterAll(async () => {
    await bench.close();
  });

  it('is told once, after it has been short for half an hour, with the place and the count', async () => {
    await saveHub(without(HUB, 'dp2'));
    expect(await after(SHORT_MS - 1)).toEqual([]);
    expect(await after(1)).toEqual([`${STAFF_SHORT_TIMER} subDistrict:4185`]);

    const [event, ...more] = await bench.events('logistics.staffShort.changed');
    expect(more).toEqual([]);
    const hub = await bench.db.collection('hubs').findOne({ subDistrictCode: 4185 });
    expect(event).toMatchObject({
      actor: { type: 'system', id: 'logistics' },
      aggregate: { type: 'hub', id: hub?._id.toHexString(), version: 1 },
      data: {
        site: 'hub',
        name: 'Haveli hub',
        stateCode: 27,
        districtCode: 490,
        subDistrictCode: 4185,
        short: [{ role: 'deliveryPartner', has: 1, asked: 2 }],
      },
    });
    // No person of the roster is in it.
    expect(JSON.stringify(event)).not.toContain('@');

    // The hub goes on, and nobody is told again of the same.
    expect((await after(24 * 60 * MINUTE)).length).toBe(0);
    await saveHub(without(HUB, 'dp2'), 'Haveli hub 2');
    await after(SHORT_MS);
    expect(await told()).toHaveLength(1);
  });

  it('tells nobody when the seat is filled within the half hour', async () => {
    await saveHub(without(HUB, 'dp2'));
    clock.advance(20 * MINUTE);
    await saveHub(HUB);
    expect(await pending()).toEqual([]);
    await after(SHORT_MS);
    expect(await told()).toEqual([]);
  });

  it('keeps the time of the first shortfall when the record is saved again', async () => {
    await saveHub(without(HUB, 'dp2'));
    clock.advance(20 * MINUTE);
    await saveHub(without(HUB, 'dp2'), 'Haveli hub 2');
    await after(10 * MINUTE);
    expect(await told()).toEqual([
      { version: 1, name: 'Haveli hub 2', short: ['deliveryPartner 1/2'] },
    ]);
  });

  it('is told again when it grows, and once more after a part was filled and left again', async () => {
    await saveHub(without(HUB, 'dp2'));
    await after(SHORT_MS);
    // Another role: news. Its line has the whole shortfall.
    await saveHub(without(HUB, 'dp2', 'ops'));
    await after(SHORT_MS);
    // One of the two is back: no news.
    await saveHub(without(HUB, 'dp2'));
    await after(SHORT_MS);
    expect((await told()).map(({ short }) => short)).toEqual([
      ['deliveryPartner 1/2'],
      ['hubOperations 0/1', 'deliveryPartner 1/2'],
    ]);
    // The same one leaves again: news again.
    await saveHub(without(HUB, 'dp2', 'ops'));
    await after(SHORT_MS);
    expect((await told()).map(({ version }) => version)).toEqual([1, 2, 3]);
  });

  it('puts the news right at once when the staff is whole, and tells of the next one anew', async () => {
    await saveHub(without(HUB, 'dp2'));
    await after(SHORT_MS);
    await saveHub(HUB);
    expect(await told()).toEqual([
      { version: 1, name: 'Haveli hub', short: ['deliveryPartner 1/2'] },
      { version: 2, name: 'Haveli hub', short: [] },
    ]);
    expect((await bench.events('logistics.staffShort.changed'))[1]).toMatchObject({
      actor: { type: 'account', id: HAVELI.accountId },
    });
    await saveHub(without(HUB, 'dp2'));
    await after(SHORT_MS);
    expect((await told()).map(({ version }) => version)).toEqual([1, 2, 3]);
  });

  it("tells of a district's main warehouse the same way", async () => {
    await saveWarehouse(without(WAREHOUSE, 'qc'));
    await after(SHORT_MS);
    expect((await bench.events('logistics.staffShort.changed'))[0]).toMatchObject({
      aggregate: { type: 'warehouse', version: 1 },
      data: {
        site: 'warehouse',
        name: 'Pune warehouse',
        districtCode: 490,
        subDistrictCode: null,
        short: [{ role: 'returnsQc', has: 0, asked: 1 }],
      },
    });
  });

  it('asks nothing of a place that is closing or off, and ends its news as it is turned off', async () => {
    await saveHub(without(HUB, 'dp2'));
    await after(SHORT_MS);
    expect(await switchHaveli(false)).toMatchObject({ status: 200 });
    expect((await told()).at(-1)).toEqual({ version: 2, name: 'Haveli hub', short: [] });
    expect((await bench.events('logistics.staffShort.changed')).at(-1)).toMatchObject({
      actor: { type: 'account', id: HAVELI.accountId },
    });
    await saveHub(without(HUB, 'dp2', 'ops'));
    expect(await pending()).toEqual([]);
    await after(AREA_CLOSING_MINUTES * MINUTE);
    expect(await told()).toHaveLength(2);
    // Off: a roster with nobody in it is nobody's news.
    await saveHub([]);
    await after(SHORT_MS);
    expect(await told()).toHaveLength(2);
  });

  it('looks at a place that is kept open: its staff may have left while it was closing', async () => {
    await switchHaveli(false);
    await saveHub(without(HUB, 'ops'));
    clock.advance(5 * MINUTE);
    expect(await switchHaveli(true)).toMatchObject({ status: 200 });
    // Its half hour is a new one, from the moment it was kept open.
    expect(await after(SHORT_MS - 1)).toEqual([]);
    expect(await told()).toEqual([]);
    await after(1);
    expect((await told()).map(({ short }) => short)).toEqual([['hubOperations 0/1']]);
  });

  it('tells again of a place that was told of, turned off and kept open with the same staff', async () => {
    await saveHub(without(HUB, 'dp2'));
    await after(SHORT_MS);
    await switchHaveli(false);
    clock.advance(5 * MINUTE);
    await switchHaveli(true);
    await after(SHORT_MS);
    expect((await told()).map(({ version, short }) => [version, short])).toEqual([
      [1, ['deliveryPartner 1/2']],
      [2, []],
      [3, ['deliveryPartner 1/2']],
    ]);
  });

  it('turned off as its half hour ends: whichever is first, no news of it stays', async () => {
    for (let round = 0; round < 8; round += 1) {
      await saveHub(HUB);
      await saveHub(without(HUB, 'dp2'));
      clock.advance(SHORT_MS);
      const [turned] = await Promise.all([switchHaveli(false), bench.tick()]);
      expect(turned.status).toBe(200);
      const hub = await bench.db.collection('hubs').findOne({ subDistrictCode: 4185 });
      expect((hub?.['told'] as { missing: unknown } | undefined)?.missing ?? null).toBeNull();
      expect((await told()).at(-1)?.short ?? []).toEqual([]);
      await switchHaveli(true);
    }
  });

  it('kept open as its staff is saved: whichever is first, its half hour runs', async () => {
    for (let round = 0; round < 5; round += 1) {
      await saveHub(HUB);
      await switchHaveli(false);
      clock.advance(MINUTE);
      const [kept] = await Promise.all([switchHaveli(true), saveHub(without(HUB, 'ops'))]);
      expect(kept.status).toBe(200);
      expect((await pending()).map((timer) => String(timer['ref']))).toEqual(['subDistrict:4185']);
    }
  });

  it('a place whose time was running when it was turned off is not told of', async () => {
    await saveHub(without(HUB, 'dp2'));
    clock.advance(10 * MINUTE);
    await switchHaveli(false);
    await after(SHORT_MS);
    expect(await told()).toEqual([]);
  });

  it("tells of every place that is on when Master's list asks for more, half an hour later", async () => {
    // Mulshi has a hub as whole as Haveli's was, but is off.
    await bench.db.collection('hubs').insertOne({
      ...(await bench.db.collection('hubs').findOne({ subDistrictCode: 4185 })),
      _id: undefined as never,
      subDistrictCode: 4186,
      name: 'Mulshi hub',
    });
    await changePlan({ deliveryPartner: 3 }, { pickPack: 2 });
    expect(await after(SHORT_MS - 1)).toEqual([]);
    // The hubs in one run, the warehouses in the next.
    expect(await after(1)).toEqual([`${STAFF_SHORT_TIMER} plan`]);
    expect(await after(MINUTE)).toEqual([`${STAFF_SHORT_TIMER} plan:district:0`]);
    expect((await told()).map(({ name, short }) => [name, ...short])).toEqual([
      ['Haveli hub', 'deliveryPartner 2/3'],
      ['Pune warehouse', 'pickPack 1/2'],
    ]);
    expect(await pending()).toEqual([]);
  });

  it('leaves a place its own half hour when the list changed meanwhile', async () => {
    await changePlan({}, { pickPack: 2 });
    clock.advance(20 * MINUTE);
    await saveHub(without(HUB, 'ops'));
    // The list's look at every place comes ten minutes into the hub's own half hour.
    await after(10 * MINUTE);
    await after(MINUTE);
    expect((await told()).map(({ name }) => name)).toEqual(['Pune warehouse']);
    await after(19 * MINUTE);
    expect((await told()).map(({ short }) => short)).toEqual([
      ['pickPack 1/2'],
      ['hubOperations 0/1'],
    ]);
  });

  it('tells of all that a place lacks when it was short already as more left', async () => {
    await saveHub(without(HUB, 'dp2'));
    clock.advance(20 * MINUTE);
    await saveHub(without(HUB, 'dp2', 'ops'));
    await after(10 * MINUTE);
    await after(SHORT_MS);
    expect((await told()).map(({ short }) => short)).toEqual([
      ['hubOperations 0/1', 'deliveryPartner 1/2'],
    ]);
  });

  it("ends the news at once when Master's list asks for fewer", async () => {
    await saveHub(without(HUB, 'dp2'));
    await after(SHORT_MS);
    await changePlan({ deliveryPartner: 1 });
    expect(await after(0)).toEqual([`${STAFF_SHORT_TIMER} whole`]);
    expect((await told()).at(-1)).toEqual({ version: 2, name: 'Haveli hub', short: [] });
  });

  it('goes on from where a run stopped when there are more places than one run takes', async () => {
    const codes = Array.from({ length: STAFF_SHORT_BATCH + 5 }, (_, at) => 9_000 + at);
    const hub = await bench.db.collection('hubs').findOne({ subDistrictCode: 4185 });
    await bench.db.collection('hubs').insertMany(
      codes.map((code) => ({
        ...hub,
        _id: undefined as never,
        subDistrictCode: code,
        name: `Hub ${String(code)}`,
      })),
    );
    await bench.db.collection('area_switches').insertMany(
      codes.map((code) => ({
        _id: `subDistrict:${String(code)}` as never,
        level: 'subDistrict',
        code,
        stateCode: 27,
        districtCode: 490,
        on: true,
        changedAt: NOW,
        changedBy: MASTER.accountId,
      })),
    );
    await changePlan({ hubManager: 2 });
    await after(SHORT_MS);
    expect(await told()).toHaveLength(STAFF_SHORT_BATCH);
    // Haveli, 4185, is the first; so the last of the run is the 99th of the rest.
    expect(await after(MINUTE)).toEqual([
      `${STAFF_SHORT_TIMER} plan:subDistrict:${String(codes[STAFF_SHORT_BATCH - 2])}`,
    ]);
    expect(await told()).toHaveLength(codes.length + 1);
    expect(new Set((await told()).map(({ name }) => name)).size).toBe(codes.length + 1);
    expect(await after(MINUTE)).toEqual([`${STAFF_SHORT_TIMER} plan:district:0`]);
    expect(await pending()).toEqual([]);
  });

  it('tells at the start of the service of what was short before, once', async () => {
    await bench.db
      .collection('hubs')
      .updateOne({ subDistrictCode: 4185 }, { $set: { roster: without(HUB, 'dp2') } });
    await bench.areas.staffShort.begin();
    await after(0);
    await after(MINUTE);
    expect((await told()).map(({ short }) => short)).toEqual([['deliveryPartner 1/2']]);
    await bench.areas.staffShort.begin();
    await after(0);
    await after(MINUTE);
    expect(await told()).toHaveLength(1);
    // A shortfall whose half hour runs is left its time.
    await saveHub(without(HUB, 'dp2', 'ops'));
    await bench.areas.staffShort.begin();
    expect((await pending()).map((timer) => String(timer['ref']))).toEqual(['subDistrict:4185']);
  });

  it('leaves the record of the place as its form saw it: telling is no change of it', async () => {
    await saveHub(without(HUB, 'dp2'));
    const before = await bench.db.collection('hubs').findOne({ subDistrictCode: 4185 });
    await after(SHORT_MS);
    const now = await bench.db.collection('hubs').findOne({ subDistrictCode: 4185 });
    expect(now).toEqual({ ...before, told: { missing: { deliveryPartner: 1 }, version: 1 } });
  });
});
