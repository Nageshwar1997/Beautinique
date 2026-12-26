import type { Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  LEGAL_ITEMS_ADDED_MAX,
  legalChecklistSchema,
  type LegalFields,
} from '@beautinique/shared-contracts';
import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { LEGAL_CHECKLISTS } from '../src/legal.ts';
import { actorOf, openBench, type Bench } from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';
import { putPlaces } from './utils/parts.ts';

const runs = await integrationRuns('legal.int.test.ts');
const NOW = new Date('2026-12-23T06:00:00.000Z');
const clock = createFakeClock(NOW);

// Master looks at it in the Super Admin app, where the checklist is.
const MASTER = actorOf('super-admin', 'master', { type: 'global' }, 'a', NOW);
const STATE_ADMIN = actorOf('super-admin', 'stateAdmin', { type: 'state', id: '27' }, 'b', NOW);
const GOA_ADMIN = actorOf('super-admin', 'stateAdmin', { type: 'state', id: '30' }, 'c', NOW);
const PUNE = actorOf('super-admin', 'superAdmin', { type: 'district', id: '490' }, 'd', NOW);

const fields = (change: Partial<LegalFields> = {}): LegalFields => ({
  status: 'applied',
  number: 'DUMMY-27AAAAA0000A1Z5',
  validUntil: '2027-03-31',
  note: 'The papers are with the accountant.',
  ...change,
});

