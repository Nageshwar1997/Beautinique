import type { Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  catalogPermissions,
  SELLER_QUEUE_PAGE,
  type SellerQueue,
  type SellerQueueItem,
  type SellerReview,
} from '@beautinique/shared-contracts';
import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  AGREEMENT,
  ANDHRA,
  BRAND,
  BUSINESS,
  CONTACTS,
  DAY,
  gstOf,
  leadOf,
  MAHARASHTRA,
  openBench,
  sellerOf,
  staffOf,
  type Bench,
} from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

const runs = await integrationRuns('review.int.test.ts');
const NOW = new Date('2026-12-30T06:00:00.000Z');
const clock = createFakeClock(NOW);
const ONE = sellerOf('a', NOW);
const TWO = sellerOf('b', NOW);
const THREE = sellerOf('c', NOW);
const STAFF = staffOf('f', NOW);
const LEAD = leadOf('e', NOW);
/** Master reads the applications of everyone, and opens and answers none (D-553 rule 4). */
const MASTER: Actor = {
  ...STAFF,
  accountId: '9'.repeat(24),
  app: 'master',
  grants: [
    { role: 'master', permission: catalogPermissions.sellerRead.name, scope: { type: 'global' } },
  ],
};
const NILA = { name: 'Nila', relation: 'owner' as const };
const later = (days: number) => new Date(NOW.getTime() + days * DAY).toISOString();

