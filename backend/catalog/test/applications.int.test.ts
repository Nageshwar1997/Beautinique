import { createFakeClock } from '@beautinique/shared-clock';
import type { SellerApplication, SellerGst } from '@beautinique/shared-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  AGREEMENT,
  ANDHRA,
  BRAND,
  BUSINESS,
  CONTACTS,
  DAY,
  gstOf,
  KERALA,
  MAHARASHTRA,
  openBench,
  sellerOf,
  staffOf,
  type Bench,
} from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

const runs = await integrationRuns('applications.int.test.ts');
const NOW = new Date('2026-12-30T06:00:00.000Z');
const clock = createFakeClock(NOW);
const SELLER = sellerOf('a', NOW);
const OTHER = sellerOf('b', NOW);

describe.skipIf(!runs)('a seller’s own application (D-552 rules 2 to 4, 6 to 10)', () => {
  let bench: Bench;

  beforeAll(async () => {
    bench = await openBench('applications', clock);
  });
  beforeEach(async () => {
    clock.set(NOW);
    for (const name of ['applications', 'seller_documents', 'sellers', 'brands', 'outbox']) {
      await bench.db.collection(name).deleteMany({});
    }
    const { others } = bench;
    others.notice.clear();
    others.agreed.clear();
    others.down.clear();
    others.current = AGREEMENT;
    for (const state of others.states) state.warehouse = state.code !== KERALA;
  });
  afterAll(async () => {
    await bench.close();
  });

  const start = async (actor = SELLER) => {
    bench.others.notice.add(actor.accountId);
    return (await bench.call('catalog.application.start', actor)).body as SellerApplication;
  };
  const issuesOf = (answer: { details: unknown }) =>
    (answer.details as { issues: { path: string; message: string }[] }).issues.map(
      ({ path, message }) => [path, message],
    );

  describe('its start', () => {
    it('waits for the notice, and then happens once', async () => {
      expect(await bench.call('catalog.application.mine', SELLER)).toMatchObject({
        body: { notice: { version: 'v1.0.1', agreed: false }, application: null },
      });
      expect(await bench.call('catalog.application.start', SELLER)).toMatchObject({
        status: 409,
        code: 'CATALOG_NOTICE_REQUIRED',
      });

      const [one, two] = await Promise.all([start(), start()]);
      expect(one.id).toBe(two.id);
      expect(one).toMatchObject({
        status: 'draft',
        version: 0,
        sections: {
          business: 'toDo',
          brand: 'toDo',
          gst: 'toDo',
          contacts: 'toDo',
          agreement: 'toDo',
        },
        business: { version: 0, value: null },
        documents: [],
        agreement: { current: AGREEMENT, agreed: null },
        sentAt: null,
        rejection: null,
        deletedOn: new Date(NOW.getTime() + 90 * DAY).toISOString(),
        documentsDeletedOn: null,
      });
      expect(await bench.call('catalog.application.mine', SELLER)).toMatchObject({
        body: { notice: { agreed: true }, application: { id: one.id } },
      });
    });

    it('SR-034: nobody has another’s, and before the start there is none to change', async () => {
      await start();
      expect((await bench.call('catalog.application.mine', OTHER)).body).toMatchObject({
        application: null,
      });
      const body = { version: 0, value: CONTACTS };
      const refused = { status: 404, code: 'NOT_FOUND' };
      expect(await bench.call('catalog.application.contacts', OTHER, { body })).toMatchObject(
        refused,
      );
      expect(
        await bench.call('catalog.application.send', OTHER, { body: { version: 0 } }),
      ).toMatchObject(refused);
      expect(await bench.call('catalog.application.take_back', OTHER)).toMatchObject(refused);
    });

    it('a staff account has no application, and a seller answers none', async () => {
      const staff = staffOf('f', NOW);
      const { id } = await start();
      expect(await bench.call('catalog.application.mine', staff)).toMatchObject({ status: 403 });
      expect(
        await bench.call('catalog.seller.approve', SELLER, {
          params: { applicationId: id },
          body: { version: 0 },
        }),
      ).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    });
  });

  it('what the forms choose from: each state, its number in a GSTIN and whether it has a warehouse', async () => {
    expect((await bench.call('catalog.application.options', SELLER)).body).toEqual({
      states: [
        { code: 27, name: 'Maharashtra', gstCode: '27', warehouse: true },
        { code: 28, name: 'Andhra Pradesh', gstCode: '37', warehouse: true },
        { code: 32, name: 'Kerala', gstCode: '32', warehouse: false },
      ],
      gstinCheck: 'dummy',
    });
  });

  describe('a save of a section', () => {
    beforeEach(async () => {
      await start();
    });

    it('counts, and the untouched days begin again', async () => {
      clock.advance(10 * DAY);
      const { body } = await bench.save(SELLER, 'contacts', CONTACTS);
      expect(body).toMatchObject({
        version: 1,
        contacts: { version: 1, value: CONTACTS },
        sections: { contacts: 'done', business: 'toDo' },
        deletedOn: new Date(NOW.getTime() + 100 * DAY).toISOString(),
      });
    });

    it('the same save again changes nothing; one of an older form is turned away', async () => {
      const body = { version: 0, value: CONTACTS };
      await bench.call('catalog.application.contacts', SELLER, { body });
      expect(
        (await bench.call('catalog.application.contacts', SELLER, { body })).body,
      ).toMatchObject({ version: 1, contacts: { version: 1 } });
      const changed = {
        ...CONTACTS,
        customerCare: { ...CONTACTS.customerCare, phone: '18002000000' },
      };
      expect(
        await bench.call('catalog.application.contacts', SELLER, {
          body: { version: 0, value: changed },
        }),
      ).toMatchObject({ status: 409, code: 'CONFLICT' });
      expect((await bench.read(SELLER)).contacts.value).toEqual(CONTACTS);
      // Another section's form is not older for it.
      expect(await bench.save(SELLER, 'brand', BRAND)).toMatchObject({ status: 200 });
    });

    it('two saves of two sections at one moment both stay', async () => {
      const [one, two] = await Promise.all([
        bench.save(SELLER, 'brand', BRAND),
        bench.save(SELLER, 'contacts', CONTACTS),
      ]);
      expect([one.status, two.status]).toEqual([200, 200]);
      expect(await bench.read(SELLER)).toMatchObject({
        version: 2,
        brand: { version: 1, value: BRAND },
        contacts: { version: 1, value: CONTACTS },
      });
    });

    it.each([
      ['a state that is none', { stateCode: 99 }, 'value.stateCode'],
      [
        'a share of one that is no related party',
        { platformEquityPercent: 5 },
        'value.platformEquityPercent',
      ],
      ['a real MSME number', { msmeNumber: 'UDYAM-MH-26-0000001' }, 'value.msmeNumber'],
      [
        'a real EPR number',
        { epr: { kind: 'registered', number: 'EPR-2026-0001' } },
        'value.epr.number',
      ],
    ])('the business: %s is refused at its field', async (_what, change, path) => {
      const answer = await bench.save(SELLER, 'business', { ...BUSINESS, ...change });
      expect(answer).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
      expect(issuesOf(answer).map(([at]) => at)).toEqual([path]);
    });

    it('the business: a related party with its share, and dummy numbers, are taken', async () => {
      const value = {
        ...BUSINESS,
        relatedParty: true,
        platformEquityPercent: 26,
        msmeNumber: null,
        epr: { kind: 'registered', number: 'DUMMY-EPR-01' },
      };
      expect(await bench.save(SELLER, 'business', value)).toMatchObject({ status: 200 });
    });

    it('GST: each GSTIN is a dummy one of its state, which has a warehouse', async () => {
      const [mine] = gstOf(MAHARASHTRA).registrations;
      const [andhra] = gstOf(ANDHRA).registrations;
      const gstin = mine?.gstin ?? '';
      const registrations: SellerGst['registrations'] = [
        { stateCode: KERALA, gstin },
        { stateCode: ANDHRA, gstin },
        { stateCode: MAHARASHTRA, gstin: '27AAPFU0939F1ZV' },
      ];
      const answer = await bench.save(SELLER, 'gst', { registrations });
      expect(answer).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
      expect(issuesOf(answer)).toEqual([
        ['value.registrations.0.stateCode', 'Beautinique has no open warehouse in this state.'],
        ['value.registrations.1.gstin', 'A GSTIN of this state starts with 37.'],
        ['value.registrations.2.gstin', 'This looks like a real GSTIN. Use a dummy one.'],
      ]);
      expect(andhra?.gstin.startsWith('37')).toBe(true);
      expect(await bench.save(SELLER, 'gst', gstOf(MAHARASHTRA, ANDHRA))).toMatchObject({
        status: 200,
      });
    });
  });

  describe('its send', () => {
    const send = (version: number, actor = SELLER) =>
      bench.call('catalog.application.send', actor, { body: { version } });

    it('says what is still to do, in the order of the checklist', async () => {
      const { version } = await start();
      expect(await send(version)).toMatchObject({
        status: 409,
        code: 'CATALOG_APPLICATION_INCOMPLETE',
        details: { sections: ['business', 'brand', 'gst', 'contacts', 'agreement'] },
      });
    });

    it('goes with the version that was read and the agreement of now, and is audited', async () => {
      const filled = await bench.fill(SELLER);
      expect(Object.values(filled.sections)).toEqual(['done', 'done', 'done', 'done', 'done']);
      expect(await send(filled.version - 1)).toMatchObject({ status: 409, code: 'CONFLICT' });

      const { body } = await send(filled.version);
      expect(body).toMatchObject({
        status: 'submitted',
        version: filled.version + 1,
        sentAt: NOW.toISOString(),
        deletedOn: null,
      });
      // The answer was lost, or it was sent in another tab: it is sent once.
      expect((await send(filled.version)).body).toMatchObject({ version: filled.version + 1 });
      expect(await bench.events('catalog.seller.statusChanged')).toEqual([
        {
          applicationId: filled.id,
          accountId: SELLER.accountId,
          status: 'submitted',
          sellerId: null,
          sections: [],
          byAppeal: false,
        },
      ]);
      expect(await bench.audits()).toMatchObject([
        {
          action: 'catalog.application.sent',
          actor: { accountId: SELLER.accountId, role: 'seller' },
          target: { type: 'seller_application', id: filled.id },
          scope: { type: 'self' },
          changes: [
            { field: 'agreementVersion', shown: true, before: null, after: AGREEMENT },
            { field: 'status', shown: true, before: 'draft', after: 'submitted' },
          ],
        },
      ]);
    });

    it('two at one moment send it once', async () => {
      const { version } = await bench.fill(SELLER);
      const answers = await Promise.all([send(version), send(version), send(version)]);
      expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
      expect(await bench.events('catalog.seller.statusChanged')).toHaveLength(1);
    });

    it('waits for the agreement of now, whatever version was agreed to before', async () => {
      const { version } = await bench.fill(SELLER);
      bench.others.current = 'v1.0.1';
      expect((await bench.read(SELLER)).sections.agreement).toBe('toDo');
      expect(await send(version)).toMatchObject({
        code: 'CATALOG_APPLICATION_INCOMPLETE',
        details: { sections: ['agreement'] },
      });
    });

    it('waits for the notice of now, and for a warehouse', async () => {
      const { version } = await bench.fill(SELLER);
      bench.others.notice.clear();
      expect(await send(version)).toMatchObject({ code: 'CATALOG_NOTICE_REQUIRED' });
      bench.others.notice.add(SELLER.accountId);

      const [maharashtra] = bench.others.states;
      if (maharashtra !== undefined) maharashtra.warehouse = false;
      // Another state's is open: the GSTIN of this one is not enough any more.
      expect(await send(version)).toMatchObject({ details: { sections: ['gst'] } });
      for (const state of bench.others.states) state.warehouse = false;
      expect(await send(version)).toMatchObject({ status: 409, code: 'CATALOG_NO_WAREHOUSE' });
    });

    it('stays shut while it is sent, and opens when it is taken back', async () => {
      const { id, version } = await bench.sent(SELLER);
      const shut = { status: 409, code: 'CATALOG_APPLICATION_SENT' };
      expect(await bench.save(SELLER, 'brand', { ...BRAND, name: 'Nila' })).toMatchObject(shut);
      const file = { kind: 'pan', stateCode: null, type: 'pdf', bytes: 10 };
      expect(await bench.call('catalog.document.upload', SELLER, { body: file })).toMatchObject(
        shut,
      );

      const back = await bench.call('catalog.application.take_back', SELLER);
      expect(back.body).toMatchObject({ status: 'draft', version: version + 1, sentAt: null });
      // Again, and on one that was never sent: it is as it is.
      expect((await bench.call('catalog.application.take_back', SELLER)).body).toMatchObject({
        version: version + 1,
      });
      expect(
        (await bench.events('catalog.seller.statusChanged')).map((one) => one['status']),
      ).toEqual(['submitted', 'draft']);
      expect((await bench.audits()).map(({ action, target }) => [action, target.id])).toEqual([
        ['catalog.application.sent', id],
        ['catalog.application.takenBack', id],
      ]);
      expect(await bench.save(SELLER, 'brand', { ...BRAND, name: 'Nila' })).toMatchObject({
        status: 200,
      });
    });
  });
});

describe.skipIf(!runs)('real GSTINs, once a release takes them (D-552 rule 9)', () => {
  it('are asked for in place of the dummy ones, and so are the other numbers', async () => {
    const bench = await openBench('real_gstin', clock, { gstinCheck: 'real' });
    try {
      bench.others.notice.add(SELLER.accountId);
      await bench.call('catalog.application.start', SELLER);
      const of = (gstin: string) => ({ registrations: [{ stateCode: MAHARASHTRA, gstin }] });
      expect(await bench.save(SELLER, 'gst', of('27AAPFU0939F1ZV'))).toMatchObject({ status: 200 });
      expect(await bench.save(SELLER, 'gst', gstOf(MAHARASHTRA))).toMatchObject({ status: 400 });
      expect(
        await bench.save(SELLER, 'business', { ...BUSINESS, msmeNumber: 'UDYAM-MH-26-0000001' }),
      ).toMatchObject({ status: 200 });
      expect((await bench.call('catalog.application.options', SELLER)).body).toMatchObject({
        gstinCheck: 'real',
      });
    } finally {
      await bench.close();
    }
  });
});
