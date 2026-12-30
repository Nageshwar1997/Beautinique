import { createFakeClock } from '@beautinique/shared-clock';
import type { SellerStore, StoreState, StoreStateReview } from '@beautinique/shared-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  ANDHRA,
  BRAND,
  BUSINESS,
  DAY,
  gstOf,
  KERALA,
  MAHARASHTRA,
  openBench,
  ownerOf,
  sellerOf,
  staffOf,
  type Bench,
} from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

const runs = await integrationRuns('new-states.int.test.ts');
const NOW = new Date('2026-12-30T06:00:00.000Z');
const clock = createFakeClock(NOW);
const STAFF = staffOf('f', NOW);
const NILA = { name: 'Nila', relation: 'owner' as const };
const OF_ANDHRA = gstOf(ANDHRA).registrations[0]?.gstin ?? '';
const NOT_SENT = { status: 409, code: 'CATALOG_STORE_STATE_NOT_SENT' };
const SENT = { status: 409, code: 'CATALOG_STORE_STATE_SENT' };
const CLOSED = { status: 409, code: 'CATALOG_STORE_STATE_CLOSED' };

describe.skipIf(!runs)('one more state of an approved seller (D-553 rules 7 and 10)', () => {
  let bench: Bench;

  beforeAll(async () => {
    bench = await openBench('new_states', clock);
  });
  beforeEach(async () => {
    clock.set(NOW);
    bench.files.clear();
    for (const state of bench.others.states) state.warehouse = state.code !== KERALA;
    for (const name of [
      'applications',
      'seller_documents',
      'sellers',
      'brands',
      'store_states',
      'outbox',
    ]) {
      await bench.db.collection(name).deleteMany({});
    }
  });
  afterAll(async () => {
    await bench.close();
  });

  type Owner = ReturnType<typeof ownerOf>;
  const params = (stateCode: number) => ({ params: { stateCode: String(stateCode) } });
  const mine = async (owner: Owner) =>
    (await bench.call('catalog.store.mine', owner)).body as SellerStore;
  const stateOf = async (owner: Owner, code: number) =>
    (await mine(owner)).states.find((state) => state.stateCode === code);
  const send = async (owner: Owner, stateCode: number, gstin = OF_ANDHRA) =>
    bench.call('catalog.store_state.send', owner, {
      ...params(stateCode),
      body: { version: (await stateOf(owner, stateCode))?.version ?? 0, gstin },
    });
  const takeBack = (owner: Owner, stateCode: number) =>
    bench.call('catalog.store_state.take_back', owner, params(stateCode));
  const queue = async (actor = STAFF) =>
    (await bench.call('catalog.store_state.queue', actor)).body as {
      items: StoreStateReview[];
      next: string | null;
    };
  const answer = (
    route: 'approve' | 'reject',
    { requestId, version }: Pick<StoreStateReview, 'requestId' | 'version'>,
    actor = STAFF,
  ) =>
    bench.call(`catalog.store_state.${route}`, actor, {
      params: { requestId },
      body: {
        version,
        ...(route === 'reject' ? { reason: 'numberMismatch', note: 'Read the third page.' } : {}),
      },
    });
  /** A seller of Maharashtra who sent Andhra Pradesh, and how Seller Ops has it. */
  const asked = async () => {
    const { owner, sellerId } = await bench.store('a', { gst: gstOf(MAHARASHTRA) });
    await bench.certify(owner, ANDHRA);
    expect((await send(owner, ANDHRA)).code).toBeUndefined();
    const [item] = (await queue()).items;
    if (item === undefined) throw new Error('It is not on the list.');
    return { owner, sellerId, item };
  };

  describe('the store', () => {
    it('shows its brands, its states, and those with an open warehouse that it can add', async () => {
      const gst = gstOf(MAHARASHTRA);
      const { owner, sellerId } = await bench.store('a', { gst });
      expect(await mine(owner)).toEqual({
        sellerId,
        business: BUSINESS.name,
        brands: [BRAND],
        approvedAt: NOW.toISOString(),
        states: [
          {
            stateCode: MAHARASHTRA,
            name: 'Maharashtra',
            gstCode: '27',
            status: 'approved',
            version: 0,
            gstin: gst.registrations[0]?.gstin,
            document: null,
            rejection: null,
          },
          {
            stateCode: ANDHRA,
            name: 'Andhra Pradesh',
            gstCode: '37',
            status: 'toDo',
            version: 0,
            gstin: null,
            document: null,
            rejection: null,
          },
        ],
        gstinCheck: 'dummy',
      });
    });

    it('SR-034: is the grant’s own; a grant of a seller that is none finds nothing', async () => {
      const { sellerId } = await bench.store('a');
      const other = await bench.store('b', { brand: NILA });
      expect(await mine(other.owner)).toMatchObject({ sellerId: other.sellerId, brands: [NILA] });
      expect(await mine(ownerOf('a', NOW, sellerId))).toMatchObject({ sellerId });
      const nobody = ownerOf('c', NOW, 'f'.repeat(24));
      expect(await bench.call('catalog.store.mine', nobody)).toMatchObject({ status: 404 });
      // Before the approval there is no such role.
      expect(await bench.call('catalog.store.mine', sellerOf('a', NOW))).toMatchObject({
        status: 403,
      });
    });
  });

  describe('its seller', () => {
    it('sends a GSTIN with its certificate, and nothing changes on the store until the answer', async () => {
      const { owner } = await bench.store('a', { gst: gstOf(MAHARASHTRA) });
      const documentId = await bench.certify(owner, ANDHRA);
      const answered = await send(owner, ANDHRA);
      expect(answered.body).toMatchObject({
        status: 'submitted',
        gstin: OF_ANDHRA,
        document: { id: documentId, kind: 'gstCertificate', stateCode: ANDHRA },
      });
      // The answer was lost: it is sent once.
      expect((await send(owner, ANDHRA)).body).toEqual(answered.body);
      const [seller] = await bench.db.collection('sellers').find({}).toArray();
      expect(seller?.['gstins']).toHaveLength(1);
      expect((await bench.audits()).at(-1)).toMatchObject({
        action: 'catalog.storeState.sent',
        target: { type: 'seller', id: seller?._id.toHexString() },
        changes: [
          { field: 'state', before: null, after: String(ANDHRA) },
          { field: 'status', before: 'toDo', after: 'submitted' },
        ],
      });
    });

    it('is asked for a right GSTIN of the state and for its certificate, each at its field', async () => {
      const { owner } = await bench.store('a', { gst: gstOf(MAHARASHTRA) });
      const pathsOf = ({ details }: { details: unknown }) =>
        (details as { issues: { path: string }[] }).issues.map(({ path }) => path);
      const wrong = await send(owner, ANDHRA, gstOf(MAHARASHTRA).registrations[0]?.gstin ?? '');
      expect(wrong).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
      expect(pathsOf(wrong)).toEqual(['gstin', 'document']);
      expect(pathsOf(await send(owner, ANDHRA))).toEqual(['document']);
      await bench.certify(owner, ANDHRA);
      expect(pathsOf(await send(owner, ANDHRA, '37AAAAA0000A1Z5'))).toEqual(['gstin']);
      const { version = 0 } = (await stateOf(owner, ANDHRA)) ?? {};
      expect(
        await bench.call('catalog.store_state.send', owner, {
          ...params(ANDHRA),
          body: { version: version - 1, gstin: OF_ANDHRA },
        }),
      ).toMatchObject({ status: 409, code: 'CONFLICT' });
    });

    it('adds no state that it has, that has no warehouse, or whose GSTIN is another seller’s', async () => {
      const { owner } = await bench.store('a', { gst: gstOf(MAHARASHTRA) });
      const upload = (stateCode: number) =>
        bench.call('catalog.store_state.upload', owner, {
          ...params(stateCode),
          body: { type: 'pdf', bytes: 10 },
        });
      expect(await upload(MAHARASHTRA)).toMatchObject(CLOSED);
      expect(await upload(KERALA)).toMatchObject(CLOSED);
      expect(await send(owner, KERALA)).toMatchObject(CLOSED);
      await bench.store('b', {
        brand: NILA,
        gst: { registrations: [{ stateCode: ANDHRA, gstin: OF_ANDHRA }] },
      });
      await bench.certify(owner, ANDHRA);
      expect(await send(owner, ANDHRA)).toMatchObject({ code: 'CATALOG_GSTIN_TAKEN' });
    });

    it('changes it only after taking it back; a new certificate takes the old one’s place', async () => {
      const { owner } = await asked();
      const upload = () =>
        bench.call('catalog.store_state.upload', owner, {
          ...params(ANDHRA),
          body: { type: 'pdf', bytes: 10 },
        });
      expect(await upload()).toMatchObject(SENT);
      const back = await takeBack(owner, ANDHRA);
      expect(back.body).toMatchObject({ status: 'toDo', gstin: OF_ANDHRA });
      expect((await takeBack(owner, ANDHRA)).body).toEqual(back.body);
      expect((await queue()).items).toEqual([]);
      const first = (back.body as StoreState).document?.id ?? '';
      const second = await bench.certify(owner, ANDHRA);
      expect(await stateOf(owner, ANDHRA)).toMatchObject({ document: { id: second } });
      expect(bench.files.get(first)?.state).toBe('deleting');
      expect(await send(owner, ANDHRA)).toMatchObject({ status: 200 });
      expect(await takeBack(owner, MAHARASHTRA)).toMatchObject(NOT_SENT);
    });

    it('a file that was sent meanwhile, or that media refuses, is not taken', async () => {
      const { owner } = await bench.store('a', { gst: gstOf(MAHARASHTRA) });
      await bench.certify(owner, ANDHRA);
      const signed = await bench.call('catalog.store_state.upload', owner, {
        ...params(ANDHRA),
        body: { type: 'pdf', bytes: 10 },
      });
      const { documentId } = signed.body as { documentId: string };
      const add = () =>
        bench.call('catalog.store_state.document', owner, {
          params: { stateCode: String(ANDHRA), documentId },
        });
      expect((await add()).body).toMatchObject({ added: false });
      const file = bench.files.get(documentId);
      if (file === undefined) return;
      file.state = 'ready';
      bench.others.whileAttaching = () => send(owner, ANDHRA);
      expect(await add()).toMatchObject(SENT);
      expect(file.state).toBe('deleting');
      expect(await add()).toMatchObject({ status: 404 });
      await takeBack(owner, ANDHRA);
      const again = await bench.call('catalog.store_state.upload', owner, {
        ...params(ANDHRA),
        body: { type: 'pdf', bytes: 10 },
      });
      const refused = (again.body as { documentId: string }).documentId;
      const its = bench.files.get(refused);
      if (its !== undefined) its.state = 'rejected';
      expect(
        await bench.call('catalog.store_state.document', owner, {
          params: { stateCode: String(ANDHRA), documentId: refused },
        }),
      ).toMatchObject({ code: 'CATALOG_DOCUMENT_REFUSED' });
    });
  });

  describe('Seller Ops', () => {
    it('has it on its own list, with the seller’s name and whether it is a related party', async () => {
      const { sellerId, item } = await asked();
      expect(item).toEqual({
        requestId: expect.stringMatching(/^[a-f0-9]{24}$/) as string,
        sellerId,
        business: BUSINESS.name,
        brands: ['Kavya'],
        relatedParty: false,
        platformEquityPercent: 0,
        stateCode: ANDHRA,
        stateName: 'Andhra Pradesh',
        gstin: OF_ANDHRA,
        document: expect.objectContaining({ kind: 'gstCertificate' }) as unknown,
        sentAt: NOW.toISOString(),
        days: 0,
        late: false,
        version: 2,
        stop: null,
      });
      expect((await bench.call('catalog.seller.counts', STAFF)).body).toEqual({
        toCheck: 0,
        appeals: 0,
        states: 1,
      });
      clock.advance(3 * DAY + 1);
      expect((await queue()).items).toMatchObject([{ days: 3, late: true }]);
      const opened = await bench.call('catalog.store_state.open_document', STAFF, {
        params: { requestId: item.requestId },
      });
      expect(opened.status).toBe(200);
      expect((await bench.audits()).at(-1)).toMatchObject({
        action: 'catalog.document.opened',
        target: { type: 'seller', id: sellerId },
      });
    });

    it('approves it: the state is on the store, and the seller is told', async () => {
      const { owner, sellerId, item } = await asked();
      const approved = await answer('approve', item);
      expect(approved.body).toEqual({
        requestId: item.requestId,
        status: 'approved',
        version: item.version + 1,
      });
      expect((await answer('approve', item)).body).toEqual(approved.body);
      expect(await stateOf(owner, ANDHRA)).toMatchObject({ status: 'approved', gstin: OF_ANDHRA });
      const [seller] = await bench.db.collection('sellers').find({}).toArray();
      expect(seller).toMatchObject({ version: 2, gstins: [{}, { gstin: OF_ANDHRA }] });
      expect(await bench.events('catalog.storeState.answered')).toEqual([
        { sellerId, accountId: owner.accountId, stateName: 'Andhra Pradesh', approved: true },
      ]);
      expect((await bench.audits()).at(-1)).toMatchObject({
        action: 'catalog.storeState.approved',
        actor: { accountId: STAFF.accountId, role: 'sellerOpsExecutive' },
      });
      expect(await send(owner, ANDHRA)).toMatchObject(CLOSED);
      expect(await answer('reject', item)).toMatchObject(NOT_SENT);
    });

    it('sends it back with a reason, as often as it comes', async () => {
      const { owner, item } = await asked();
      expect((await answer('reject', item)).body).toMatchObject({ status: 'rejected' });
      expect(await stateOf(owner, ANDHRA)).toMatchObject({
        status: 'rejected',
        rejection: {
          at: NOW.toISOString(),
          reason: 'numberMismatch',
          note: 'Read the third page.',
        },
      });
      expect((await bench.events('catalog.storeState.answered')).at(-1)).toMatchObject({
        approved: false,
      });
      expect(await takeBack(owner, ANDHRA)).toMatchObject(NOT_SENT);
      expect(await send(owner, ANDHRA)).toMatchObject({ status: 200 });
      const [again] = (await queue()).items;
      expect(await stateOf(owner, ANDHRA)).toMatchObject({ rejection: null });
      if (again !== undefined) expect((await answer('reject', again)).status).toBe(200);
      expect(await send(owner, ANDHRA)).toMatchObject({ status: 200 });
    });

    it('D-553 rule 11: who applied to sell answers none, and reads why', async () => {
      const { owner, item } = await asked();
      const own = staffOf('d', NOW, owner.personId);
      expect((await queue(own)).items).toMatchObject([{ stop: 'relatedToSeller' }]);
      for (const route of ['approve', 'reject'] as const) {
        expect(await answer(route, item, own)).toMatchObject({ status: 403, code: 'FORBIDDEN' });
      }
      expect(await answer('approve', { ...item, requestId: 'f'.repeat(24) })).toMatchObject({
        status: 404,
      });
    });

    it('of two sellers with one GSTIN, approved at one moment, one has it', async () => {
      const { item } = await asked();
      const other = await bench.store('b', { brand: NILA, gst: gstOf(MAHARASHTRA) });
      await bench.certify(other.owner, ANDHRA);
      expect((await send(other.owner, ANDHRA)).code).toBeUndefined();
      const second = (await queue()).items.find(({ requestId }) => requestId !== item.requestId);
      if (second === undefined) throw new Error('It is not on the list.');
      const answers = await Promise.all([answer('approve', item), answer('approve', second)]);
      expect(answers.map(({ code }) => code).sort()).toEqual(['CATALOG_GSTIN_TAKEN', undefined]);
    });
  });

  describe('once a day', () => {
    const daily = () => bench.service.newStates.daily();
    const openKerala = () => {
      for (const state of bench.others.states) state.warehouse = true;
    };

    it('a state whose warehouse opened is news once to each seller who has it not', async () => {
      const { sellerId, owner } = await bench.store('a', { gst: gstOf(MAHARASHTRA) });
      // Andhra Pradesh was open at the approval: its seller chose without it.
      expect(await daily()).toEqual({ told: 0, deleted: 0 });
      openKerala();
      await bench.store('b', { brand: NILA });
      expect(await daily()).toEqual({ told: 1, deleted: 0 });
      expect(await bench.events('catalog.storeState.opened')).toEqual([
        { sellerId, accountId: owner.accountId, stateName: 'Kerala' },
      ]);
      expect(await daily()).toEqual({ told: 0, deleted: 0 });
      expect((await mine(owner)).states.map(({ name }) => name)).toContain('Kerala');
    });

    it('what nobody came back to goes with its file; one with Seller Ops stays', async () => {
      const { owner } = await bench.store('a', { gst: gstOf(MAHARASHTRA) });
      const documentId = await bench.certify(owner, ANDHRA);
      clock.advance(90 * DAY);
      expect(await daily()).toEqual({ told: 0, deleted: 0 });
      clock.advance(1);
      expect(await daily()).toEqual({ told: 0, deleted: 1 });
      expect(bench.files.get(documentId)?.state).toBe('deleting');
      expect(await stateOf(owner, ANDHRA)).toMatchObject({ status: 'toDo', document: null });
      await bench.certify(owner, ANDHRA);
      await send(owner, ANDHRA);
      clock.advance(200 * DAY);
      expect(await daily()).toEqual({ told: 0, deleted: 0 });
    });

    it('is of the last whole day only', async () => {
      await bench.store('a', { gst: gstOf(MAHARASHTRA) });
      openKerala();
      const [job] = bench.service.newStates.jobs;
      expect(job?.kind).toBe('catalog.storeStates.daily');
      const run = (day: string) => job?.run({ ref: day } as never, { db: bench.db } as never);
      await run('2026-12-28');
      expect(await bench.events('catalog.storeState.opened')).toEqual([]);
      await run('2026-12-29');
      expect(await bench.events('catalog.storeState.opened')).toHaveLength(1);
    });
  });
});
