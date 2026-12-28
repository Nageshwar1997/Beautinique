import type { Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  legalChecklistSchema,
  locationDigest,
  locationImportSchema,
  splitLocationFile,
  type LocationFile,
  type LocationImport,
} from '@beautinique/shared-contracts';
import { Int32, ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { AREA_SWITCHES, HUBS, WAREHOUSES } from '../src/areas.ts';
import { LOCATION_IMPORTS } from '../src/imports.ts';
import { LEGAL_CHECKLISTS } from '../src/legal.ts';
import { PINCODES } from '../src/places.ts';
import { WAITLIST, WAITLIST_OPEN_MS } from '../src/waitlist-store.ts';
import { actorOf, openBench, type Bench } from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

const runs = await integrationRuns('follow-master.int.test.ts');
const NOW = new Date('2026-12-24T06:00:00.000Z');
const clock = createFakeClock(NOW);

const MASTER = actorOf('master', 'master', { type: 'global' }, 'a', NOW);
/** The Master in the app where that work is done: whom an area lets in has its own tests. */
const ACTOR_OF: Readonly<Record<string, Actor>> = {
  'logistics.hub': { ...MASTER, app: 'admin' },
  'logistics.sub_district': { ...MASTER, app: 'admin' },
  'logistics.pincode': { ...MASTER, app: 'admin' },
  'logistics.warehouse': { ...MASTER, app: 'super-admin' },
  'logistics.district': { ...MASTER, app: 'super-admin' },
  'logistics.legal': { ...MASTER, app: 'super-admin' },
};
const reason = 'Ready for its first orders.';

const HUB_STAFF = [
  { role: 'hubManager', email: 'owner+hm@example.com' },
  { role: 'hubOperations', email: 'owner+ops@example.com' },
  { role: 'deliveryPartner', email: 'owner+dp1@example.com' },
  { role: 'deliveryPartner', email: 'owner+dp2@example.com' },
];
const WAREHOUSE_STAFF = [
  { role: 'warehouseManager', email: 'owner+wm@example.com' },
  { role: 'receiving', email: 'owner+wm@example.com' },
  { role: 'pickPack', email: 'owner+pp@example.com' },
  { role: 'returnsQc', email: 'owner+qc@example.com' },
];
const site = (name: string, roster: unknown) => ({
  name,
  addressLines: ['Plot 4, Market Yard'],
  pincode: '411037',
  phone: '02024260000',
  roster,
});

/**
 * Maharashtra with Pune (Haveli, Mulshi) and Satara (Karad), and Goa with North Goa (Bardez):
 * 411001 is Haveli's, 415110 is Karad's and 403507 is Bardez's.
 */
const file = (): LocationFile => ({
  format: 1,
  source: 'lgd',
  downloadedOn: '2026-12-01',
  states: [
    { code: 27, name: 'Maharashtra' },
    { code: 30, name: 'Goa' },
  ],
  districts: [
    { code: 490, name: 'Pune', stateCode: 27 },
    { code: 491, name: 'Satara', stateCode: 27 },
    { code: 585, name: 'North Goa', stateCode: 30 },
  ],
  subDistricts: [
    { code: 4185, name: 'Haveli', districtCode: 490 },
    { code: 4186, name: 'Mulshi', districtCode: 490 },
    { code: 4200, name: 'Karad', districtCode: 491 },
    { code: 5600, name: 'Bardez', districtCode: 585 },
  ],
  pincodes: [
    {
      pincode: '403507',
      states: [30],
      subDistricts: [{ code: 5600, villages: 5 }],
      primary: 5600,
    },
    {
      pincode: '411001',
      states: [27],
      subDistricts: [{ code: 4185, villages: 12 }],
      primary: 4185,
    },
    {
      pincode: '415110',
      states: [27],
      subDistricts: [{ code: 4200, villages: 7 }],
      primary: 4200,
    },
  ],
});

/** The next file: Haveli is Satara's now, and Satara with both of its sub-districts is Goa's. */
function moved(): LocationFile {
  const next = file();
  next.downloadedOn = '2026-12-20';
  next.districts[1] = { code: 491, name: 'Satara', stateCode: 30 };
  next.subDistricts[0] = { code: 4185, name: 'Haveli', districtCode: 491 };
  next.pincodes = next.pincodes.map((row) => ({ ...row, states: [30] }));
  return next;
}

describe.skipIf(!runs)('the areas after an import that moves their places (D-528, D-529)', () => {
  let bench: Bench;

  const call = async (routeId: string, params: Record<string, string>, body?: unknown) => {
    const actor = ACTOR_OF[routeId.slice(0, routeId.lastIndexOf('.'))] ?? MASTER;
    const answer = await bench.call(routeId, actor, { params, body });
    expect(answer, routeId).toMatchObject({ status: 200 });
    return answer.body;
  };

  /** Sends a file and runs its dry run. */
  async function dryRun(of: LocationFile): Promise<{ id: string; checked: LocationImport }> {
    const parts = splitLocationFile(of);
    const { id } = await bench.imports.create(
      {
        downloadedOn: of.downloadedOn,
        digest: await locationDigest(parts),
        parts: parts.length,
        counts: {
          states: of.states.length,
          districts: of.districts.length,
          subDistricts: of.subDistricts.length,
          pincodes: of.pincodes.length,
        },
      },
      MASTER,
    );
    for (const [index, part] of parts.entries()) await bench.imports.putPart(id, index + 1, part);
    await bench.imports.check(id);
    await bench.imports.runCheck(id);
    // What the browser is told, by the contract.
    return { id, checked: locationImportSchema.parse(await bench.imports.get(id)) };
  }

  /** Imports a file, from its first part to its last write. */
  async function importFile(of: LocationFile): Promise<LocationImport> {
    const { id, checked } = await dryRun(of);
    expect(checked.status).toBe('ready');
    await bench.imports.apply(id, checked.digest, {
      actor: MASTER,
      role: 'master',
      ip: '198.51.100.4',
      userAgent: 'Mozilla/5.0 (test)',
      requestId: `req-apply-${id}`,
    });
    await bench.imports.runApply(id);
    expect((await bench.imports.get(id)).status).toBe('applied');
    return checked;
  }

  const saveHub = (code: number, name: string) =>
    call('logistics.hub.save', { subDistrictCode: String(code) }, site(name, HUB_STAFF));
  const saveWarehouse = (code: number, name: string) =>
    call('logistics.warehouse.save', { districtCode: String(code) }, site(name, WAREHOUSE_STAFF));
  const turnOn = async (level: 'state' | 'district' | 'sub_district', code: number) =>
    call(
      `logistics.${level}.switch`,
      { [level === 'sub_district' ? 'subDistrictCode' : `${level}Code`]: String(code) },
      { on: true, reason },
    );
  const codes = async (collection: string, key: string) =>
    Object.fromEntries(
      (await bench.db.collection(collection).find({}).sort({ _id: 1 }).toArray()).map((record) => [
        String(record[key]),
        [record['districtCode'], record['stateCode']],
      ]),
    );
  const areaEvents = async () =>
    (await bench.events('logistics.area.changed')).map((event) => ({
      version: (event['aggregate'] as { version: number }).version,
      actor: event['actor'],
      data: event['data'],
    }));

  beforeAll(async () => {
    bench = await openBench('follow', clock);
  });

  afterAll(async () => {
    await bench.close();
  });

  // Every test starts from the first file, with Haveli, Karad and their districts live.
  beforeEach(async () => {
    clock.set(NOW);
    for (const { name } of await bench.db.listCollections().toArray()) {
      if (!name.startsWith('system.') && !name.startsWith('schema')) {
        await bench.db.collection(name).deleteMany({});
      }
    }
    await importFile(file());
    await saveHub(4185, 'Haveli hub');
    await saveHub(4200, 'Karad hub');
    await saveWarehouse(490, 'Pune warehouse');
    await saveWarehouse(491, 'Satara warehouse');
    await turnOn('sub_district', 4185);
    await turnOn('sub_district', 4200);
    await turnOn('district', 490);
    await turnOn('district', 491);
    await turnOn('state', 27);
    await bench.db.collection('outbox').deleteMany({});
  });

  it('puts every switch, hub and warehouse under its district and state of now, and turns nothing on or off', async () => {
    const switches = () => bench.db.collection(AREA_SWITCHES).find({}).sort({ _id: 1 }).toArray();
    const before = await switches();
    clock.advance(60_000);
    await importFile(moved());

    expect(await codes(AREA_SWITCHES, '_id')).toEqual({
      'district:490': [490, 27],
      'district:491': [491, 30],
      'state:27': [null, 27],
      'state:30': [null, 30],
      'subDistrict:4185': [491, 30],
      'subDistrict:4200': [491, 30],
    });
    expect(await codes(HUBS, 'subDistrictCode')).toEqual({ 4185: [491, 30], 4200: [491, 30] });
    expect(await codes(WAREHOUSES, 'districtCode')).toEqual({ 490: [490, 27], 491: [491, 30] });
    // Who turned a switch, when and to what are as they were.
    const own = (records: Awaited<ReturnType<typeof switches>>) =>
      records
        .filter((record) => record['level'] !== 'state')
        .map(({ _id, on, changedAt, changedBy, closing }) => ({
          _id,
          on: on as unknown,
          changedAt: changedAt as unknown,
          changedBy: changedBy as unknown,
          closing: closing as unknown,
        }));
    expect(own(await switches())).toEqual(own(before));
    expect(before.find((record) => String(record._id) === 'state:27')).toMatchObject({ on: true });
  });

  it('tells commerce once for each state it touched, with what is live there now', async () => {
    const version = async (state: number) =>
      (
        await bench.db.collection(AREA_SWITCHES).findOne({ _id: `state:${String(state)}` as never })
      )?.['version'] as number | undefined;
    const maharashtra = (await version(27)) ?? 0;
    expect(await version(30)).toBeUndefined();
    await importFile(moved());

    const actor = { type: 'account', id: MASTER.accountId };
    expect(await areaEvents()).toEqual([
      {
        version: maharashtra + 1,
        actor,
        data: { level: 'state', code: 27, on: true, stateCode: 27, live: [], notLive: [] },
      },
      {
        version: 1,
        actor,
        // Goa was never on: its new sub-districts take no order until it is.
        data: {
          level: 'state',
          code: 30,
          on: false,
          stateCode: 30,
          live: [],
          notLive: [4185, 4200],
        },
      },
    ]);
    // The new state can go on, with what came to it.
    await turnOn('state', 30);
    expect((await areaEvents()).at(-1)?.data).toMatchObject({
      stateCode: 30,
      live: [4185, 4200],
      notLive: [],
    });
  });

  it('writes and tells nothing when nothing in use has moved, and the same file again is that', async () => {
    await importFile(moved());
    const all = async () =>
      Promise.all(
        [AREA_SWITCHES, HUBS, WAREHOUSES, LEGAL_CHECKLISTS].map((name) =>
          bench.db.collection(name).find({}).sort({ _id: 1 }).toArray(),
        ),
      );
    const before = await all();
    await bench.db.collection('outbox').deleteMany({});
    clock.advance(60_000);
    await importFile(moved());
    // Mulshi has no hub and no switch: it moves in the master only.
    const unused = moved();
    unused.subDistricts[1] = { code: 4186, name: 'Mulshi', districtCode: 585 };
    await importFile(unused);
    expect(await all()).toEqual(before);
    expect(await areaEvents()).toEqual([]);
  });

  it('puts right what an earlier import left behind', async () => {
    await importFile(moved());
    await bench.db.collection('outbox').deleteMany({});
    // As an import of before this would have left them.
    const old = { $set: { districtCode: 490, stateCode: 27 } };
    await bench.db.collection(AREA_SWITCHES).updateOne({ _id: 'subDistrict:4185' as never }, old);
    await bench.db.collection(HUBS).updateOne({ subDistrictCode: 4185 }, old);
    await importFile(moved());
    expect(await codes(AREA_SWITCHES, '_id')).toMatchObject({ 'subDistrict:4185': [491, 30] });
    expect(await codes(HUBS, 'subDistrictCode')).toMatchObject({ 4185: [491, 30] });
    expect((await areaEvents()).map((event) => event.data)).toMatchObject([
      { code: 27 },
      { code: 30 },
    ]);
  });

  it('moves a hub and a switch that are off without a word to commerce', async () => {
    await bench.db
      .collection(AREA_SWITCHES)
      .updateMany({ code: { $in: [4185, 4200, 491] } }, { $set: { on: false } });
    await importFile(moved());
    expect(await codes(AREA_SWITCHES, '_id')).toMatchObject({
      'district:491': [491, 30],
      'subDistrict:4185': [491, 30],
    });
    expect(await codes(HUBS, 'subDistrictCode')).toEqual({ 4185: [491, 30], 4200: [491, 30] });
    expect(await areaEvents()).toEqual([]);
  });

  it('puts a district’s legal items on its new state’s checklist, and keeps one filled in there', async () => {
    const legal = (stateCode: number) =>
      call('logistics.legal.get', { stateCode: String(stateCode) });
    const change = (stateCode: number, itemId: string, number: string) =>
      call(
        'logistics.legal.change',
        { stateCode: String(stateCode), itemId },
        { status: 'done', number, validUntil: null, note: null },
      );
    await change(27, 'gst-registration', 'DUMMY-GST-27');
    await change(27, '490-fire-safety', 'DUMMY-FIRE-490');
    await change(27, '491-fire-safety', 'DUMMY-FIRE-491');
    await change(27, '491-shops-and-establishments', 'DUMMY-SHOPS-491');
    // Goa has one of the two already, from a time when the district was there.
    await bench.db.collection(LEGAL_CHECKLISTS).insertOne({
      _id: 30 as never,
      items: [
        {
          id: '491-fire-safety',
          districtCode: 491,
          name: null,
          status: 'applied',
          number: 'DUMMY-FIRE-GOA',
          validUntil: null,
          note: null,
          changedAt: NOW,
          changedBy: MASTER.accountId,
        },
      ],
      updatedAt: NOW,
    });
    clock.advance(60_000);
    await importFile(moved());

    const numbers = async (stateCode: number) =>
      legalChecklistSchema
        .parse(await legal(stateCode))
        .areas.flatMap((area) => area.items)
        .filter((item) => item.number !== null)
        .map((item) => [item.id, item.number])
        .sort();
    expect(await numbers(27)).toEqual([
      ['490-fire-safety', 'DUMMY-FIRE-490'],
      ['gst-registration', 'DUMMY-GST-27'],
    ]);
    expect(await numbers(30)).toEqual([
      ['491-fire-safety', 'DUMMY-FIRE-GOA'],
      ['491-shops-and-establishments', 'DUMMY-SHOPS-491'],
    ]);
    const kept = await bench.db.collection(LEGAL_CHECKLISTS).find({}).sort({ _id: 1 }).toArray();
    expect(kept.map((record) => [record._id, record['updatedAt'] as Date])).toEqual([
      [27, clock.now()],
      [30, clock.now()],
    ]);
  });

  describe('who waits for a pincode (D-541)', () => {
    /** An entry of a person for each of these pincodes, in its state of the first file. */
    const wait = async (...entries: { person: string; pincode: string; stateCode: number }[]) => {
      await bench.db.collection(WAITLIST).insertMany(
        entries.map(({ person, pincode, stateCode }, slot) => ({
          accountId: person.repeat(24),
          pincode,
          stateCode,
          slot: slot + 1,
          joinedAt: NOW,
        })),
      );
    };
    const waiting = async () =>
      (await bench.db.collection(WAITLIST).find({}).sort({ slot: 1 }).toArray()).map(
        (entry) => [entry['pincode'], entry['stateCode']] as [string, number],
      );
    /** The next file with these pincodes in other states: their sub-districts are not looked at. */
    const inStates = (states: Readonly<Record<string, number[]>>): LocationFile => {
      const next = file();
      next.pincodes = next.pincodes.map((row) => {
        const own = states[row.pincode];
        return own === undefined ? row : { ...row, states: own, subDistricts: [], primary: null };
      });
      return next;
    };

    it('follows it to its new state, and is told once it is served there', async () => {
      await wait(
        { person: 'c', pincode: '415110', stateCode: 27 },
        { person: 'd', pincode: '415110', stateCode: 27 },
        { person: 'c', pincode: '403507', stateCode: 30 },
      );
      await importFile(moved());
      expect(await waiting()).toEqual([
        ['415110', 30],
        ['415110', 30],
        ['403507', 30],
      ]);
      // Karad and Satara are on: with their new state on too, 415110 is served.
      await turnOn('state', 30);
      clock.advance(WAITLIST_OPEN_MS);
      await bench.tick();
      expect((await bench.events('logistics.waitlist.opened')).map(({ data }) => data)).toEqual([
        { accountId: 'c'.repeat(24), pincode: '415110', stateCode: 30 },
        { accountId: 'd'.repeat(24), pincode: '415110', stateCode: 30 },
      ]);
      expect(await waiting()).toEqual([['403507', 30]]);
    });

    it('stays in the state its person chose when the pincode is in several now, or in none', async () => {
      await wait(
        { person: 'c', pincode: '403507', stateCode: 30 },
        { person: 'c', pincode: '411001', stateCode: 27 },
        { person: 'c', pincode: '415110', stateCode: 27 },
      );
      const next = inStates({ '411001': [24, 30], '415110': [24, 27] });
      next.states.push({ code: 24, name: 'Gujarat' });
      next.pincodes = next.pincodes.filter((row) => row.pincode !== '403507');
      const before = await waiting();
      await importFile(next);
      expect(await waiting()).toEqual(before);
      // Of one state again: the entry follows, though it was not this import that moved it there.
      await importFile(inStates({ '411001': [30] }));
      expect(await waiting()).toEqual([
        ['403507', 30],
        ['411001', 30],
        ['415110', 27],
      ]);
    });
  });

  it('tells of a hub that is short of staff again in the district it came to, and only once (D-549)', async () => {
    const hubs = bench.db.collection(HUBS);
    const news = async () =>
      (await bench.events('logistics.staffShort.changed')).map(
        ({ aggregate, data }) =>
          [aggregate, data] as unknown as [{ version: number }, Record<string, unknown>],
      );
    // Haveli was told of with a Delivery Partner missing; Karad moves too, and is whole.
    await hubs.updateOne(
      { subDistrictCode: 4185 },
      {
        $set: {
          roster: HUB_STAFF.slice(0, 3),
          told: { missing: { deliveryPartner: 1 }, version: new Int32(3) },
        },
      },
    );
    await importFile(moved());
    expect(await news()).toMatchObject([
      [
        { version: 4 },
        {
          stateCode: 30,
          districtCode: 491,
          subDistrictCode: 4185,
          short: [{ role: 'deliveryPartner', has: 1, asked: 2 }],
        },
      ],
    ]);
    await importFile(moved());
    expect(await news()).toHaveLength(1);
  });

  it('drops an Admin’s primary whose sub-district went to another state', async () => {
    const primary = () => bench.db.collection(PINCODES).findOne({ _id: '411001' as never });
    await bench.db
      .collection(PINCODES)
      .updateOne({ _id: '411001' as never }, { $set: { primary: 4186, primaryBy: 'admin' } });
    // While the file has it there it stays, though the data would give another.
    await importFile(file());
    expect(await primary()).toMatchObject({ primary: 4186, primaryBy: 'admin', review: false });
    // The pincode's own row is the same; only Mulshi's district is another.
    const next = file();
    next.subDistricts[1] = { code: 4186, name: 'Mulshi', districtCode: 585 };
    await importFile(next);
    expect(await primary()).toMatchObject({ primary: 4185, primaryBy: 'data', review: true });
  });

  it('names in the dry run the places in use that the file has elsewhere, or not at all', async () => {
    const same = await dryRun(file());
    expect(same.checked.dryRun).not.toHaveProperty('inUse');

    // A closing area is in use too, and an archived hub of a sub-district that is off is not.
    await bench.db
      .collection(AREA_SWITCHES)
      .updateOne(
        { _id: 'subDistrict:4185' as never },
        { $set: { on: false, closing: { since: NOW, offFrom: NOW } } },
      );
    await bench.db
      .collection(HUBS)
      .updateOne({ subDistrictCode: 4185 }, { $set: { archived: true } });
    const next = moved();
    next.districts = next.districts.filter((row) => row.code !== 490);
    next.subDistricts = next.subDistricts.filter((row) => row.code !== 4186);
    const { id, checked } = await dryRun(next);
    expect(checked.dryRun?.inUse).toEqual({
      missing: 1,
      moved: 3,
      places: [
        { level: 'district', code: 490, name: 'Pune', before: 'Maharashtra', now: null },
        { level: 'district', code: 491, name: 'Satara', before: 'Maharashtra', now: 'Goa' },
        {
          level: 'subDistrict',
          code: 4185,
          name: 'Haveli',
          before: 'Pune, Maharashtra',
          now: 'Satara, Goa',
        },
        {
          level: 'subDistrict',
          code: 4200,
          name: 'Karad',
          before: 'Satara, Maharashtra',
          now: 'Satara, Goa',
        },
      ],
    });
    // It is kept beside the dry run: a server of the release before reads that as it is.
    const record = await bench.db.collection(LOCATION_IMPORTS).findOne({ _id: new ObjectId(id) });
    expect(record?.['dryRun']).toMatchObject({ invalid: 0 });
    expect(record?.['dryRun']).not.toHaveProperty('inUse');
    expect(record?.['inUse']).toEqual(checked.dryRun?.inUse);
    // It only says so: nothing is written yet.
    expect(await codes(HUBS, 'subDistrictCode')).toMatchObject({ 4185: [490, 27] });

    await bench.db
      .collection(AREA_SWITCHES)
      .updateOne({ _id: 'subDistrict:4185' as never }, { $set: { closing: null } });
    const later = await dryRun(next);
    expect(later.checked.dryRun?.inUse?.places.map((place) => place.code)).toEqual([
      490, 491, 4200,
    ]);
  });
});
