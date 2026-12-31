import { createFakeClock } from '@beautinique/shared-clock';
import type { SellerApplication, SellerBrand, SellerGst } from '@beautinique/shared-contracts';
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
  MAHARASHTRA,
  openBench,
  sellerOf,
  staffOf,
  type Bench,
} from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

const runs = await integrationRuns('decisions.int.test.ts');
const NOW = new Date('2026-12-30T06:00:00.000Z');
const clock = createFakeClock(NOW);
const ONE = sellerOf('a', NOW);
const TWO = sellerOf('b', NOW);
const STAFF = staffOf('f', NOW);
const OTHER_STAFF = staffOf('e', NOW);

describe.skipIf(!runs)('the answer to an application (D-084, D-552 rules 4, 5 and 11)', () => {
  let bench: Bench;

  beforeAll(async () => {
    bench = await openBench('decisions', clock);
  });
  beforeEach(async () => {
    clock.set(NOW);
    for (const name of ['applications', 'seller_documents', 'sellers', 'brands', 'outbox']) {
      await bench.db.collection(name).deleteMany({});
    }
  });
  afterAll(async () => {
    await bench.close();
  });

  const approve = ({ id, version }: SellerApplication, actor = STAFF) =>
    bench.call('catalog.seller.approve', actor, {
      params: { applicationId: id },
      body: { version },
    });
  const reject = (
    { id, version }: SellerApplication,
    problems: object[] = [{ section: 'brand', reason: 'proofExpired', note: 'It ended in May.' }],
    actor = STAFF,
  ) =>
    bench.call('catalog.seller.reject', actor, {
      params: { applicationId: id },
      body: { version, problems },
    });
  const distributor: SellerBrand = { ...BRAND, relation: 'distributor' };

  describe('an approval', () => {
    it('makes the seller and the brand as they were read, and is audited with who did it', async () => {
      const gst = gstOf(MAHARASHTRA, ANDHRA);
      const sent = await bench.sent(ONE, { gst });
      const { status, body } = await approve(sent);
      expect(status).toBe(200);
      const { sellerId } = body as { sellerId: string };
      expect(body).toEqual({
        applicationId: sent.id,
        status: 'approved',
        version: sent.version + 1,
        sellerId: expect.stringMatching(/^[a-f0-9]{24}$/) as string,
      });
      expect(await bench.db.collection('sellers').find({}).toArray()).toEqual([
        {
          _id: new ObjectId(sellerId),
          accountId: ONE.accountId,
          applicationId: sent.id,
          status: 'active',
          version: 1,
          business: BUSINESS,
          contacts: CONTACTS,
          gstins: gst.registrations,
          agreement: { version: AGREEMENT, at: NOW },
          approvedAt: NOW,
          // Those with an open warehouse now: none of them is news to this seller later.
          statesTold: [MAHARASHTRA, ANDHRA],
        },
      ]);
      expect(await bench.db.collection('brands').find({}).toArray()).toMatchObject([
        { name: 'Kavya', nameKey: 'kavya', sellerId, relation: 'owner' },
      ]);
      expect((await bench.events('catalog.seller.statusChanged')).at(-1)).toEqual({
        applicationId: sent.id,
        accountId: ONE.accountId,
        status: 'approved',
        sellerId,
        sections: [],
        byAppeal: false,
      });
      expect((await bench.audits()).at(-1)).toMatchObject({
        action: 'catalog.application.approved',
        actor: { accountId: STAFF.accountId, role: 'sellerOpsExecutive' },
        scope: { type: 'national' },
        changes: [
          { field: 'sellerId', before: null, after: sellerId },
          { field: 'status', before: 'submitted', after: 'approved' },
        ],
      });
      // What the seller sees names nobody, and nothing changes here any more.
      const theirs = await bench.read(ONE);
      expect(JSON.stringify(theirs)).not.toContain(STAFF.accountId);
      expect(theirs).toMatchObject({ status: 'approved', rejection: null, deletedOn: null });
      const over = { status: 409, code: 'CATALOG_APPLICATION_APPROVED' };
      expect(await bench.save(ONE, 'brand', { ...BRAND, name: 'Nila' })).toMatchObject(over);
      expect(await bench.call('catalog.application.take_back', ONE)).toMatchObject(over);
      expect(
        await bench.call('catalog.application.send', ONE, { body: { version: theirs.version } }),
      ).toMatchObject(over);
    });

    it('the same answer again is the same one; another person’s finds it answered', async () => {
      const sent = await bench.sent(ONE);
      const first = await approve(sent);
      expect((await approve(sent)).body).toEqual(first.body);
      expect(await approve(sent, OTHER_STAFF)).toMatchObject({
        status: 409,
        code: 'CATALOG_APPLICATION_NOT_SENT',
      });
      expect(await reject(sent)).toMatchObject({ code: 'CATALOG_APPLICATION_NOT_SENT' });
      expect(await bench.db.collection('sellers').countDocuments({})).toBe(1);
    });

    it('is of the version that was read: one taken back and sent again is read again', async () => {
      const sent = await bench.sent(ONE);
      await bench.call('catalog.application.take_back', ONE);
      expect(await approve(sent)).toMatchObject({ code: 'CATALOG_APPLICATION_NOT_SENT' });
      const { version } = await bench.read(ONE);
      await bench.call('catalog.application.send', ONE, { body: { version } });
      expect(await approve(sent)).toMatchObject({ code: 'CATALOG_APPLICATION_NOT_SENT' });
      expect(await approve(await bench.read(ONE))).toMatchObject({ status: 200 });
    });

    it('SR-038: nobody answers their own, from whatever account; one that is none is not found', async () => {
      const sent = await bench.sent(ONE);
      const self = staffOf('f', NOW, ONE.personId);
      expect(await approve(sent, self)).toMatchObject({ status: 403, code: 'FORBIDDEN' });
      expect(await reject(sent, undefined, self)).toMatchObject({ status: 403 });
      const none = { ...sent, id: 'f'.repeat(24) };
      expect(await approve(none)).toMatchObject({ status: 404, code: 'NOT_FOUND' });
    });

    it('D-553 rule 11: who applied to sell, from any account, answers no other seller either', async () => {
      const sent = await bench.sent(ONE);
      const seller = staffOf('f', NOW, TWO.personId);
      const no = {
        status: 403,
        code: 'FORBIDDEN',
        message:
          'You applied to sell on Beautinique, or work for a seller here, so you cannot answer for a seller.',
      };
      await bench.sent(TWO, { brand: { name: 'Nila', relation: 'owner' } });
      expect(await approve(sent, seller)).toMatchObject(no);
      expect(await reject(sent, undefined, seller)).toMatchObject(no);
      // Taken back again, it was sent once.
      await bench.call('catalog.application.take_back', TWO);
      expect(await approve(sent, seller)).toMatchObject(no);
      expect(await approve(sent)).toMatchObject({ status: 200 });
    });

    it('one with a draft that was never sent answers as anybody of Seller Ops', async () => {
      const sent = await bench.sent(ONE);
      await bench.fill(TWO, { brand: { name: 'Nila', relation: 'owner' } });
      expect(await approve(sent, staffOf('f', NOW, TWO.personId))).toMatchObject({ status: 200 });
    });

    it('AC-CATALOG-1: of two sellers of one brand, approved at one moment, one gets in', async () => {
      const [one, two] = [
        await bench.sent(ONE, { brand: { name: 'Glow Bar', relation: 'owner' } }),
        await bench.sent(TWO, { brand: { name: 'GLOWBAR™', relation: 'owner' } }),
      ];
      const answers = await Promise.all([approve(one), approve(two, OTHER_STAFF)]);
      expect(answers.map(({ code }) => code).sort()).toEqual(['CATALOG_BRAND_TAKEN', undefined]);
      expect(answers.find(({ code }) => code !== undefined)).toMatchObject({
        status: 409,
        message: 'This brand already has a seller.',
      });
      expect(await bench.db.collection('brands').countDocuments({})).toBe(1);
      expect(await bench.db.collection('sellers').countDocuments({})).toBe(1);
      const statuses = [(await bench.read(ONE)).status, (await bench.read(TWO)).status];
      expect(statuses.sort()).toEqual(['approved', 'submitted']);
    });

    it('of two sellers with one GSTIN, one gets in', async () => {
      const gst: SellerGst = gstOf(MAHARASHTRA);
      const [one, two] = [
        await bench.sent(ONE, { gst }),
        await bench.sent(TWO, { gst, brand: { name: 'Nila', relation: 'owner' } }),
      ];
      const answers = await Promise.all([approve(one), approve(two)]);
      expect(answers.map(({ code }) => code).sort()).toEqual(['CATALOG_GSTIN_TAKEN', undefined]);
      expect(await bench.db.collection('brands').countDocuments({})).toBe(1);
    });
  });

  describe('a brand that has its seller', () => {
    it.each([
      ['its owner', 'an owner', BRAND, BRAND],
      ['its owner', 'a distributor', BRAND, distributor],
      ['a distributor', 'another distributor', distributor, distributor],
    ])('sold by %s: %s cannot send', async (_now, _who, first, second) => {
      await approve(await bench.sent(ONE, { brand: first }));
      const { version } = await bench.fill(TWO, { brand: second });
      expect(
        await bench.call('catalog.application.send', TWO, { body: { version } }),
      ).toMatchObject({ status: 409, code: 'CATALOG_BRAND_TAKEN' });
    });

    it('sold by a distributor: its owner sends, and waits for the change of the seller (D-552 rule 5)', async () => {
      await approve(await bench.sent(ONE, { brand: distributor }));
      const sent = await bench.sent(TWO, { brand: BRAND });
      expect(await approve(sent)).toMatchObject({
        status: 409,
        code: 'CATALOG_BRAND_WITH_DISTRIBUTOR',
      });
      expect((await bench.read(TWO)).status).toBe('submitted');
    });

    it('a GSTIN of another seller is not sent again', async () => {
      const gst = gstOf(MAHARASHTRA);
      await approve(await bench.sent(ONE, { gst }));
      const { version } = await bench.fill(TWO, {
        gst,
        brand: { name: 'Nila', relation: 'owner' },
      });
      expect(
        await bench.call('catalog.application.send', TWO, { body: { version } }),
      ).toMatchObject({ status: 409, code: 'CATALOG_GSTIN_TAKEN' });
    });
  });

  describe('a rejection', () => {
    const problems = [
      { section: 'brand', reason: 'proofExpired', note: 'It ended in May.' },
      { section: 'brand', reason: 'nameMismatch', note: null },
      { section: 'contacts', reason: 'notReachable', note: null },
    ];

    it('says what to put right, by "Seller Ops", and is audited by its sections', async () => {
      const sent = await bench.sent(ONE);
      clock.advance(DAY);
      const { body } = await reject(sent, problems);
      expect(body).toEqual({
        applicationId: sent.id,
        status: 'rejected',
        version: sent.version + 1,
        sellerId: null,
      });
      const theirs = await bench.read(ONE);
      expect(theirs).toMatchObject({
        status: 'rejected',
        sections: { business: 'done', brand: 'fix', gst: 'done', contacts: 'fix' },
        rejection: { at: new Date(NOW.getTime() + DAY).toISOString(), problems },
        deletedOn: null,
        documentsDeletedOn: new Date(NOW.getTime() + 31 * DAY).toISOString(),
      });
      expect(JSON.stringify(theirs)).not.toContain(STAFF.accountId);
      expect((await bench.events('catalog.seller.statusChanged')).at(-1)).toMatchObject({
        status: 'rejected',
        sections: ['brand', 'contacts'],
        byAppeal: false,
      });
      expect((await bench.audits()).at(-1)).toMatchObject({
        action: 'catalog.application.rejected',
        changes: [
          { field: 'sections', before: null, after: 'brand, contacts' },
          { field: 'status', before: 'submitted', after: 'rejected' },
        ],
      });
      // The same answer again, as when its own was lost.
      expect((await reject(sent, problems)).body).toEqual(body);
      expect(await approve(sent)).toMatchObject({ code: 'CATALOG_APPLICATION_NOT_SENT' });
    });

    it('is sent again once every section that it named was looked at', async () => {
      await reject(await bench.sent(ONE), problems);
      const send = async () => {
        const { version } = await bench.read(ONE);
        return bench.call('catalog.application.send', ONE, { body: { version } });
      };
      expect(await send()).toMatchObject({
        code: 'CATALOG_APPLICATION_INCOMPLETE',
        details: { sections: ['brand', 'contacts'] },
      });
      // A new proof puts the brand right; the contacts are right as they are, and are saved again.
      await bench.add(ONE, 'brandProof');
      expect((await bench.read(ONE)).sections).toMatchObject({ brand: 'done', contacts: 'fix' });
      expect(await bench.save(ONE, 'contacts', CONTACTS)).toMatchObject({
        body: { sections: { contacts: 'done' }, status: 'rejected' },
      });
      expect((await send()).body).toMatchObject({ status: 'submitted', rejection: null });
      expect((await bench.audits()).at(-1)).toMatchObject({
        action: 'catalog.application.sent',
        changes: [{}, { before: 'rejected', after: 'submitted' }],
      });
      expect(await approve(await bench.read(ONE))).toMatchObject({ status: 200 });
    });
  });
});
