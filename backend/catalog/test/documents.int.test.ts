import { createFakeClock } from '@beautinique/shared-clock';
import { catalogMediaPurposes, type SellerApplication } from '@beautinique/shared-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  ANDHRA,
  BRAND,
  BUSINESS,
  gstOf,
  KERALA,
  MAHARASHTRA,
  openBench,
  sellerOf,
  type Bench,
} from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

const runs = await integrationRuns('documents.int.test.ts');
const NOW = new Date('2026-12-30T06:00:00.000Z');
const clock = createFakeClock(NOW);
const SELLER = sellerOf('a', NOW);
const OTHER = sellerOf('b', NOW);

describe.skipIf(!runs)('the documents of an application (D-552 rule 8)', () => {
  let bench: Bench;

  beforeAll(async () => {
    bench = await openBench('documents', clock);
  });
  beforeEach(async () => {
    clock.set(NOW);
    for (const name of ['applications', 'seller_documents']) {
      await bench.db.collection(name).deleteMany({});
    }
    bench.others.down.clear();
    bench.files.clear();
    bench.warnings.length = 0;
    bench.others.notice.add(SELLER.accountId).add(OTHER.accountId);
    await bench.call('catalog.application.start', SELLER);
  });
  afterAll(async () => {
    await bench.close();
  });

  const upload = (body: object, actor = SELLER) =>
    bench.call('catalog.document.upload', actor, {
      body: { stateCode: null, type: 'pdf', bytes: 2_000, ...body },
    });
  const signedOf = async (body: object) =>
    ((await upload(body)).body as { documentId: string }).documentId;
  const add = (documentId: string, actor = SELLER) =>
    bench.call('catalog.document.add', actor, { params: { documentId } });
  const put = (documentId: string, state: 'uploaded' | 'ready' | 'rejected') => {
    const file = bench.files.get(documentId);
    if (file !== undefined) file.state = state;
  };
  const stateOf = (documentId: string) => bench.files.get(documentId)?.state;
  const idsOf = async () => (await bench.read(SELLER)).documents.map(({ id }) => id);

  it('goes straight to the storage, and counts once media has checked it', async () => {
    const signed = await upload({ kind: 'pan' });
    expect(signed).toMatchObject({
      status: 201,
      body: { upload: { method: 'PUT' }, expiresAt: '2026-12-30T06:10:00.000Z' },
    });
    const { documentId } = signed.body as { documentId: string };
    expect(bench.files.get(documentId)).toMatchObject({
      purpose: catalogMediaPurposes.pan.name,
      accountId: SELLER.accountId,
    });
    // A photo is encoded again first: it is asked for once more.
    expect((await add(documentId)).body).toMatchObject({
      added: false,
      application: { documents: [] },
    });

    put(documentId, 'ready');
    const before = await bench.read(SELLER);
    const added = (await add(documentId)).body as {
      added: boolean;
      application: SellerApplication;
    };
    expect(added).toMatchObject({
      added: true,
      application: {
        version: before.version + 1,
        documents: [{ id: documentId, kind: 'pan', stateCode: null, type: 'pdf', bytes: 2_000 }],
      },
    });
    expect(bench.files.get(documentId)?.recordId).toBe(added.application.id);
    // The answer was lost: it is there already.
    expect((await add(documentId)).body).toMatchObject({
      added: true,
      application: { version: before.version + 1 },
    });
  });

  it('a section is done with its form and its file', async () => {
    await bench.save(SELLER, 'business', BUSINESS);
    await bench.save(SELLER, 'brand', BRAND);
    await bench.save(SELLER, 'gst', gstOf(MAHARASHTRA, ANDHRA));
    await bench.add(SELLER, 'gstCertificate', MAHARASHTRA);
    expect((await bench.read(SELLER)).sections).toMatchObject({
      business: 'toDo',
      brand: 'toDo',
      gst: 'toDo',
    });
    await bench.add(SELLER, 'pan');
    await bench.add(SELLER, 'brandProof');
    await bench.add(SELLER, 'gstCertificate', ANDHRA);
    expect((await bench.read(SELLER)).sections).toMatchObject({
      business: 'done',
      brand: 'done',
      gst: 'done',
    });
  });

  it('a file that media turned back is refused, and gone', async () => {
    const documentId = await signedOf({ kind: 'pan' });
    put(documentId, 'rejected');
    expect(await add(documentId)).toMatchObject({ status: 422, code: 'CATALOG_DOCUMENT_REFUSED' });
    expect(await add(documentId)).toMatchObject({ status: 404 });
  });

  it('a certificate is of a state with a warehouse, and no other document is of a state', async () => {
    for (const body of [
      { kind: 'gstCertificate' },
      { kind: 'gstCertificate', stateCode: KERALA },
      { kind: 'pan', stateCode: MAHARASHTRA },
    ]) {
      expect(await upload(body)).toMatchObject({
        status: 400,
        details: { issues: [{ path: 'stateCode' }] },
      });
    }
  });

  it('a new PAN card, or certificate of a state, takes the place of the one before it', async () => {
    const [pan, maharashtra, andhra] = [
      await bench.add(SELLER, 'pan'),
      await bench.add(SELLER, 'gstCertificate', MAHARASHTRA),
      await bench.add(SELLER, 'gstCertificate', ANDHRA),
    ];
    const newPan = await bench.add(SELLER, 'pan');
    const newMaharashtra = await bench.add(SELLER, 'gstCertificate', MAHARASHTRA);
    expect(await idsOf()).toEqual(expect.arrayContaining([andhra, newPan, newMaharashtra]));
    expect(await idsOf()).toHaveLength(3);
    expect([stateOf(pan), stateOf(maharashtra), stateOf(andhra)]).toEqual([
      'deleting',
      'deleting',
      'attached',
    ]);
    // Forgotten here too: media deletes the file.
    expect(await bench.db.collection('seller_documents').countDocuments({})).toBe(3);
  });

  it('three proofs of the brand, and the fourth of two at one moment is turned away', async () => {
    await bench.add(SELLER, 'brandProof');
    await bench.add(SELLER, 'brandProof');
    const [one, two] = [
      await signedOf({ kind: 'brandProof' }),
      await signedOf({ kind: 'brandProof' }),
    ];
    put(one, 'ready');
    put(two, 'ready');
    const answers = await Promise.all([add(one), add(two)]);
    expect(answers.map(({ code }) => code).sort()).toEqual(['CATALOG_DOCUMENTS_FULL', undefined]);
    const loser = answers[0].code === undefined ? two : one;
    expect(stateOf(loser)).toBe('deleting');
    expect(await idsOf()).toHaveLength(3);
    expect(await upload({ kind: 'brandProof' })).toMatchObject({
      status: 409,
      code: 'CATALOG_DOCUMENTS_FULL',
    });
  });

  it('the certificate of a state whose GSTIN is taken out goes with it', async () => {
    await bench.save(SELLER, 'gst', gstOf(MAHARASHTRA, ANDHRA));
    await bench.add(SELLER, 'gstCertificate', MAHARASHTRA);
    const andhra = await bench.add(SELLER, 'gstCertificate', ANDHRA);
    await bench.save(SELLER, 'gst', gstOf(MAHARASHTRA));
    expect(await idsOf()).not.toContain(andhra);
    expect(stateOf(andhra)).toBe('deleting');
  });

  it('is taken off once, and opened by a link of media', async () => {
    const documentId = await bench.add(SELLER, 'pan');
    const link = () => bench.call('catalog.document.link', SELLER, { params: { documentId } });
    expect(await link()).toMatchObject({
      status: 200,
      body: { url: `https://storage.example/${documentId}?signed` },
    });
    const remove = () => bench.call('catalog.document.remove', SELLER, { params: { documentId } });
    expect((await remove()).body).toMatchObject({ documents: [] });
    expect(stateOf(documentId)).toBe('deleting');
    expect(await remove()).toMatchObject({ status: 404 });
    expect(await link()).toMatchObject({ status: 404 });
  });

  it('SR-034: another seller neither adds, opens nor removes it', async () => {
    await bench.call('catalog.application.start', OTHER);
    const attached = await bench.add(SELLER, 'pan');
    const signed = await signedOf({ kind: 'brandProof' });
    put(signed, 'ready');
    for (const documentId of [attached, signed]) {
      for (const route of ['add', 'link', 'remove']) {
        expect(
          await bench.call(`catalog.document.${route}`, OTHER, { params: { documentId } }),
        ).toMatchObject({ status: 404, code: 'NOT_FOUND' });
      }
    }
    expect(await idsOf()).toEqual([attached]);
    // One that is not added yet has nothing to open or to take off.
    for (const route of ['link', 'remove']) {
      expect(
        await bench.call(`catalog.document.${route}`, SELLER, { params: { documentId: signed } }),
      ).toMatchObject({ status: 404 });
    }
  });

  it('one that is added just as the application is sent is not a part of it, and goes', async () => {
    await bench.fill(SELLER);
    const late = await signedOf({ kind: 'brandProof' });
    put(late, 'ready');
    bench.others.whileAttaching = async () => {
      const { version } = await bench.read(SELLER);
      await bench.call('catalog.application.send', SELLER, { body: { version } });
    };
    expect(await add(late)).toMatchObject({ status: 409, code: 'CATALOG_APPLICATION_SENT' });
    expect(stateOf(late)).toBe('deleting');
    expect(await idsOf()).not.toContain(late);
  });

  it('media does not answer: the change stands, and the file waits for the daily job', async () => {
    const documentId = await bench.add(SELLER, 'pan');
    bench.others.down.add('setDeleteAt');
    const { status } = await bench.call('catalog.document.remove', SELLER, {
      params: { documentId },
    });
    expect(status).toBe(200);
    expect(await idsOf()).toEqual([]);
    expect(bench.warnings).toEqual([
      'The files that an application dropped are left for the daily job.',
    ]);
    expect(stateOf(documentId)).toBe('attached');

    bench.others.down.clear();
    expect(await bench.service.retention.daily()).toMatchObject({ files: 1 });
    expect(stateOf(documentId)).toBe('deleting');
  });

  it('media does not join it now: nothing is lost, and the same call adds it later', async () => {
    const documentId = await signedOf({ kind: 'pan' });
    put(documentId, 'ready');
    for (const call of ['confirmUpload', 'attach'] as const) {
      bench.others.down.add(call);
      expect(await add(documentId)).toMatchObject({ status: 503 });
      bench.others.down.clear();
    }
    expect((await add(documentId)).body).toMatchObject({ added: true });
  });
});