describe.skipIf(!runs)('what Seller Ops reads (D-553 rules 3 to 5)', () => {
  let bench: Bench;

  beforeAll(async () => {
    bench = await openBench('review', clock);
  });
  beforeEach(async () => {
    clock.set(NOW);
    bench.files.clear();
    for (const name of ['applications', 'seller_documents', 'sellers', 'brands', 'outbox']) {
      await bench.db.collection(name).deleteMany({});
    }
  });
  afterAll(async () => {
    await bench.close();
  });

  const list = async (queue: SellerQueue, cursor?: string, actor = STAFF) => {
    const answer = await bench.call('catalog.seller.queue', actor, {
      query: { queue, ...(cursor === undefined ? {} : { cursor }) },
    });
    expect(answer.code).toBeUndefined();
    return answer.body as { items: SellerQueueItem[]; next: string | null };
  };
  const names = async (queue: SellerQueue) => (await list(queue)).items.map(({ brand }) => brand);
  const counts = async () => (await bench.call('catalog.seller.counts', STAFF)).body;
  const review = async (applicationId: string, actor = STAFF) =>
    bench.call('catalog.seller.review', actor, { params: { applicationId } });
  const reviewed = async (applicationId: string, actor = STAFF) =>
    (await review(applicationId, actor)).body as SellerReview;
  const reject = async (seller: Actor, actor = STAFF) => {
    const { id, version } = await bench.read(seller);
    await bench.call('catalog.seller.reject', actor, {
      params: { applicationId: id },
      body: { version, problems: [{ section: 'brand', reason: 'proofExpired', note: 'May.' }] },
    });
    return bench.read(seller);
  };
  const appeal = async (seller: Actor) => {
    const { version } = await bench.read(seller);
    await bench.call('catalog.appeal.send', seller, {
      body: { version, text: 'The proof is of 2027.' },
    });
  };

  describe('the lists', () => {
    it('each application is on the one list of what it waits for, or of its answer', async () => {
      expect(await counts()).toEqual({ toCheck: 0, appeals: 0, states: 0 });
      const { id } = await bench.sent(ONE);
      expect(await counts()).toEqual({ toCheck: 1, appeals: 0, states: 0 });
      expect((await list('toCheck')).items).toEqual([
        {
          applicationId: id,
          business: BUSINESS.name,
          brand: 'Kavya',
          relation: 'owner',
          at: NOW.toISOString(),
          days: 0,
          late: false,
          marks: [],
        },
      ]);
      clock.advance(DAY);
      await reject(ONE);
      expect(await names('toCheck')).toEqual([]);
      expect((await list('sentBack')).items).toMatchObject([
        { applicationId: id, at: later(1), days: null, late: false },
      ]);
      clock.advance(DAY);
      await appeal(ONE);
      expect(await names('sentBack')).toEqual([]);
      expect(await counts()).toEqual({ toCheck: 0, appeals: 1, states: 0 });
      expect((await list('appeals')).items).toMatchObject([
        { applicationId: id, at: later(2), days: 0 },
      ]);
      const { version } = await bench.read(ONE);
      await bench.call('catalog.appeal.approve', LEAD, {
        params: { applicationId: id },
        body: { version },
      });
      expect(await names('appeals')).toEqual([]);
      expect((await list('approved')).items).toMatchObject([{ applicationId: id, at: later(2) }]);
    });

    it('a draft and one that was taken back are nowhere, and neither is one that is erased', async () => {
      await bench.fill(ONE);
      await bench.sent(TWO, { brand: NILA });
      await bench.call('catalog.application.take_back', TWO);
      const { id } = await bench.sent(THREE, { brand: { ...NILA, name: 'Meghna' } });
      await reject(THREE);
      clock.advance(91 * DAY);
      await bench.service.retention.daily();
      for (const queue of ['toCheck', 'appeals', 'sentBack', 'approved'] as const) {
        expect(await names(queue), queue).toEqual([]);
      }
      expect((await bench.read(THREE)).id).toBe(id);
      expect(await bench.read(THREE)).toMatchObject({ business: { value: null } });
    });

    it('those that wait: the oldest first, late once Master’s days are over', async () => {
      await bench.sent(ONE);
      clock.advance(DAY);
      await bench.sent(TWO, { brand: NILA });
      clock.advance(2 * DAY);
      expect((await list('toCheck')).items).toMatchObject([
        { brand: 'Kavya', days: 3, late: false },
        { brand: 'Nila', days: 2, late: false },
      ]);
      clock.advance(1);
      expect((await list('toCheck')).items).toMatchObject([
        { brand: 'Kavya', days: 3, late: true },
        { brand: 'Nila', days: 2, late: false },
      ]);
      // The answered ones: the newest first.
      await reject(ONE);
      clock.advance(DAY);
      await reject(TWO);
      expect(await names('sentBack')).toEqual(['Nila', 'Kavya']);
    });

    it('goes on from page to page, those of one moment too, and leaves none out', async () => {
      await bench.sent(ONE);
      const [record] = await bench.db.collection('applications').find({}).toArray();
      const total = 2 * SELLER_QUEUE_PAGE + 3;
      // Copies that differ in the account and the brand; every four of them were sent together.
      await bench.db.collection('applications').insertMany(
        Array.from({ length: total - 1 }, (_, at) => ({
          ...record,
          _id: new ObjectId(),
          accountId: (at + 1).toString(16).padStart(24, '0'),
          brandKey: `brand${String(at)}`,
          gst: { version: 1, value: { registrations: [] } },
          sentAt: new Date(NOW.getTime() + (Math.floor(at / 4) + 1) * 1000),
        })),
      );
      const seen: string[] = [];
      const sizes: number[] = [];
      let cursor: string | undefined;
      do {
        const page = await list('toCheck', cursor);
        sizes.push(page.items.length);
        seen.push(...page.items.map(({ applicationId }) => applicationId));
        cursor = page.next ?? undefined;
      } while (cursor !== undefined);
      expect(sizes).toEqual([SELLER_QUEUE_PAGE, SELLER_QUEUE_PAGE, 3]);
      expect(new Set(seen).size).toBe(total);
      expect(
        await bench.call('catalog.seller.queue', STAFF, {
          query: { queue: 'toCheck', cursor: 'nowhere' },
        }),
      ).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    });

    it('marks the same brand or GSTIN elsewhere, a distributor of the brand and a related party', async () => {
      const marks = async (queue: SellerQueue = 'toCheck') =>
        Object.fromEntries((await list(queue)).items.map((item) => [item.brand, item.marks]));
      const gst = gstOf(MAHARASHTRA);
      await bench.sent(ONE, { gst, brand: BRAND });
      expect(await marks()).toEqual({ Kavya: [] });
      // The same brand by its letters, and the same GSTIN.
      await bench.sent(TWO, { gst, brand: { name: 'KAVYA™', relation: 'distributor' } });
      const both = ['sameBrand', 'sameGstin'];
      expect(await marks()).toEqual({ Kavya: both, 'KAVYA™': both });
      // A draft is nobody's, whatever it says.
      await bench.call('catalog.application.take_back', TWO);
      expect(await marks()).toEqual({ Kavya: [] });
      const sent = await bench.call('catalog.application.send', TWO, {
        body: { version: (await bench.read(TWO)).version },
      });
      expect(sent.status).toBe(200);
      // One that was sent back may come again: it still counts.
      await reject(TWO);
      expect(await marks()).toEqual({ Kavya: both });
      expect(await marks('sentBack')).toEqual({ 'KAVYA™': [] });

      await bench.call('catalog.application.send', TWO, { body: { version: 0 } });
      await bench.store('c', {
        brand: { name: 'Meghna', relation: 'distributor' },
        business: { ...BUSINESS, relatedParty: true, platformEquityPercent: 40 },
      });
      const owner = sellerOf('d', NOW);
      await bench.sent(owner, { brand: { name: 'Meghna', relation: 'owner' } });
      expect(await marks()).toMatchObject({ Meghna: ['sameBrand', 'brandHasDistributor'] });
      // An approved one shows only what is of the seller.
      expect(await marks('approved')).toEqual({ Meghna: ['relatedParty'] });
    });
  });

  describe('one application', () => {
    it('is as it was sent, with the names of its states and of its files, and names nobody', async () => {
      const gst = gstOf(MAHARASHTRA, ANDHRA);
      const sent = await bench.sent(ONE, { gst });
      clock.advance(4 * DAY);
      const read = await reviewed(sent.id);
      expect(read).toEqual({
        applicationId: sent.id,
        status: 'submitted',
        version: sent.version,
        sentAt: NOW.toISOString(),
        days: 4,
        late: true,
        marks: [],
        business: BUSINESS,
        brand: BRAND,
        gst,
        contacts: CONTACTS,
        states: [
          { code: MAHARASHTRA, name: 'Maharashtra' },
          { code: ANDHRA, name: 'Andhra Pradesh' },
        ],
        documents: sent.documents,
        agreement: { version: AGREEMENT, at: NOW.toISOString() },
        decision: null,
        appeal: null,
        waitsFor: 'answer',
        stop: null,
      });
      expect(JSON.stringify(read)).not.toContain(ONE.accountId);
      // Master reads the same.
      expect(await reviewed(sent.id, MASTER)).toEqual(read);
    });

    it('is there from its sending: a draft, one taken back and one that is none are a 404', async () => {
      const { id } = await bench.fill(ONE);
      const none = { status: 404, code: 'NOT_FOUND' };
      expect(await review(id)).toMatchObject(none);
      expect(await review('f'.repeat(24))).toMatchObject(none);
      const { version } = await bench.read(ONE);
      await bench.call('catalog.application.send', ONE, { body: { version } });
      expect(await review(id)).toMatchObject({ status: 200 });
      await bench.call('catalog.application.take_back', ONE);
      expect(await review(id)).toMatchObject(none);
    });

    it('sent back, it shows its answer, and nothing that its seller changed since', async () => {
      const sent = await bench.sent(ONE);
      await reject(ONE);
      expect(await reviewed(sent.id)).toMatchObject({
        status: 'rejected',
        days: null,
        decision: {
          result: 'rejected',
          at: NOW.toISOString(),
          problems: [{ section: 'brand', reason: 'proofExpired', note: 'May.' }],
        },
        waitsFor: null,
        stop: null,
        brand: BRAND,
      });
      clock.advance(DAY);
      await bench.save(ONE, 'brand', { ...BRAND, name: 'Kavya Gold' });
      await bench.add(ONE, 'brandProof');
      const read = await reviewed(sent.id);
      expect(read).toMatchObject({ brand: null, business: BUSINESS });
      expect(read.documents).toEqual(sent.documents);
    });

    it('an appeal shows what the seller says; who cannot answer is told why', async () => {
      const sent = await bench.sent(ONE);
      await reject(ONE);
      await appeal(ONE);
      expect(await reviewed(sent.id, LEAD)).toMatchObject({
        status: 'rejected',
        brand: BRAND,
        appeal: { text: 'The proof is of 2027.', sentAt: NOW.toISOString(), note: null },
        waitsFor: 'appeal',
        stop: null,
      });
      expect((await reviewed(sent.id, STAFF)).stop).toBe('ownRejection');
      expect((await reviewed(sent.id, leadOf('d', NOW, ONE.personId))).stop).toBe(
        'relatedToSeller',
      );
      await bench.call('catalog.appeal.take_back', ONE);
      expect(await reviewed(sent.id, STAFF)).toMatchObject({
        appeal: null,
        waitsFor: null,
        stop: null,
      });
    });
  });

  describe('its documents', () => {
    const open = (applicationId: string, documentId: string, actor = STAFF) =>
      bench.call('catalog.seller.document', actor, { params: { applicationId, documentId } });

    it('D-552 rule 8: each opening is audited with who did it, and Master opens none', async () => {
      const sent = await bench.sent(ONE);
      const pan = sent.documents.find(({ kind }) => kind === 'pan');
      const documentId = pan?.id ?? '';
      const before = (await bench.audits()).length;
      for (let time = 0; time < 2; time += 1) {
        expect((await open(sent.id, documentId)).body).toEqual({
          url: `https://storage.example/${documentId}?signed`,
          expiresAt: new Date(NOW.getTime() + 300_000).toISOString(),
        });
      }
      const entries = (await bench.audits()).slice(before);
      expect(entries).toHaveLength(2);
      expect(entries[0]).toMatchObject({
        action: 'catalog.document.opened',
        actor: { accountId: STAFF.accountId, role: 'sellerOpsExecutive' },
        target: { type: 'seller_application', id: sent.id },
        changes: [
          { field: 'documentId', after: documentId },
          { field: 'kind', after: 'pan' },
        ],
      });
      expect(await open(sent.id, documentId, MASTER)).toMatchObject({
        status: 403,
        code: 'FORBIDDEN',
      });
      expect(await bench.audits()).toHaveLength(before + 2);
    });

    it('of another application, of a draft, or added since the answer: a 404, and no entry', async () => {
      const one = await bench.sent(ONE);
      const two = await bench.sent(TWO, { brand: NILA });
      const none = { status: 404, code: 'NOT_FOUND' };
      expect(await open(one.id, two.documents[0]?.id ?? '')).toMatchObject(none);
      await reject(ONE);
      clock.advance(DAY);
      const added = await bench.add(ONE, 'brandProof');
      expect(await open(one.id, added)).toMatchObject(none);
      expect(await open(one.id, one.documents[0]?.id ?? '')).toMatchObject({ status: 200 });
      await bench.call('catalog.application.take_back', TWO);
      expect(await open(two.id, two.documents[0]?.id ?? '')).toMatchObject(none);
      const opened = (await bench.audits()).filter(
        ({ action }) => action === 'catalog.document.opened',
      );
      expect(opened).toHaveLength(1);
    });
  });
});