describe.skipIf(!runs)('the legal checklist of a state (D-134, D-541 rule 8)', () => {
  let bench: Bench;

  const get = async (actor: Actor = STATE_ADMIN, stateCode = '27') => {
    const answer = await bench.call('logistics.legal.get', actor, { params: { stateCode } });
    expect(answer.status).toBe(200);
    return legalChecklistSchema.parse(answer.body);
  };
  const change = (
    itemId: string,
    body: LegalFields & { seen?: string | null },
    actor: Actor = STATE_ADMIN,
  ) => bench.call('logistics.legal.change', actor, { params: { stateCode: '27', itemId }, body });
  const add = (name: string, districtCode: number | null = null, actor: Actor = STATE_ADMIN) =>
    bench.call('logistics.legal.add', actor, {
      params: { stateCode: '27' },
      body: { districtCode, name },
    });
  const remove = (itemId: string, actor: Actor = STATE_ADMIN) =>
    bench.call('logistics.legal.remove', actor, { params: { stateCode: '27', itemId } });
  const setWarehouse = (districtCode: number, archived: boolean) =>
    bench.db
      .collection('warehouses')
      .updateOne({ districtCode }, { $set: { archived } }, { upsert: false });

  beforeAll(async () => {
    bench = await openBench('legal', clock);
    await putPlaces(bench.db, NOW, {
      states: [
        [27, 'Maharashtra'],
        [30, 'Goa'],
      ],
      districts: [
        [490, 'Pune', 27],
        [491, 'Satara', 27],
      ],
      subDistricts: [[4185, 'Haveli', 490, 27]],
    });
    const saved = await bench.call('logistics.warehouse.save', PUNE, {
      params: { districtCode: '490' },
      body: {
        name: 'Pune warehouse',
        addressLines: ['Plot 4, Market Yard'],
        pincode: '411037',
        phone: '02024260000',
        roster: [],
      },
    });
    expect(saved.status).toBe(200);
  });

  beforeEach(async () => {
    clock.set(NOW);
    await setWarehouse(490, false);
    await bench.db.collection(LEGAL_CHECKLISTS).deleteMany({});
    await bench.db.collection('outbox').deleteMany({});
  });

  afterAll(async () => {
    await bench.close();
  });

  it('has its fixed items before anything is saved: the state’s, and a warehouse district’s', async () => {
    const checklist = await get();
    expect(checklist).toMatchObject({
      state: { code: 27, name: 'Maharashtra' },
      done: 0,
      total: 5,
    });
    expect(
      checklist.areas.map((area) => [
        area.district?.name ?? null,
        area.items.map((item) => [item.id, item.name]),
      ]),
    ).toEqual([
      [
        null,
        [
          ['gst-registration', 'GST registration'],
          ['tcs-registration', 'TCS registration'],
          ['gig-workers', 'Gig-worker rules'],
        ],
      ],
      [
        'Pune',
        [
          ['490-shops-and-establishments', 'Shops and Establishments'],
          ['490-fire-safety', 'Fire Safety approval'],
        ],
      ],
    ]);
    expect(checklist.areas[0]?.items[0]).toEqual({
      id: 'gst-registration',
      name: 'GST registration',
      added: false,
      status: 'notStarted',
      number: null,
      validUntil: null,
      note: null,
      changedAt: null,
      changedBy: null,
    });
    expect(await bench.db.collection(LEGAL_CHECKLISTS).countDocuments()).toBe(0);
  });

  it('AC-SUPER_ADMIN-5: fills an item in, and audits it with its note only named', async () => {
    const answer = await change('gst-registration', fields());
    expect(answer.status).toBe(200);
    expect(legalChecklistSchema.parse(answer.body).areas[0]?.items[0]).toMatchObject({
      ...fields(),
      changedAt: NOW.toISOString(),
      changedBy: STATE_ADMIN.accountId,
    });
    clock.advance(60_000);
    expect(
      (await change('490-fire-safety', fields({ status: 'done', note: null }))).body,
    ).toMatchObject({ done: 1, total: 5 });
    const [first, second] = await bench.audits('logistics.legalItem.changed');
    expect(first).toMatchObject({
      actor: { role: 'stateAdmin' },
      target: { type: 'legal_item', id: 'gst-registration' },
      scope: { type: 'state', id: '27' },
    });
    expect(first?.changes).toEqual([
      { field: 'note', shown: false },
      { field: 'number', shown: true, before: null, after: 'DUMMY-27AAAAA0000A1Z5' },
      { field: 'status', shown: true, before: 'notStarted', after: 'applied' },
      { field: 'validUntil', shown: true, before: null, after: '2027-03-31' },
    ]);
    expect(JSON.stringify([first, second])).not.toContain('accountant');
    // The same again changes nothing and writes nothing.
    await change('gst-registration', fields());
    expect(await bench.audits()).toHaveLength(2);
  });

  it('does not write over an item that someone else filled in after its form was opened (§10.2 rule 5)', async () => {
    const item = async () =>
      (await get()).areas[0]?.items.find(({ id }) => id === 'gst-registration');
    const refused = {
      status: 409,
      body: {
        error: {
          code: 'CONFLICT',
          message: 'Someone changed this item after you opened it, so nothing was saved.',
        },
      },
    };
    // Two forms of a blank item: the first one's number stays.
    const theirs = fields({ status: 'done', number: 'DUMMY-1' });
    expect((await change('gst-registration', { ...theirs, seen: null }, MASTER)).status).toBe(200);
    clock.advance(60_000);
    const note = fields({ status: 'notStarted', number: null, validUntil: null });
    expect(await change('gst-registration', { ...note, seen: null })).toMatchObject(refused);
    const seen = (await item())?.changedAt ?? null;
    expect(await item()).toMatchObject({ ...theirs, changedAt: NOW.toISOString() });
    expect(await bench.audits()).toHaveLength(1);

    // Opened again it is saved; a form of before that is behind once more.
    expect((await change('gst-registration', { ...theirs, note: 'Two.', seen })).status).toBe(200);
    clock.advance(60_000);
    expect(
      await change('gst-registration', { ...theirs, note: 'Three.', seen }, MASTER),
    ).toMatchObject(refused);
    // The same values again are done already, though the form is behind: its answer may be lost.
    expect((await change('gst-registration', { ...theirs, note: 'Two.', seen })).status).toBe(200);
    // An app of before the check does not say what it saw.
    expect((await change('gst-registration', { ...theirs, note: 'Four.' })).status).toBe(200);
    expect((await item())?.note).toBe('Four.');
    expect(await bench.audits()).toHaveLength(3);
  });

  it('adds an item of its own, for the state or a warehouse district, and takes it away', async () => {
    const added = await add('Trade licence');
    expect(added.status).toBe(201);
    const [state] = legalChecklistSchema.parse(added.body).areas;
    const item = state?.items[3];
    expect(item).toMatchObject({ name: 'Trade licence', added: true, status: 'notStarted' });
    expect((await add('Signboard permit', 490)).body).toMatchObject({ total: 7 });
    // A district without a warehouse has no list, so nothing is added to it; nor an unknown one.
    expect((await add('Signboard permit', 491)).status).toBe(404);
    expect((await add('Signboard permit', 9)).status).toBe(404);

    const id = item?.id ?? '';
    await change(id, fields({ status: 'done' }));
    expect(await get()).toMatchObject({ done: 1, total: 7 });
    expect((await remove(id)).body).toMatchObject({ done: 0, total: 6 });
    // One that is gone, and a fixed one: neither is there to take away.
    expect((await remove(id)).status).toBe(404);
    expect((await remove('gst-registration')).status).toBe(404);
    expect((await change('unknown-item', fields())).status).toBe(404);
    expect((await bench.audits()).map((entry) => entry.action)).toEqual([
      'logistics.legalItem.added',
      'logistics.legalItem.added',
      'logistics.legalItem.changed',
      'logistics.legalItem.removed',
    ]);
    expect((await bench.audits('logistics.legalItem.added'))[1]?.changes).toEqual([
      { field: 'district', shown: true, before: null, after: '490' },
      { field: 'name', shown: true, before: null, after: 'Signboard permit' },
    ]);
  });

  it('adds the same item once, also when its answer was lost; the same name elsewhere is another', async () => {
    await add('Trade licence');
    clock.advance(60_000);
    const again = await add('Trade licence', null, MASTER);
    expect(again.status).toBe(201);
    expect(legalChecklistSchema.parse(again.body)).toEqual(await get());
    expect(again.body).toMatchObject({ total: 6 });
    expect((await add('Trade licence', 490)).body).toMatchObject({ total: 7 });
    expect((await add('Trade licence', 490)).body).toMatchObject({ total: 7 });
    expect(await bench.audits('logistics.legalItem.added')).toHaveLength(2);
  });

  it('a district’s items go with its warehouse, and come back with one', async () => {
    await change('490-fire-safety', fields({ status: 'done' }));
    await setWarehouse(490, true);
    expect(await get()).toMatchObject({ done: 0, total: 3, areas: [{ district: null }] });
    await setWarehouse(490, false);
    expect(await get()).toMatchObject({ done: 1, total: 5 });
  });

  it('takes no more than its own limit of added items, also at the same moment', async () => {
    await bench.db.collection(LEGAL_CHECKLISTS).insertOne({
      _id: 27 as never,
      items: Array.from({ length: LEGAL_ITEMS_ADDED_MAX - 1 }, (_, i) => ({
        id: new ObjectId().toHexString(),
        districtCode: null,
        name: `Item ${String(i)}`,
        status: 'notStarted',
        number: null,
        validUntil: null,
        note: null,
        changedAt: NOW,
        changedBy: STATE_ADMIN.accountId,
      })),
      updatedAt: NOW,
    });
    const answers = await Promise.all([add('One more'), add('And another')]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
    expect(answers.find((answer) => answer.status === 409)?.body).toMatchObject({
      error: { code: 'LOGISTICS_LEGAL_ITEMS_FULL' },
    });
    // The last one again, its answer lost: it is there, so the list is not too full for it.
    expect((await add('Item 0')).status).toBe(201);
  });

  it('changes at the same moment are both kept: two items of one state', async () => {
    await Promise.all([
      change('gst-registration', fields()),
      change('tcs-registration', fields({ status: 'done' })),
      add('Trade licence'),
    ]);
    const [state] = (await get()).areas;
    expect(state?.items.map((item) => item.status)).toEqual([
      'applied',
      'done',
      'notStarted',
      'notStarted',
    ]);
  });

  it('AC-SUPER_ADMIN-2: is its own state’s, and Master’s; a district’s Super Admin has none', async () => {
    expect((await get(MASTER)).total).toBe(5);
    expect((await get(GOA_ADMIN, '30')).total).toBe(3);
    for (const actor of [GOA_ADMIN, PUNE]) {
      expect([403, 404]).toContain(
        (await bench.call('logistics.legal.get', actor, { params: { stateCode: '27' } })).status,
      );
      expect([403, 404]).toContain((await change('gst-registration', fields(), actor)).status);
      expect([403, 404]).toContain((await add('Trade licence', null, actor)).status);
      expect([403, 404]).toContain((await remove('gst-registration', actor)).status);
    }
    expect(
      (await bench.call('logistics.legal.get', MASTER, { params: { stateCode: '99' } })).status,
    ).toBe(404);
    expect(await bench.audits()).toEqual([]);
  });
});
