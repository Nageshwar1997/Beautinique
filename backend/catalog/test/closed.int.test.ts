import { openSealed } from '@beautinique/backend-crypto/break-glass';
import { SEALED_RECORDS_COLLECTION } from '@beautinique/backend-crypto/mongo';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  legalHoldEnd,
  type SellerApplication,
  type SellerDocumentKind,
  type StoreStateReview,
} from '@beautinique/shared-contracts';
import { BSON, ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { yearsAfter } from '../src/closed.ts';
import { CLOSED_SELLERS } from '../src/records.ts';
import {
  ANDHRA,
  BRAND,
  BUSINESS,
  CONTACTS,
  gstOf,
  KERALA,
  MAHARASHTRA,
  openBench,
  sellerOf,
  staffOf,
  TEST_OPENING_KEY,
  type Bench,
} from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

const runs = await integrationRuns('closed.int.test.ts');
const NOW = new Date('2026-12-31T06:00:00.000Z');
const clock = createFakeClock(NOW);
const STAFF = staffOf('f', NOW);
const A = 'a'.repeat(24);
const THREE_YEARS = '2029-12-31T06:00:00.000Z';
const SEVENTY_TWO_MONTHS = '2032-12-31T06:00:00.000Z';
/** What the forms of a seller hold that nothing but a sealed copy may hold after the closing. */
const PRIVATE = [
  BUSINESS.addressLines[0],
  BUSINESS.pincode,
  BUSINESS.msmeNumber,
  CONTACTS.customerCare.email,
  CONTACTS.customerCare.phone,
  CONTACTS.grievanceOfficer.name,
  CONTACTS.grievanceOfficer.email,
  CONTACTS.grievanceOfficer.phone,
] as string[];

it('the years of a file end on the same day; of 29 February, on 1 March', () => {
  expect(yearsAfter(NOW, 3).toISOString()).toBe(THREE_YEARS);
  expect(yearsAfter(new Date('2028-02-29T06:00:00.000Z'), 3).toISOString()).toBe(
    '2031-03-01T06:00:00.000Z',
  );
});

describe.skipIf(!runs)('an account closed for good (D-554 rules 12 and 13)', () => {
  let bench: Bench;

  beforeAll(async () => {
    bench = await openBench('closed', clock);
  });
  beforeEach(async () => {
    clock.set(NOW);
    bench.files.clear();
    for (const state of bench.others.states) state.warehouse = true;
    for (const { name } of await bench.db.listCollections({}, { nameOnly: true }).toArray()) {
      if (!['migrations', 'leases', 'timers', 'settings'].includes(name)) {
        await bench.db.collection(name).deleteMany({});
      }
    }
  });
  afterAll(async () => {
    await bench.close();
  });

  const rows = (name: string) => bench.db.collection(name).find().sort({ _id: 1 }).toArray();
  const LIVE = ['applications', 'seller_documents', 'sellers', 'brands', 'store_states'];
  const left = async () =>
    Object.fromEntries(
      await Promise.all(LIVE.map(async (name) => [name, (await rows(name)).length] as const)),
    );
  const NOTHING_LEFT = Object.fromEntries(LIVE.map((name) => [name, 0]));
  /** The held copies by collection, opened with the key that only a test has. */
  const held = async () => {
    const copies = new Map<string, Record<string, unknown>[]>();
    for (const copy of await rows(SEALED_RECORDS_COLLECTION)) {
      const collection = copy['collection'] as string;
      expect(copy).toMatchObject({ accountId: new ObjectId(A), eraseAt: legalHoldEnd(NOW) });
      const fields = openSealed(copy['sealed'] as string, TEST_OPENING_KEY, {
        service: 'catalog',
        collection,
        recordId: copy['recordId'] as string,
      });
      copies.set(collection, [...(copies.get(collection) ?? []), fields]);
    }
    return copies;
  };
  const countsOf = (copies: Awaited<ReturnType<typeof held>>) =>
    Object.fromEntries([...copies].map(([name, all]) => [name, all.length]));
  /** Which files go, and when, once the daily job told media. */
  const leaving = () =>
    [...bench.files.entries()].flatMap(([id, { state, deleteAt }]) =>
      state === 'deleting' ? [[id, deleteAt] as const] : [],
    );

  /** One more state sent to Seller Ops, and what they read of it. */
  const sendState = async (
    owner: Awaited<ReturnType<Bench['store']>>['owner'],
    stateCode: number,
  ) => {
    const documentId = await bench.certify(owner, stateCode);
    const gstin = gstOf(stateCode).registrations[0]?.gstin ?? '';
    const answer = await bench.call('catalog.store_state.send', owner, {
      params: { stateCode: String(stateCode) },
      body: { version: 1, gstin },
    });
    expect(answer.code).toBeUndefined();
    const { items } = (await bench.call('catalog.store_state.queue', STAFF)).body as {
      items: StoreStateReview[];
    };
    const [item] = items;
    if (item === undefined) throw new Error('The state is not with Seller Ops.');
    return { documentId, gstin, item };
  };

  it('of a store there stays the name of the business, its GSTINs and where its files are; the rest only sealed', async () => {
    const gst = gstOf(MAHARASHTRA);
    const { sellerId, owner, applicationId } = await bench.store('a', { gst });
    const andhra = await sendState(owner, ANDHRA);
    const approved = await bench.call('catalog.store_state.approve', STAFF, {
      params: { requestId: andhra.item.requestId },
      body: { version: andhra.item.version },
    });
    expect(approved.code).toBeUndefined();
    const kerala = await sendState(owner, KERALA);
    const other = await bench.store('b', {
      brand: { ...BRAND, name: 'Nila' },
      gst: gstOf(ANDHRA),
    });
    const before = await left();
    const ofApplication = (await rows('seller_documents')).filter(
      (file) => file['applicationId'] === applicationId,
    );
    const idOf = (kind: SellerDocumentKind) =>
      String(ofApplication.find((file) => file['kind'] === kind)?._id);

    await bench.closeAccount(A);

    // Only the other store is left on every screen.
    expect(before).toEqual({
      applications: 2,
      seller_documents: 8,
      sellers: 2,
      brands: 2,
      store_states: 2,
    });
    expect(await left()).toEqual({
      applications: 1,
      seller_documents: 8,
      sellers: 1,
      brands: 1,
      store_states: 0,
    });
    expect((await rows('sellers')).map(({ _id }) => String(_id))).toEqual([other.sellerId]);
    expect((await bench.call('catalog.store.mine', owner)).status).toBe(404);
    expect((await bench.call('catalog.application.mine', owner)).body).toMatchObject({
      application: null,
    });
    const file = (
      assetId: string,
      recordId: string,
      kind: SellerDocumentKind,
      stateCode: number | null,
      deleteAt: string,
    ) => ({ assetId, recordId, kind, stateCode, deleteAt: new Date(deleteAt) });
    const [closed, ...more] = await rows(CLOSED_SELLERS);
    expect(more).toEqual([]);
    expect(closed).toEqual({
      _id: new ObjectId(sellerId),
      name: BUSINESS.name,
      gstins: [...gst.registrations, { stateCode: ANDHRA, gstin: andhra.gstin }],
      approvedAt: NOW,
      closedAt: NOW,
      files: expect.any(Array) as unknown,
    });
    expect(closed?.['files']).toHaveLength(4);
    expect(closed?.['files']).toEqual(
      expect.arrayContaining([
        file(idOf('pan'), applicationId, 'pan', null, THREE_YEARS),
        file(idOf('brandProof'), applicationId, 'brandProof', null, THREE_YEARS),
        file(
          idOf('gstCertificate'),
          applicationId,
          'gstCertificate',
          MAHARASHTRA,
          SEVENTY_TWO_MONTHS,
        ),
        file(
          andhra.documentId,
          andhra.item.requestId,
          'gstCertificate',
          ANDHRA,
          SEVENTY_TWO_MONTHS,
        ),
      ]),
    );

    // The sealed copies say all of it, for whoever has the owner's key.
    const copies = await held();
    expect(countsOf(copies)).toEqual({
      applications: 1,
      seller_documents: 5,
      sellers: 1,
      brands: 1,
      store_states: 2,
    });
    expect(copies.get('sellers')?.[0]).toMatchObject({
      accountId: A,
      business: BUSINESS,
      contacts: CONTACTS,
    });
    expect(copies.get('brands')?.[0]).toMatchObject({ name: BRAND.name, sellerId });
    expect(copies.get('applications')?.[0]).toMatchObject({
      status: 'approved',
      brand: { value: BRAND },
    });

    // The daily job tells media each file's day, and catalog forgets the file.
    await bench.service.retention.daily();
    expect(new Map(leaving())).toEqual(
      new Map([
        [idOf('pan'), THREE_YEARS],
        [idOf('brandProof'), THREE_YEARS],
        [idOf('gstCertificate'), SEVENTY_TWO_MONTHS],
        [andhra.documentId, SEVENTY_TWO_MONTHS],
        [kerala.documentId, NOW.toISOString()],
      ]),
    );
    expect(await rows('seller_documents')).toHaveLength(3);
  });

  it('nothing of its people is in the database in the clear, and audit has the closing once', async () => {
    await bench.store('a');
    const clear = async () => {
      const found = new Set<string>();
      for (const { name } of await bench.db.listCollections({}, { nameOnly: true }).toArray()) {
        for (const row of await rows(name)) {
          const text = BSON.EJSON.stringify(row);
          for (const one of PRIVATE) if (text.includes(one)) found.add(one);
        }
      }
      return [...found].toSorted();
    };
    // They are all there before: the test looks for the right words.
    expect(await clear()).toEqual(PRIVATE.toSorted());
    const { _id: sellerId } = (await rows('sellers'))[0] ?? {};

    await bench.closeAccount(A);

    expect(await clear()).toEqual([]);
    const closings = (await bench.audits()).filter(({ action }) => action.endsWith('.closed'));
    expect(closings).toEqual([
      expect.objectContaining({
        action: 'catalog.store.closed',
        actor: null,
        target: { type: 'seller', id: String(sellerId) },
        scope: null,
        changes: [{ field: 'status', shown: true, before: 'active', after: 'closed' }],
        requestId: `close-${A}`,
      }),
    ]);
  });

  it('its brand and its GSTIN are free at once: another seller has them with a whole application', async () => {
    const gst = gstOf(MAHARASHTRA);
    await bench.store('a', { gst });
    const next = sellerOf('b', NOW);
    const { version } = await bench.fill(next, { gst });
    const send = () => bench.call('catalog.application.send', next, { body: { version } });
    expect(await send()).toMatchObject({ status: 409, code: 'CATALOG_BRAND_TAKEN' });

    await bench.closeAccount(A);

    const { code, body } = await send();
    expect(code).toBeUndefined();
    const sent = body as SellerApplication;
    const approved = await bench.call('catalog.seller.approve', STAFF, {
      params: { applicationId: sent.id },
      body: { version: sent.version },
    });
    expect(approved.code).toBeUndefined();
    expect(await rows('sellers')).toMatchObject([
      { accountId: 'b'.repeat(24), gstins: gst.registrations },
    ]);
    expect(await rows('brands')).toMatchObject([{ name: BRAND.name }]);
  });

  it.each(['draft', 'sent', 'appealed'] as const)(
    'an application that was not approved goes wherever it had got to: %s',
    async (how) => {
      const seller = sellerOf('a', NOW);
      let uploads = 0;
      if (how === 'draft') {
        await bench.fill(seller);
        // An upload under way has no file on the application yet: no copy is of it.
        const upload = await bench.call('catalog.document.upload', seller, {
          body: { kind: 'brandProof', stateCode: null, type: 'pdf', bytes: 10 },
        });
        expect(upload.code).toBeUndefined();
        uploads = 1;
      } else {
        const { id, version } = await bench.sent(seller);
        if (how === 'appealed') {
          await bench.call('catalog.seller.reject', STAFF, {
            params: { applicationId: id },
            body: { version, problems: [{ section: 'brand', reason: 'proofExpired', note: null }] },
          });
          const appeal = await bench.call('catalog.appeal.send', seller, {
            body: { version: version + 1, text: 'The proof is of 2027.' },
          });
          expect(appeal.code).toBeUndefined();
        }
      }

      await bench.closeAccount(A);

      expect(await left()).toEqual({ ...NOTHING_LEFT, seller_documents: 3 + uploads });
      const copies = await held();
      expect(countsOf(copies)).toEqual({ applications: 1, seller_documents: 3 });
      expect(copies.get('applications')?.[0]).toMatchObject({
        status: { draft: 'draft', sent: 'submitted', appealed: 'rejected' }[how],
        contacts: { value: CONTACTS },
      });
      expect(await rows(CLOSED_SELLERS)).toEqual([]);
      expect((await bench.audits()).some(({ action }) => action.endsWith('.closed'))).toBe(false);
      expect(
        (await bench.call('catalog.seller.queue', STAFF, { query: { queue: 'toCheck' } })).body,
      ).toMatchObject({ items: [] });

      expect(await bench.service.retention.daily()).toMatchObject({ files: 3 + uploads });
      expect(leaving().map(([, deleteAt]) => deleteAt)).toEqual(
        Array.from({ length: 3 }, () => NOW.toISOString()),
      );
      expect(await left()).toEqual(NOTHING_LEFT);
    },
  );

  it('of a person of a store catalog has nothing, and the store stays as it is', async () => {
    await bench.store('a');
    const before = await left();
    await bench.closeAccount('d'.repeat(24));
    expect(await left()).toEqual(before);
    for (const name of [CLOSED_SELLERS, SEALED_RECORDS_COLLECTION]) {
      expect(await rows(name)).toEqual([]);
    }
  });

  it('the database takes nothing more of a closed store than that: no address, contact or account', async () => {
    const good = () => ({
      _id: new ObjectId(),
      name: BUSINESS.name,
      gstins: gstOf(MAHARASHTRA).registrations,
      approvedAt: NOW,
      closedAt: NOW,
      files: [],
    });
    const closed = bench.db.collection(CLOSED_SELLERS);
    await closed.insertOne(good());
    for (const extra of [
      { accountId: A },
      { contacts: CONTACTS },
      { business: BUSINESS },
      { gstins: [{ ...gstOf(MAHARASHTRA).registrations[0], address: 'Market Yard' }] },
      { files: [{ assetId: 'x' }] },
    ]) {
      await expect(closed.insertOne({ ...good(), ...extra })).rejects.toThrow(/validation/i);
    }
  });
});
