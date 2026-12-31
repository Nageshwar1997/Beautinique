import type { Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import type { StoreContacts, StoreStateReview } from '@beautinique/shared-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  ANDHRA,
  BRAND,
  BUSINESS,
  CONTACTS,
  gstOf,
  leadOf,
  MAHARASHTRA,
  openBench,
  ownerOf,
  staffOf,
  storeStaffOf,
  type Bench,
} from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

// The people of an approved store in catalog (D-554): who customers reach, which its owner changes at
// once, what the store's staff read, and that none of them answers for a seller.

const runs = await integrationRuns('store-people.int.test.ts');
const NOW = new Date('2026-12-31T06:00:00.000Z');
const clock = createFakeClock(NOW);
const FORBIDDEN = { status: 403, code: 'FORBIDDEN' };
const CHANGED: StoreContacts['value'] = {
  customerCare: { email: 'help@kavya.example', phone: '02024260001' },
  grievanceOfficer: CONTACTS.grievanceOfficer,
};

describe.skipIf(!runs)('D-554: the people of a store', () => {
  let bench: Bench;

  beforeAll(async () => {
    bench = await openBench('store_people', clock);
  });
  beforeEach(async () => {
    const collections = await bench.db.listCollections({ type: 'collection' }).toArray();
    await Promise.all(collections.map(({ name }) => bench.db.collection(name).deleteMany({})));
    bench.files.clear();
    bench.others.storeStaff.clear();
  });
  afterAll(async () => {
    await bench.close();
  });

  const contactsOf = (owner: Actor) => bench.call('catalog.store_contacts.mine', owner);
  const change = (owner: Actor, body: StoreContacts) =>
    bench.call('catalog.store_contacts.change', owner, { body });

  describe('rule 1: who customers reach', () => {
    it('the owner changes them at once, and audit has which part, without a name or a phone', async () => {
      const { owner, sellerId } = await bench.store('a');
      expect((await contactsOf(owner)).body).toEqual({ version: 1, value: CONTACTS });
      const saved = await change(owner, { version: 1, value: CHANGED });
      expect(saved).toMatchObject({ status: 200, body: { version: 2, value: CHANGED } });
      expect((await contactsOf(owner)).body).toEqual(saved.body);
      const audits = (await bench.audits()).filter(
        ({ action }) => action === 'catalog.storeContacts.changed',
      );
      expect(audits).toMatchObject([
        {
          actor: { accountId: owner.accountId, role: 'accountOwner' },
          target: { type: 'seller', id: sellerId },
          scope: { type: 'seller', id: sellerId },
          changes: [{ field: 'customerCare', shown: false }],
        },
      ]);
      expect(JSON.stringify(audits)).not.toMatch(/help@kavya|02024260001|Asha/u);
    });

    it('the same save again changes nothing, and audit has it once', async () => {
      const { owner } = await bench.store('a');
      const saved = await change(owner, { version: 1, value: CHANGED });
      expect((await change(owner, { version: 1, value: CHANGED })).body).toEqual(saved.body);
      const audits = await bench.audits();
      expect(
        audits.filter(({ action }) => action === 'catalog.storeContacts.changed'),
      ).toHaveLength(1);
    });

    it('a form that is older than the last change is not saved', async () => {
      const { owner } = await bench.store('a');
      await change(owner, { version: 1, value: CHANGED });
      const older = {
        ...CONTACTS,
        customerCare: { ...CONTACTS.customerCare, phone: '02024269999' },
      };
      expect(await change(owner, { version: 1, value: older })).toMatchObject({
        status: 409,
        code: 'CONFLICT',
      });
      expect((await contactsOf(owner)).body).toEqual({ version: 2, value: CHANGED });
    });

    it('takes no phone that is none', async () => {
      const { owner } = await bench.store('a');
      const wrong = { ...CHANGED, customerCare: { email: 'help@kavya.example', phone: '12' } };
      expect(await change(owner, { version: 1, value: wrong })).toMatchObject({
        status: 400,
        code: 'VALIDATION_FAILED',
      });
    });

    it('SR-034: the owner of one store neither reads nor changes another’s', async () => {
      const { sellerId } = await bench.store('a');
      const other = await bench.store('b', {
        business: { ...BUSINESS, name: 'Meghna Botanics LLP' },
        brand: { ...BRAND, name: 'Meghna' },
        gst: gstOf(ANDHRA),
      });
      await change(other.owner, { version: 1, value: CHANGED });
      expect((await contactsOf(ownerOf('a', NOW, sellerId))).body).toEqual({
        version: 1,
        value: CONTACTS,
      });
    });
  });

  describe('rule 4: the store’s staff', () => {
    it('read its record without an authenticator, and neither its contacts nor its other work', async () => {
      const { sellerId } = await bench.store('a');
      const staff = storeStaffOf('c', NOW, sellerId);
      const store = await bench.call('catalog.store.mine', staff);
      expect(store).toMatchObject({ status: 200, body: { sellerId, business: BUSINESS.name } });
      expect(JSON.stringify(store.body)).not.toMatch(/Asha|care@kavya|9800000001/u);
      expect(await contactsOf(staff)).toMatchObject(FORBIDDEN);
      expect(await change(staff, { version: 1, value: CHANGED })).toMatchObject(FORBIDDEN);
      expect(
        await bench.call('catalog.store_state.upload', staff, {
          params: { stateCode: String(ANDHRA) },
          body: { type: 'pdf', bytes: 10 },
        }),
      ).toMatchObject(FORBIDDEN);
      expect(await bench.call('catalog.application.mine', staff)).toMatchObject(FORBIDDEN);
    });
  });

  describe('rule 11: who works for a seller answers none', () => {
    const problems = [{ section: 'brand', reason: 'proofExpired', note: null }];
    const no = {
      ...FORBIDDEN,
      message:
        'You applied to sell on Beautinique, or work for a seller here, so you cannot answer for a seller.',
    };

    it('an application and its appeal, whatever account they ask from', async () => {
      const applicant = ownerOf('a', NOW, 'f'.repeat(24));
      const { id, version } = await bench.sent(applicant);
      const related = leadOf('e', NOW);
      bench.others.storeStaff.add(related.personId);
      const params = { applicationId: id };
      expect((await bench.call('catalog.seller.review', related, { params })).body).toMatchObject({
        stop: 'relatedToSeller',
      });
      const answer = (route: string, actor: Actor, body: unknown) =>
        bench.call(route, actor, { params, body });
      expect(await answer('catalog.seller.approve', related, { version })).toMatchObject(no);
      expect(await answer('catalog.seller.reject', related, { version, problems })).toMatchObject(
        no,
      );
      const executive = staffOf('f', NOW);
      expect(await answer('catalog.seller.reject', executive, { version, problems })).toMatchObject(
        {
          status: 200,
        },
      );
      await bench.call('catalog.appeal.send', applicant, {
        body: { version: version + 1, text: 'The proof is of 2027.' },
      });
      const appealed = { version: version + 2 };
      expect(await answer('catalog.appeal.approve', related, appealed)).toMatchObject(no);
      expect(
        await answer('catalog.appeal.keep', related, { ...appealed, note: 'It ended in May.' }),
      ).toMatchObject(no);
      // They left the store, long enough ago.
      bench.others.storeStaff.clear();
      expect(await answer('catalog.appeal.approve', related, appealed)).toMatchObject({
        status: 200,
      });
    });

    it('the GSTIN of one more state', async () => {
      const { owner } = await bench.store('a', { gst: gstOf(MAHARASHTRA) });
      await bench.certify(owner, ANDHRA);
      await bench.call('catalog.store_state.send', owner, {
        params: { stateCode: String(ANDHRA) },
        body: { version: 1, gstin: gstOf(ANDHRA).registrations[0]?.gstin },
      });
      const related = staffOf('d', NOW);
      bench.others.storeStaff.add(related.personId);
      const { items } = (await bench.call('catalog.store_state.queue', related)).body as {
        items: StoreStateReview[];
      };
      expect(items).toMatchObject([{ stop: 'relatedToSeller' }]);
      const [item] = items;
      const params = { requestId: item?.requestId ?? '' };
      const { version = 0 } = item ?? {};
      expect(
        await bench.call('catalog.store_state.approve', related, { params, body: { version } }),
      ).toMatchObject(no);
      expect(
        await bench.call('catalog.store_state.reject', related, {
          params,
          body: { version, reason: 'numberMismatch', note: null },
        }),
      ).toMatchObject(no);
      expect(
        await bench.call('catalog.store_state.approve', staffOf('f', NOW), {
          params,
          body: { version },
        }),
      ).toMatchObject({ status: 200 });
    });
  });
});
