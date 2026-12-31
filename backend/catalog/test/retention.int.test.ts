import type { Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { catalogPermissions } from '@beautinique/shared-contracts';
import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { catalogCollections } from '../src/collections.ts';
import {
  BRAND,
  DAY,
  gstOf,
  MAHARASHTRA,
  openBench,
  sellerOf,
  staffOf,
  type Bench,
} from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

const runs = await integrationRuns('retention.int.test.ts');
const NOW = new Date('2026-12-30T06:00:00.000Z');
const clock = createFakeClock(NOW);
const SELLER = sellerOf('a', NOW);
const OTHER = sellerOf('b', NOW);
const STAFF = staffOf('f', NOW);
const NOTHING = { deleted: 0, erased: 0, filesTaken: 0, files: 0 };
const EMPTY = { value: null };

describe.skipIf(!runs)('how long an application stays (D-193, D-552 rule 8)', () => {
  let bench: Bench;

  beforeAll(async () => {
    bench = await openBench('retention', clock);
  });
  beforeEach(async () => {
    clock.set(NOW);
    bench.files.clear();
    for (const name of ['applications', 'seller_documents', 'sellers', 'brands']) {
      await bench.db.collection(name).deleteMany({});
    }
  });
  afterAll(async () => {
    await bench.close();
  });

  const daily = () => bench.service.retention.daily();
  const fileStates = () => [...bench.files.values()].map(({ state }) => state);
  const reject = async () => {
    const { id, version } = await bench.sent(SELLER);
    await bench.call('catalog.seller.reject', STAFF, {
      params: { applicationId: id },
      body: { version, problems: [{ section: 'brand', reason: 'proofExpired', note: null }] },
    });
    return id;
  };

  it('an untouched draft goes with its files after its days, and not a moment before', async () => {
    await bench.fill(SELLER);
    clock.advance(90 * DAY);
    expect(await daily()).toEqual(NOTHING);
    clock.advance(1);
    expect(await daily()).toEqual({ ...NOTHING, deleted: 1, files: 3 });
    expect((await bench.call('catalog.application.mine', SELLER)).body).toMatchObject({
      application: null,
    });
    expect(fileStates()).toEqual(['deleting', 'deleting', 'deleting']);
    expect(await bench.db.collection('seller_documents').countDocuments({})).toBe(0);
    // They may begin again.
    expect(await bench.call('catalog.application.start', SELLER)).toMatchObject({ status: 200 });
  });

  it('a change begins the days again; a sent and an approved one stay', async () => {
    await bench.fill(SELLER);
    clock.advance(80 * DAY);
    await bench.save(SELLER, 'brand', { ...BRAND, name: 'Nila' });
    const sent = await bench.sent(OTHER);
    clock.advance(80 * DAY);
    expect(await daily()).toEqual(NOTHING);

    await bench.call('catalog.seller.approve', STAFF, {
      params: { applicationId: sent.id },
      body: { version: sent.version },
    });
    clock.advance(400 * DAY);
    expect(await daily()).toMatchObject({ deleted: 1, erased: 0 });
    expect(await bench.read(OTHER)).toMatchObject({ status: 'approved' });
  });

  it('a rejected one: first its files, and a file added since keeps its own days', async () => {
    await reject();
    clock.advance(20 * DAY);
    const added = await bench.add(SELLER, 'brandProof');
    clock.advance(10 * DAY + 1);
    const before = await bench.read(SELLER);
    expect(await daily()).toEqual({ ...NOTHING, filesTaken: 1, files: 3 });
    const after = await bench.read(SELLER);
    expect(after).toMatchObject({
      status: 'rejected',
      version: before.version + 1,
      sections: { business: 'toDo', gst: 'toDo', brand: 'done' },
      documents: [{ id: added }],
      business: before.business,
    });
    // Nothing more goes until that one's own days are over.
    expect(await daily()).toEqual(NOTHING);
    clock.advance(20 * DAY);
    expect(await daily()).toEqual({ ...NOTHING, filesTaken: 1, files: 1 });
  });

  it('then what was typed, and the answer stays (D-193 rule 1)', async () => {
    const id = await reject();
    clock.advance(90 * DAY + 1);
    const before = await bench.read(SELLER);
    expect(await daily()).toEqual({ ...NOTHING, erased: 1, files: 3 });
    const after = await bench.read(SELLER);
    expect(after).toMatchObject({
      id,
      status: 'rejected',
      business: { ...EMPTY, version: before.business.version + 1 },
      brand: EMPTY,
      gst: EMPTY,
      contacts: EMPTY,
      documents: [],
      rejection: { problems: [{ reason: 'proofExpired' }] },
      documentsDeletedOn: null,
    });
    expect(await daily()).toEqual(NOTHING);
    // A form that was open all along does not bring it back.
    expect(
      await bench.call('catalog.application.brand', SELLER, {
        body: { version: before.brand.version, value: BRAND },
      }),
    ).toMatchObject({ code: 'CONFLICT' });
    // Whoever comes back fills it in, and its days begin again.
    expect(await bench.save(SELLER, 'brand', BRAND)).toMatchObject({ status: 200 });
    clock.advance(89 * DAY);
    expect(await daily()).toEqual(NOTHING);
    clock.advance(2 * DAY);
    expect(await daily()).toMatchObject({ erased: 1 });
  });

  it('a draft that was answered once keeps that answer', async () => {
    await reject();
    await bench.save(SELLER, 'brand', { ...BRAND, name: 'Nila' });
    const { version } = await bench.read(SELLER);
    await bench.call('catalog.application.send', SELLER, { body: { version } });
    await bench.call('catalog.application.take_back', SELLER);
    clock.advance(91 * DAY);
    expect(await daily()).toMatchObject({ deleted: 0, erased: 1 });
    expect(await bench.read(SELLER)).toMatchObject({ status: 'draft', brand: EMPTY });
    expect(await bench.read(SELLER)).toMatchObject({ deletedOn: null });
  });

  it('an upload that never came is forgotten after two days', async () => {
    bench.others.notice.add(SELLER.accountId);
    await bench.call('catalog.application.start', SELLER);
    await bench.call('catalog.document.upload', SELLER, {
      body: { kind: 'pan', stateCode: null, type: 'pdf', bytes: 10 },
    });
    clock.advance(2 * DAY);
    expect(await daily()).toEqual(NOTHING);
    clock.advance(1);
    expect(await daily()).toEqual({ ...NOTHING, files: 1 });
    expect(await bench.db.collection('seller_documents').countDocuments({})).toBe(0);
  });

  it('Master’s days count, and the job is of the last whole day only', async () => {
    const { settings } = bench.service;
    const owner: Actor = {
      ...STAFF,
      app: 'master',
      grants: [
        {
          role: 'master',
          permission: catalogPermissions.settingsChange.name,
          scope: { type: 'global' },
        },
      ],
    };
    const setDays = (value: number | null) =>
      settings.set('catalog.application.draftDays', value, {
        actor: owner,
        reason: 'For the test of the days.',
        ip: null,
        browser: null,
        requestId: 'req-settings',
      });
    await bench.fill(SELLER);
    expect(await setDays(10)).toMatchObject({ changed: true });
    expect((await bench.read(SELLER)).deletedOn).toBe(
      new Date(NOW.getTime() + 10 * DAY).toISOString(),
    );
    // The 11th of January in India, when the 10th is the last whole day.
    clock.advance(12 * DAY);
    const [job] = bench.service.retention.jobs;
    expect(job?.kind).toBe('catalog.applications.daily');
    const run = (day: string) => job?.run({ ref: day } as never, { db: bench.db } as never);
    await run('2027-01-09');
    expect(await bench.read(SELLER)).toMatchObject({ status: 'draft' });
    await run('2027-01-10');
    expect((await bench.call('catalog.application.mine', SELLER)).body).toMatchObject({
      application: null,
    });
    await setDays(null);
  });

  describe('an account that is deleted', () => {
    const spec = catalogCollections.specs.get('applications');
    const remove = async () => {
      const session = bench.client.startSession();
      try {
        await session.withTransaction(async () => {
          if (spec === undefined || !('run' in spec.accountDelete)) throw new Error('No delete.');
          await spec.accountDelete.run({
            db: bench.db,
            session,
            accountId: new ObjectId(SELLER.accountId),
          });
        });
      } finally {
        await session.endSession();
      }
    };

    it('takes its application, and the next night its files', async () => {
      await bench.fill(SELLER);
      await bench.fill(OTHER, { gst: gstOf(MAHARASHTRA) });
      await remove();
      expect((await bench.call('catalog.application.mine', SELLER)).body).toMatchObject({
        application: null,
      });
      expect(await daily()).toEqual({ ...NOTHING, files: 3 });
      expect((await bench.read(OTHER)).documents).toHaveLength(3);
      await remove();
    });

    it('leaves a seller’s, which closes by its own steps first (D-193 rule 2)', async () => {
      const { id, version } = await bench.sent(SELLER);
      await bench.call('catalog.seller.approve', STAFF, {
        params: { applicationId: id },
        body: { version },
      });
      await remove();
      expect(await bench.read(SELLER)).toMatchObject({ status: 'approved' });
    });
  });
});
