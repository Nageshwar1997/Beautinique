import { randomUUID } from 'node:crypto';

import { TIMERS_COLLECTION } from '@beautinique/backend-events';
import {
  createFakeMediaProvider,
  createFakeObjectStorage,
} from '@beautinique/backend-media/testing';
import { createMongoClient } from '@beautinique/backend-mongo';
import { createFacadeClient, inProcessTransport } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { ObjectId, type Document, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import { mediaFacade } from '../src/facade.ts';
import {
  ASSETS,
  MATCH_JOB,
  RETENTION_JOB,
  UNKNOWN_FILES,
  type AssetRecord,
  type UnknownFileRecord,
} from '../src/records.ts';
import {
  DELETED_RECORD_DAYS,
  RETENTION_BATCH,
  UNATTACHED_MS,
  weekdayOf,
} from '../src/retention.ts';
import { createMediaService } from '../src/service.ts';
import { integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import {
  files,
  inlineJobs,
  memoryLogger,
  notifyFake,
  productImage,
  PURPOSES,
  sellerDocument,
} from './utils/fixtures.ts';

const runs = await integrationRuns('retention.int.test.ts', [MONGO_PORT]);
const call = { actor: undefined, requestId: 'req-media' };
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
// Thursday, 11:30 IST.
const START = new Date('2026-12-10T06:00:00.000Z');

describe.skipIf(!runs)('media retention on the real MongoDB (TASK 06 §3.4, D-497)', () => {
  const dbName = `bq_test_media_retention_${randomUUID().slice(0, 8)}`;
  let admin: MongoClient;

  const open = (options: { start?: Date; unknownMax?: number } = {}) => {
    const clock = createFakeClock(options.start ?? START);
    const provider = createFakeMediaProvider({ clock, transformations: ['card'] });
    const storage = createFakeObjectStorage({ clock, holdRetentionMs: 1000 });
    const logger = memoryLogger();
    const notify = notifyFake();
    const service = createMediaService({
      client: createMongoClient({ uri: MONGO_URI, appName: 'bq-test-media', maxPoolSize: 3 }),
      releaseClient: createMongoClient({
        uri: MONGO_URI,
        appName: 'bq-test-media-release',
        maxPoolSize: 1,
      }),
      dbName,
      clock,
      logger,
      provider,
      storage,
      fakes: [],
      jobs: inlineJobs(),
      alert: () => undefined,
      facades: notify.facades,
      delivery: { subscribers: new Set(['audit']), deliver: () => Promise.resolve('delivered') },
      tickMs: 60_000,
      bootDelayMs: 60_000,
      purposes: PURPOSES,
      transformations: ['card'],
      ...(options.unknownMax === undefined ? {} : { unknownMax: () => options.unknownMax ?? 0 }),
    });
    const media = createFacadeClient(
      mediaFacade,
      inProcessTransport(mediaFacade, service.facades[0]?.implementation as never),
    );
    const assets = () => admin.db(dbName).collection<AssetRecord>(ASSETS);
    const recordOf = (assetId: string) => assets().findOne({ _id: assetId });

    /** A public image of the seller, checked and `ready`. */
    const readyImage = async (accountId: string) => {
      const signed = await media.signUpload(
        { purpose: productImage.name, accountId, type: 'jpeg', bytes: 64 },
        call,
      );
      if (signed.upload.method !== 'POST') throw new Error('A public image is a form upload.');
      await provider.upload(signed.upload.fields, files.jpeg());
      await media.confirmUpload({ assetId: signed.assetId, purpose: productImage.name }, call);
      return signed.assetId;
    };

    /** A private PDF of the seller, checked and `ready`. */
    const readyPdf = async (accountId: string) => {
      const pdf = files.pdf(120);
      const signed = await media.signUpload(
        { purpose: sellerDocument.name, accountId, type: 'pdf', bytes: pdf.byteLength },
        call,
      );
      if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
      await storage.put(signed.upload.url, { headers: signed.upload.headers, body: pdf });
      await media.confirmUpload({ assetId: signed.assetId, purpose: sellerDocument.name }, call);
      return signed.assetId;
    };

    /** A file joined to an owner's record. */
    const attached = async (kind: 'image' | 'pdf', recordId: string) => {
      const accountId = new ObjectId().toHexString();
      const assetId = kind === 'image' ? await readyImage(accountId) : await readyPdf(accountId);
      const purpose = kind === 'image' ? productImage.name : sellerDocument.name;
      await media.attach({ assetId, purpose, accountId, recordId }, call);
      return assetId;
    };

    return {
      clock,
      provider,
      storage,
      logger,
      notify,
      service,
      media,
      assets,
      recordOf,
      readyImage,
      readyPdf,
      attached,
    };
  };

  beforeAll(async () => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-media-admin', maxPoolSize: 2 });
    const { service } = open();
    await service.start();
    await service.stop();
  });

  afterAll(async () => {
    await admin.db(dbName).dropDatabase();
    await admin.close();
  });

  test('the release made the match marks and the indexes of the daily job', async () => {
    const db = admin.db(dbName);
    const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining([ASSETS, UNKNOWN_FILES]));
    const listed = (await db.collection(ASSETS).listIndexes().toArray()) as Document[];
    expect(listed.map((index) => String(index['name']))).toEqual(
      expect.arrayContaining(['state_updatedAt', 'deleteAt', 'ownerRecordId_purpose']),
    );
  });

  test('D-497 rule 1: a date to come waits for the daily job, which deletes the file then', async () => {
    const { clock, provider, service, media, recordOf, attached } = open();
    const recordId = `seller-${randomUUID()}`;
    const image = await attached('image', recordId);
    const pdf = await attached('pdf', recordId);
    const later = new Date(START.getTime() + 10 * DAY_MS);

    const found = await media.setDeleteAt(
      { purpose: productImage.name, recordId, deleteAt: later.toISOString() },
      call,
    );
    expect(found).toEqual({ files: 1 });
    expect(await recordOf(image)).toMatchObject({ state: 'attached', deleteAt: later });
    // The other purpose's file of the record is not touched.
    expect((await recordOf(pdf))?.deleteAt).toBeUndefined();

    clock.advance(9 * DAY_MS);
    expect((await service.retention.daily()).expired).toBe(0);
    expect((await recordOf(image))?.state).toBe('attached');

    clock.advance(DAY_MS);
    const counts = await service.retention.daily();
    expect(counts).toMatchObject({ expired: 1, deleted: 1, left: 0 });
    const gone = await recordOf(image);
    expect(gone).toMatchObject({ state: 'deleted', hash: null, deletedAt: clock.now() });
    expect(gone?.accountId).toBeUndefined();
    expect(gone?.deleteAt).toBeUndefined();
    expect(await provider.getAsset(gone?.key ?? '')).toBeNull();
    // The owner learns that it went: the record says so.
    expect((await media.status({ assetId: image, purpose: productImage.name }, call)).state).toBe(
      'deleted',
    );
    expect((await recordOf(pdf))?.state).toBe('attached');
    await service.stop();
  });

  test('D-497 rule 1: the last date stands; null keeps the files, and a past date sends them at once', async () => {
    const { clock, storage, service, media, recordOf, attached } = open();
    const recordId = `case-${randomUUID()}`;
    const first = await attached('pdf', recordId);
    const second = await attached('pdf', recordId);
    const of = { purpose: sellerDocument.name, recordId };
    const soon = new Date(START.getTime() + DAY_MS).toISOString();

    expect(await media.setDeleteAt({ ...of, deleteAt: soon }, call)).toEqual({ files: 2 });
    // The case opened again: kept until the owner says.
    expect(await media.setDeleteAt({ ...of, deleteAt: null }, call)).toEqual({ files: 2 });
    clock.advance(2 * DAY_MS);
    expect((await service.retention.daily()).expired).toBe(0);

    // Only the named file, with a date already past: `deleting` at once.
    const past = new Date(clock.now().getTime() - HOUR_MS).toISOString();
    expect(
      await media.setDeleteAt({ ...of, assetIds: [first, first], deleteAt: past }, call),
    ).toEqual({ files: 1 });
    expect((await recordOf(first))?.state).toBe('deleting');
    expect((await recordOf(second))?.state).toBe('attached');
    // A file no longer attached is not found again.
    expect(await media.setDeleteAt({ ...of, assetIds: [first], deleteAt: null }, call)).toEqual({
      files: 0,
    });

    expect((await service.retention.daily()).deleted).toBe(1);
    const key = (await recordOf(first))?.key ?? '';
    expect(await storage.head('private', key)).toBeNull();
    expect((await recordOf(second))?.state).toBe('attached');
    await service.stop();
  });

  test('D-497 rule 1: another record, another purpose or no purpose of the list finds nothing', async () => {
    const { service, media, recordOf, attached } = open();
    const recordId = `seller-${randomUUID()}`;
    const image = await attached('image', recordId);
    const deleteAt = START.toISOString();
    expect(
      await media.setDeleteAt({ purpose: productImage.name, recordId: 'other', deleteAt }, call),
    ).toEqual({ files: 0 });
    expect(
      await media.setDeleteAt({ purpose: sellerDocument.name, recordId, deleteAt }, call),
    ).toEqual({ files: 0 });
    await expect(
      media.setDeleteAt({ purpose: 'catalog.unknown_thing', recordId, deleteAt }, call),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(
      media.setDeleteAt({ purpose: productImage.name, recordId, assetIds: [], deleteAt }, call),
    ).rejects.toMatchObject({ name: 'ZodError' });
    expect((await recordOf(image))?.state).toBe('attached');
    await service.stop();
  });

  test('§3.4 rule 2: uploads never joined go after 24 hours, and a turned back one becomes deleted', async () => {
    const { clock, provider, service, media, recordOf, readyImage } = open();
    const accountId = new ObjectId().toHexString();
    const ready = await readyImage(accountId);
    const never = await media.signUpload(
      { purpose: sellerDocument.name, accountId, type: 'pdf', bytes: 64 },
      call,
    );
    const turnedBack = await media.signUpload(
      { purpose: productImage.name, accountId, type: 'png', bytes: 64 },
      call,
    );
    const readyKey = (await recordOf(ready))?.key ?? '';

    clock.advance(UNATTACHED_MS - HOUR_MS);
    expect(await service.retention.daily()).toMatchObject({ unattached: 0, rejected: 0 });

    // A turned back record, as `confirmUpload` leaves one: its file already removed.
    await admin
      .db(dbName)
      .collection<AssetRecord>(ASSETS)
      .updateOne(
        { _id: turnedBack.assetId },
        {
          $set: {
            state: 'rejected',
            rejectReason: 'type',
            updatedAt: new Date(clock.now().getTime() - UNATTACHED_MS),
          },
        },
      );
    clock.advance(2 * HOUR_MS);
    const counts = await service.retention.daily();
    expect(counts).toMatchObject({ unattached: 2, rejected: 1, deleted: 2 });
    for (const assetId of [ready, never.assetId, turnedBack.assetId]) {
      const record = await recordOf(assetId);
      expect(record).toMatchObject({ state: 'deleted', hash: null });
      expect(record?.accountId).toBeUndefined();
    }
    expect(await provider.getAsset(readyKey)).toBeNull();
    await service.stop();
  });

  test('SR-065: a run logs only its counts, and a storage that is down leaves its files for the next try', async () => {
    const { clock, storage, logger, service, media, recordOf, attached } = open();
    const recordId = `seller-${randomUUID()}`;
    const image = await attached('image', recordId);
    const pdf = await attached('pdf', recordId);
    const deleteAt = START.toISOString();
    await media.setDeleteAt({ purpose: productImage.name, recordId, deleteAt }, call);
    clock.advance(60_000);
    await media.setDeleteAt({ purpose: sellerDocument.name, recordId, deleteAt }, call);
    // The image goes first; the storage is down for the PDF.
    storage.failNext();
    await expect(service.retention.daily()).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
    expect((await recordOf(image))?.state).toBe('deleted');
    expect((await recordOf(pdf))?.state).toBe('deleting');

    clock.advance(HOUR_MS);
    expect((await service.retention.daily()).deleted).toBe(1);
    const ran = logger.lines.filter((line) => line.message === 'The media retention ran.');
    expect(ran.at(-1)?.fields).toEqual({
      expired: 0,
      unattached: 0,
      rejected: 0,
      deleted: 1,
      purged: 0,
      left: 0,
    });
    await service.stop();
  });

  test('D-497 rule 3: the record of a deleted file goes after 30 days', async () => {
    const { clock, service, media, recordOf, attached } = open();
    const recordId = `seller-${randomUUID()}`;
    const pdf = await attached('pdf', recordId);
    await media.setDeleteAt(
      { purpose: sellerDocument.name, recordId, deleteAt: START.toISOString() },
      call,
    );
    await service.retention.daily();
    expect((await recordOf(pdf))?.state).toBe('deleted');

    clock.advance(DELETED_RECORD_DAYS * DAY_MS - HOUR_MS);
    await service.retention.daily();
    expect(await recordOf(pdf)).not.toBeNull();
    clock.advance(2 * HOUR_MS);
    expect((await service.retention.daily()).purged).toBeGreaterThanOrEqual(1);
    expect(await recordOf(pdf)).toBeNull();
    await service.stop();
  });

  test('one run deletes at most a batch of files; the rest wait for the next run', async () => {
    const { service, assets } = open();
    const now = START;
    const records = Array.from({ length: RETENTION_BATCH + 1 }, (): AssetRecord => {
      const assetId = randomUUID().replaceAll('-', '').slice(0, 22);
      return {
        _id: assetId,
        owner: { service: 'catalog', recordId: 'batch' },
        purpose: sellerDocument.name,
        visibility: 'private',
        dayLimit: 'common',
        type: 'pdf',
        bytes: 64,
        key: `seller-documents/${assetId}`,
        hash: null,
        state: 'deleting',
        uploadExpiresAt: now,
        createdAt: new Date(now.getTime() - 3 * DAY_MS),
        updatedAt: new Date(now.getTime() - 3 * DAY_MS),
      };
    });
    await assets().insertMany(records);
    expect(await service.retention.daily()).toMatchObject({ deleted: RETENTION_BATCH, left: 1 });
    expect(await service.retention.daily()).toMatchObject({ deleted: 1, left: 0 });
    await service.stop();
  });

  describe('the weekly match (D-497 rule 2)', () => {
    // A Saturday, and the next one.
    const saturday = '2026-12-12';
    const nextSaturday = '2026-12-19';

    test('an unknown file is marked, and deleted when the next match finds it so again', async () => {
      const { storage, provider, notify, service, assets, readyImage } = open();
      await admin.db(dbName).collection(UNKNOWN_FILES).deleteMany({});
      // A public image whose record went (a restore), and a private file nobody signed.
      const image = await readyImage(new ObjectId().toHexString());
      const key = (await assets().findOne({ _id: image }))?.key ?? '';
      await assets().deleteOne({ _id: image });
      await storage.write({
        bucket: 'private',
        key: 'seller-documents/stray',
        body: files.pdf(),
        contentType: 'application/pdf',
      });

      const first = await service.retention.match(saturday);
      expect(first).toMatchObject({ unknown: 2, marked: 2, removed: 0, tooMany: false });
      expect(await provider.getAsset(key)).not.toBeNull();
      expect(notify.raised).toContainEqual(
        expect.objectContaining({
          kind: 'media.match.unknown',
          service: 'media',
          key: saturday,
          details: { found: 2, removed: 0 },
        }),
      );
      // The same day again marks nothing twice and deletes nothing.
      expect(await service.retention.match(saturday)).toMatchObject({ marked: 0, removed: 0 });

      const second = await service.retention.match(nextSaturday);
      expect(second).toMatchObject({ unknown: 2, marked: 0, removed: 2 });
      expect(await provider.getAsset(key)).toBeNull();
      expect(await storage.head('private', 'seller-documents/stray')).toBeNull();
      expect(await admin.db(dbName).collection(UNKNOWN_FILES).countDocuments()).toBe(0);
      await service.stop();
    });

    test('a mark whose file went or whose record came back is dropped, and a live file is never unknown', async () => {
      const { storage, service, assets, attached, readyPdf } = open();
      await admin.db(dbName).collection(UNKNOWN_FILES).deleteMany({});
      await attached('pdf', `seller-${randomUUID()}`);
      const pdf = await readyPdf(new ObjectId().toHexString());
      const record = await assets().findOne({ _id: pdf });
      await assets().deleteOne({ _id: pdf });
      await storage.write({
        bucket: 'private',
        key: 'seller-documents/gone-soon',
        body: files.pdf(),
        contentType: 'application/pdf',
      });

      expect(await service.retention.match(saturday)).toMatchObject({ unknown: 2, marked: 2 });
      await storage.remove('private', 'seller-documents/gone-soon');
      if (record !== null) await assets().insertOne(record);

      expect(await service.retention.match(nextSaturday)).toMatchObject({
        unknown: 0,
        removed: 0,
      });
      expect(await admin.db(dbName).collection(UNKNOWN_FILES).countDocuments()).toBe(0);
      expect(await storage.head('private', record?.key ?? '')).not.toBeNull();
      await service.stop();
    });

    test('D-499: a file at a kept file’s upload key is unknown, and the kept file is not', async () => {
      const { storage, service, assets, readyPdf } = open();
      await admin.db(dbName).collection(UNKNOWN_FILES).deleteMany({});
      const pdf = await readyPdf(new ObjectId().toHexString());
      const uploadKey = `seller-documents/${pdf}`;
      const kept = (await assets().findOne({ _id: pdf }))?.key ?? '';
      expect(kept.startsWith(`${uploadKey}.`)).toBe(true);
      expect(await storage.head('private', uploadKey)).toBeNull();
      // A late PUT through the upload's URL lands at the upload's key.
      await storage.write({
        bucket: 'private',
        key: uploadKey,
        body: files.pdf(),
        contentType: 'application/pdf',
      });

      expect(await service.retention.match(saturday)).toMatchObject({ unknown: 1, marked: 1 });
      const marks = await admin
        .db(dbName)
        .collection<UnknownFileRecord>(UNKNOWN_FILES)
        .find()
        .toArray();
      expect(marks.map((mark) => mark.key)).toEqual([uploadKey]);
      expect(await service.retention.match(nextSaturday)).toMatchObject({ removed: 1 });
      expect(await storage.head('private', uploadKey)).toBeNull();
      expect(await storage.head('private', kept)).not.toBeNull();
      await admin.db(dbName).collection(UNKNOWN_FILES).deleteMany({});
      await service.stop();
    });

    test('more unknown files than the setting allows: none is deleted or marked, and the owner is told', async () => {
      const { storage, notify, service } = open({ unknownMax: 1 });
      await admin.db(dbName).collection(UNKNOWN_FILES).deleteMany({});
      for (const name of ['one', 'two']) {
        await storage.write({
          bucket: 'private',
          key: `claim-videos/${name}`,
          body: files.mp4(),
          contentType: 'video/mp4',
        });
      }
      const counts = await service.retention.match(saturday);
      expect(counts).toMatchObject({ marked: 0, removed: 0, tooMany: true });
      expect(counts.unknown).toBeGreaterThanOrEqual(2);
      expect(notify.raised).toContainEqual(
        expect.objectContaining({ kind: 'media.match.tooMany', key: saturday }),
      );
      expect(await admin.db(dbName).collection(UNKNOWN_FILES).countDocuments()).toBe(0);
      expect(await service.retention.match(nextSaturday)).toMatchObject({ removed: 0 });
      expect(await storage.head('private', 'claim-videos/one')).not.toBeNull();
      for (const name of ['one', 'two']) await storage.remove('private', `claim-videos/${name}`);
      await service.stop();
    });

    test('notify that does not answer: the match goes on, and the alert is an error line', async () => {
      const { storage, notify, logger, service } = open();
      await admin.db(dbName).collection(UNKNOWN_FILES).deleteMany({});
      await storage.write({
        bucket: 'private',
        key: 'claim-videos/lone',
        body: files.mp4(),
        contentType: 'video/mp4',
      });
      notify.state.down = true;
      expect(await service.retention.match(saturday)).toMatchObject({ marked: 1 });
      expect(logger.lines).toContainEqual(
        expect.objectContaining({
          level: 'error',
          message: 'An alert of media could not be raised.',
        }),
      );
      await admin.db(dbName).collection(UNKNOWN_FILES).deleteMany({});
      await service.stop();
    });

    test('its job tells an alert that notify does not take again, and lists nothing more for it', async () => {
      // Sunday, 05:30 IST: the first jobs are Saturday's.
      const start = new Date('2026-12-13T00:00:00.000Z');
      const found = (count: number) => [
        {
          kind: 'media.match.unknown',
          service: 'media',
          key: saturday,
          details: { found: count, removed: 0 },
        },
      ];
      const db = admin.db(dbName);
      await db.collection(UNKNOWN_FILES).deleteMany({});
      await db.collection(TIMERS_COLLECTION).deleteMany({});
      // The files of the tests before are of no storage here.
      await db.collection(ASSETS).deleteMany({});
      const matching = () =>
        db.collection(TIMERS_COLLECTION).findOne({ kind: MATCH_JOB.kind, ref: saturday });
      const lone = async (storage: ReturnType<typeof open>['storage']) =>
        storage.write({
          bucket: 'private',
          key: 'claim-videos/untold',
          body: files.mp4(),
          contentType: 'video/mp4',
        });

      const first = open({ start });
      await lone(first.storage);
      const lists = vi.spyOn(first.storage, 'list');
      first.notify.state.down = true;
      await first.service.start();
      await first.service.tick();
      expect(await matching()).toMatchObject({ status: 'pending', attempts: 1 });
      const listed = lists.mock.calls.length;
      expect(listed).toBeGreaterThan(0);
      first.clock.advance(60_000);
      await first.service.tick();
      expect(await matching()).toMatchObject({ status: 'pending', attempts: 2 });
      expect(first.notify.raised).toEqual([]);
      await first.service.stop();

      // Another process, which has the marks of the first one's try.
      const next = open({ start: new Date(start.getTime() + HOUR_MS) });
      await lone(next.storage);
      next.notify.state.down = true;
      await next.service.start();
      await next.service.tick();
      next.notify.state.down = false;
      next.clock.advance(HOUR_MS);
      await next.service.tick();
      expect(next.notify.raised).toEqual(found(1));
      expect(await matching()).toMatchObject({ status: 'done' });
      next.clock.advance(HOUR_MS);
      await next.service.tick();
      expect(next.notify.raised).toEqual(found(1));
      await next.service.stop();
      expect(lists).toHaveBeenCalledTimes(listed);
      await db.collection(UNKNOWN_FILES).deleteMany({});
      await db.collection(TIMERS_COLLECTION).deleteMany({});
    });

    test('a file of a live record that the storage lost raises an alert, and its record stays', async () => {
      const { clock, storage, notify, service, assets, attached } = open();
      const pdf = await attached('pdf', `seller-${randomUUID()}`);
      const key = (await assets().findOne({ _id: pdf }))?.key ?? '';
      await storage.remove('private', key);
      clock.advance(HOUR_MS);

      const counts = await service.retention.match(saturday);
      expect(counts.missing).toBeGreaterThanOrEqual(1);
      expect(notify.raised).toContainEqual(
        expect.objectContaining({ kind: 'media.match.missing', key: saturday }),
      );
      expect((await assets().findOne({ _id: pdf }))?.state).toBe('attached');
      await assets().deleteOne({ _id: pdf });
      await service.stop();
    });
  });

  test('the ticker runs the daily job each day and the match only for a Saturday', async () => {
    // Saturday, 05:30 IST: the job of Friday is due.
    const { clock, logger, service } = open({ start: new Date('2026-12-12T00:00:00.000Z') });
    await admin.db(dbName).collection(TIMERS_COLLECTION).deleteMany({});
    await service.start();
    await service.tick();
    const ran = (message: string) => logger.lines.filter((line) => line.message === message);
    expect(ran('The media retention ran.')).toHaveLength(1);
    expect(ran('The media match ran.')).toHaveLength(0);
    const next = await admin
      .db(dbName)
      .collection(TIMERS_COLLECTION)
      .find({ status: 'pending' })
      .toArray();
    expect(next.map((timer) => [String(timer['kind']), String(timer['ref'])]).sort()).toEqual([
      [MATCH_JOB.kind, '2026-12-12'],
      [RETENTION_JOB.kind, '2026-12-12'],
    ]);
    expect(weekdayOf('2026-12-12')).toBe(6);

    // Sunday, 05:30 IST: Saturday's jobs, the match too.
    clock.advance(DAY_MS);
    await service.tick();
    expect(ran('The media retention ran.')).toHaveLength(2);
    expect(ran('The media match ran.')).toHaveLength(1);

    // Wednesday, after three days asleep: the days run in order, and only the last one works.
    clock.advance(3 * DAY_MS);
    await service.tick();
    expect(ran('The media retention ran.')).toHaveLength(3);
    expect(ran('The media match ran.')).toHaveLength(1);
    await service.stop();
  });
});
