import { createFakeClock } from '@beautinique/shared-clock';
import type { SellerApplication } from '@beautinique/shared-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  BRAND,
  CONTACTS,
  DAY,
  leadOf,
  openBench,
  sellerOf,
  staffOf,
  type Bench,
} from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

const runs = await integrationRuns('appeals.int.test.ts');
const NOW = new Date('2026-12-30T06:00:00.000Z');
const clock = createFakeClock(NOW);
const SELLER = sellerOf('a', NOW);
const OTHER = sellerOf('b', NOW);
const STAFF = staffOf('f', NOW);
const LEAD = leadOf('e', NOW);
const WHY = 'The proof is of 2027: it says so on page 3.';
const CLOSED = { status: 409, code: 'CATALOG_APPEAL_CLOSED' };
const NOT_SENT = { status: 409, code: 'CATALOG_APPEAL_NOT_SENT' };
const SENT = { status: 409, code: 'CATALOG_APPEAL_SENT' };

describe.skipIf(!runs)('the appeal of a rejection (D-084, D-553 rule 6)', () => {
  let bench: Bench;

  beforeAll(async () => {
    bench = await openBench('appeals', clock);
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

  const reject = async (actor = STAFF, seller = SELLER): Promise<SellerApplication> => {
    const { id, version } = await bench.read(seller);
    const answer = await bench.call('catalog.seller.reject', actor, {
      params: { applicationId: id },
      body: {
        version,
        problems: [{ section: 'brand', reason: 'proofExpired', note: 'It ended in May.' }],
      },
    });
    expect(answer.code).toBeUndefined();
    return bench.read(seller);
  };
  const rejected = async (): Promise<SellerApplication> => {
    await bench.sent(SELLER);
    return reject();
  };
  const appeal = async (version: number, text = WHY) =>
    bench.call('catalog.appeal.send', SELLER, { body: { version, text } });
  const takeBack = () => bench.call('catalog.appeal.take_back', SELLER);
  const appealed = async (): Promise<SellerApplication> => {
    const { version } = await rejected();
    const answer = await appeal(version);
    expect(answer.code).toBeUndefined();
    return answer.body as SellerApplication;
  };
  const approve = ({ id, version }: SellerApplication, actor = LEAD) =>
    bench.call('catalog.appeal.approve', actor, {
      params: { applicationId: id },
      body: { version },
    });
  const keep = ({ id, version }: SellerApplication, actor = LEAD, note = 'It ended in May 2026.') =>
    bench.call('catalog.appeal.keep', actor, {
      params: { applicationId: id },
      body: { version, note },
    });

  describe('its seller', () => {
    it('sends it with what they say, once, and the application as it was answered', async () => {
      const before = await rejected();
      expect(before.rejection?.appeal).toEqual({
        state: 'open',
        text: null,
        sentAt: null,
        note: null,
      });
      clock.advance(DAY);
      const answer = await appeal(before.version);
      const sentAt = new Date(NOW.getTime() + DAY).toISOString();
      expect(answer.body).toEqual({
        ...before,
        version: before.version + 1,
        // While it waits the files have no day to go on.
        documentsDeletedOn: null,
        rejection: {
          ...before.rejection,
          appeal: { state: 'sent', text: WHY, sentAt, note: null },
        },
      });
      // The answer was lost, or it was sent in another tab: it is sent once.
      expect((await appeal(before.version, 'Another text of it.')).body).toEqual(answer.body);
      const [entry] = (await bench.audits()).slice(-1);
      expect(entry).toMatchObject({
        action: 'catalog.appeal.sent',
        actor: { accountId: SELLER.accountId, role: 'seller' },
        target: { type: 'seller_application', id: before.id },
        changes: [{ field: 'appeal', before: null, after: 'sent' }],
      });
      expect(JSON.stringify(entry)).not.toContain(WHY);
    });

    it('changes nothing while it waits: not the form, its files or the sending', async () => {
      const sent = await appealed();
      const [document] = sent.documents;
      expect(await bench.save(SELLER, 'contacts', CONTACTS)).toMatchObject(SENT);
      expect(
        await bench.call('catalog.application.send', SELLER, { body: { version: sent.version } }),
      ).toMatchObject(SENT);
      expect(
        await bench.call('catalog.document.upload', SELLER, {
          body: { kind: 'pan', stateCode: null, type: 'pdf', bytes: 10 },
        }),
      ).toMatchObject(SENT);
      expect(
        await bench.call('catalog.document.remove', SELLER, {
          params: { documentId: document?.id ?? '' },
        }),
      ).toMatchObject(SENT);
      expect(await bench.read(SELLER)).toEqual(sent);
    });

    it('takes it back: the form opens again, and this answer is not appealed twice', async () => {
      await appealed();
      const { body } = await takeBack();
      expect(body).toMatchObject({
        status: 'rejected',
        rejection: { appeal: { state: 'closed', text: WHY } },
        documentsDeletedOn: new Date(NOW.getTime() + 30 * DAY).toISOString(),
      });
      expect((await takeBack()).body).toEqual(body);
      const { version } = body as SellerApplication;
      expect(await appeal(version)).toMatchObject(CLOSED);
      expect(await approve(body as SellerApplication)).toMatchObject(NOT_SENT);
      expect(await bench.save(SELLER, 'contacts', CONTACTS)).toMatchObject({ status: 200 });
      expect((await bench.audits()).at(-1)).toMatchObject({
        action: 'catalog.appeal.takenBack',
        changes: [{ field: 'appeal', before: 'sent', after: 'takenBack' }],
      });
    });

    it('has none before an answer, after a change, of a version not read, or once approved', async () => {
      const { version } = await bench.sent(SELLER);
      expect(await appeal(version)).toMatchObject(CLOSED);
      expect(await takeBack()).toMatchObject(NOT_SENT);
      const answered = await reject();
      expect(await appeal(answered.version - 1)).toMatchObject({ status: 409, code: 'CONFLICT' });
      // A section put right: the application is not what was answered any more.
      await bench.add(SELLER, 'brandProof');
      const changed = await bench.read(SELLER);
      expect(changed.rejection?.appeal.state).toBe('closed');
      expect(await appeal(changed.version)).toMatchObject(CLOSED);
      const none = sellerOf('c', NOW);
      expect(
        await bench.call('catalog.appeal.send', none, { body: { version: 0, text: WHY } }),
      ).toMatchObject({ status: 404 });
    });

    it('has one of each rejection: sent again and rejected again, it can be appealed again', async () => {
      const kept = await appealed();
      await keep(kept);
      await bench.add(SELLER, 'brandProof');
      const { version } = await bench.read(SELLER);
      const sent = await bench.call('catalog.application.send', SELLER, { body: { version } });
      expect(sent.body).toMatchObject({ status: 'submitted', rejection: null });
      const again = await reject();
      expect(again.rejection?.appeal).toEqual({
        state: 'open',
        text: null,
        sentAt: null,
        note: null,
      });
      expect(await appeal(again.version)).toMatchObject({ status: 200 });
    });
  });

  describe('the Lead', () => {
    it('AC-ADMIN-2: approves it: the seller is made at once, as with an application', async () => {
      const sent = await appealed();
      const answer = await approve(sent);
      expect(answer).toMatchObject({
        status: 200,
        body: { status: 'approved', version: sent.version + 1 },
      });
      expect((await approve(sent)).body).toEqual(answer.body);
      const { sellerId } = answer.body as { sellerId: string };
      expect(await bench.db.collection('sellers').countDocuments({})).toBe(1);
      expect(await bench.read(SELLER)).toMatchObject({ status: 'approved', rejection: null });
      expect((await bench.events('catalog.seller.statusChanged')).at(-1)).toMatchObject({
        status: 'approved',
        sellerId,
        byAppeal: true,
      });
      expect((await bench.audits()).at(-1)).toMatchObject({
        action: 'catalog.appeal.answered',
        actor: { accountId: LEAD.accountId, role: 'sellerOpsLead' },
        changes: [
          { field: 'appeal', before: 'sent', after: 'approved' },
          { field: 'sellerId', before: null, after: sellerId },
          { field: 'status', before: 'rejected', after: 'approved' },
        ],
      });
    });

    it('keeps the answer with a note: the seller reads it, puts it right and sends it again', async () => {
      const sent = await appealed();
      clock.advance(29 * DAY);
      const answer = await keep(sent);
      expect(answer.body).toEqual({
        applicationId: sent.id,
        status: 'rejected',
        version: sent.version + 1,
        sellerId: null,
      });
      expect((await keep(sent)).body).toEqual(answer.body);
      const theirs = await bench.read(SELLER);
      expect(theirs.rejection?.appeal).toMatchObject({
        state: 'kept',
        note: 'It ended in May 2026.',
      });
      expect(JSON.stringify(theirs)).not.toContain(LEAD.accountId);
      // Its days begin again: there is time to put it right.
      expect(theirs.documentsDeletedOn).toBe(new Date(NOW.getTime() + 59 * DAY).toISOString());
      expect(await bench.events('catalog.appeal.kept')).toEqual([
        { applicationId: sent.id, accountId: SELLER.accountId },
      ]);
      expect((await bench.audits()).at(-1)).toMatchObject({
        action: 'catalog.appeal.answered',
        changes: [{ field: 'appeal', before: 'sent', after: 'kept' }],
      });
      expect(await appeal(theirs.version)).toMatchObject(CLOSED);
      expect(await approve(theirs)).toMatchObject(NOT_SENT);
      expect(await bench.save(SELLER, 'contacts', CONTACTS)).toMatchObject({ status: 200 });
    });

    it('SR-038: never of their own rejection, from another account of theirs neither', async () => {
      await bench.sent(SELLER);
      const { version } = await reject(LEAD);
      const sent = (await appeal(version)).body as SellerApplication;
      const no = {
        status: 403,
        message: 'You sent this application back, so someone else answers its appeal.',
      };
      expect(await approve(sent)).toMatchObject(no);
      expect(await keep(sent)).toMatchObject(no);
      expect(await approve(sent, leadOf('d', NOW, LEAD.personId))).toMatchObject(no);
      expect(await approve(sent, leadOf('d', NOW))).toMatchObject({ status: 200 });
    });

    it('is the Lead alone: an Executive has no answer, and who applied to sell has none', async () => {
      const sent = await appealed();
      expect(await approve(sent, STAFF)).toMatchObject({ status: 403, code: 'FORBIDDEN' });
      expect(await keep(sent, STAFF)).toMatchObject({ status: 403, code: 'FORBIDDEN' });
      expect(await approve(sent, leadOf('d', NOW, SELLER.personId))).toMatchObject({ status: 403 });
      await bench.sent(OTHER, { brand: { name: 'Nila', relation: 'owner' } });
      expect(await keep(sent, leadOf('d', NOW, OTHER.personId))).toMatchObject({
        status: 403,
        message:
          'You applied to sell on Beautinique, or work for a seller here, so you cannot answer for a seller.',
      });
      // An application that waits for its first answer has no appeal, and the other way round.
      expect(await approve(await bench.read(OTHER))).toMatchObject(NOT_SENT);
      expect(
        await bench.call('catalog.seller.approve', STAFF, {
          params: { applicationId: sent.id },
          body: { version: sent.version },
        }),
      ).toMatchObject({ code: 'CATALOG_APPLICATION_NOT_SENT' });
    });

    it('approves none whose brand got its seller meanwhile', async () => {
      const sent = await appealed();
      await bench.store('b', { brand: BRAND });
      expect(await approve(sent)).toMatchObject({ status: 409, code: 'CATALOG_BRAND_TAKEN' });
      expect(await bench.read(SELLER)).toMatchObject({
        status: 'rejected',
        rejection: { appeal: { state: 'sent' } },
      });
    });

    it('of an approval and a take-back at one moment, one happens', async () => {
      const sent = await appealed();
      const [answer, back] = await Promise.all([approve(sent), takeBack()]);
      const { status } = await bench.read(SELLER);
      expect([answer.code, back.code]).toEqual(
        status === 'approved'
          ? [undefined, 'CATALOG_APPEAL_NOT_SENT']
          : ['CATALOG_APPEAL_NOT_SENT', undefined],
      );
    });
  });

  it('while it waits nothing of it goes; answered, its days begin then (D-553 rule 6)', async () => {
    const daily = () => bench.service.retention.daily();
    const sent = await appealed();
    clock.advance(200 * DAY);
    expect(await daily()).toEqual({ deleted: 0, erased: 0, filesTaken: 0, files: 0 });
    expect(await bench.read(SELLER)).toEqual(sent);
    await keep(sent);
    clock.advance(30 * DAY);
    expect(await daily()).toMatchObject({ erased: 0, filesTaken: 0 });
    clock.advance(1);
    expect(await daily()).toMatchObject({ erased: 0, filesTaken: 1, files: 3 });
    clock.advance(60 * DAY);
    expect(await daily()).toMatchObject({ erased: 1 });
  });

  it('the files gone, there is no appeal any more', async () => {
    await rejected();
    clock.advance(30 * DAY + 1);
    await bench.service.retention.daily();
    const { rejection, version } = await bench.read(SELLER);
    expect(rejection?.appeal.state).toBe('closed');
    expect(await appeal(version)).toMatchObject(CLOSED);
  });
});
