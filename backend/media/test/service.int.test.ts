import { createHash, randomUUID } from 'node:crypto';

import {
  createFakeMediaProvider,
  createFakeObjectStorage,
} from '@beautinique/backend-media/testing';
import {
  createMongoClient,
  QUERY_MAX_TIME_MS,
  releasedFingerprint,
  withTransaction,
} from '@beautinique/backend-mongo';
import {
  createOutbox,
  killSwitchesFacadeOf,
  OUTBOX_COLLECTION,
  settingsFacadeOf,
  type OutboxRecord,
} from '@beautinique/backend-events';
import {
  createFacadeClient,
  inProcessTransport,
  type Actor,
} from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { accountErasedEvent } from '@beautinique/shared-contracts';
import { ObjectId, type Document, type MongoClient } from 'mongodb';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import { mediaCollections } from '../src/collections.ts';
import type { DayLimits } from '../src/days.ts';
import { mediaFacade } from '../src/facade.ts';
import { ASSETS, assetsCollection, UPLOAD_DAYS, uploadDaysCollection } from '../src/records.ts';
import { createMediaService, type MediaService } from '../src/service.ts';
import {
  integrationRuns,
  MONGO_PORT,
  MONGO_URI,
  readTimesOf,
  watchedClient,
} from './utils/containers.ts';
import {
  claimVideo,
  files,
  inlineJobs,
  memoryLogger,
  notifyFake,
  phonePhoto,
  productImage,
  PURPOSES,
  sellerDocument,
} from './utils/fixtures.ts';

const runs = await integrationRuns('service.int.test.ts', [MONGO_PORT]);
const MB = 1024 * 1024;
/** 18:00 IST, years ahead: a day's count stays until its test is done (the TTL is real time). */
const DAYS_START = new Date('2036-12-11T12:30:00.000Z');
const call = { actor: undefined, requestId: 'req-media' };
const seller = new ObjectId().toHexString();
const buyer = new ObjectId().toHexString();

describe.skipIf(!runs)(
  'the media service on the real MongoDB (docs/tasks/06-media/TASK.md)',
  () => {
    const dbName = `bq_test_media_${randomUUID().slice(0, 8)}`;
    let admin: MongoClient;

    const open = (
      options: {
        dayLimits?: () => DayLimits;
        start?: Date;
        publicKeptType?: 'webp';
        client?: MongoClient;
        memoryTight?: () => boolean;
      } = {},
    ) => {
      const clock = createFakeClock(options.start ?? new Date('2026-12-10T06:00:00.000Z'));
      const provider = createFakeMediaProvider({ clock, transformations: ['fit-640', 'fit-1600'] });
      const storage = createFakeObjectStorage({ clock, holdRetentionMs: 1000 });
      const logger = memoryLogger();
      const jobs = inlineJobs();
      const client =
        options.client ??
        createMongoClient({
          uri: MONGO_URI,
          appName: 'bq-test-media',
          maxPoolSize: 3,
        });
      const releaseClient = createMongoClient({
        uri: MONGO_URI,
        appName: 'bq-test-media-release',
        maxPoolSize: 1,
      });
      const service: MediaService = createMediaService({
        client,
        releaseClient,
        dbName,
        clock,
        logger,
        provider,
        storage,
        fakes: [],
        jobs,
        alert: () => undefined,
        facades: notifyFake().facades,
        delivery: { subscribers: new Set(['audit']), deliver: () => Promise.resolve('delivered') },
        tickMs: 60_000,
        bootDelayMs: 60_000,
        purposes: PURPOSES,
        transformations: ['fit-640', 'fit-1600'],
        ...(options.dayLimits === undefined ? {} : { dayLimits: options.dayLimits }),
        ...(options.publicKeptType === undefined ? {} : { publicKeptType: options.publicKeptType }),
        ...(options.memoryTight === undefined ? {} : { memoryTight: options.memoryTight }),
      });
      const binding = service.facades[0];
      const media = createFacadeClient(
        mediaFacade,
        inProcessTransport(mediaFacade, binding?.implementation as never),
      );
      return { clock, provider, storage, logger, jobs, service, media };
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

    test('the release made the schema: its collections, validators and indexes', async () => {
      const db = admin.db(dbName);
      expect(await releasedFingerprint(db)).toBe(mediaCollections.fingerprint);
      const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
      expect(names).toEqual(expect.arrayContaining([ASSETS, UPLOAD_DAYS]));
      const listed = (await db.collection(UPLOAD_DAYS).listIndexes().toArray()) as Document[];
      const indexes = listed.map((index) => String(index['name']));
      expect(indexes).toEqual(expect.arrayContaining(['accountId', 'expireAt_ttl']));
    });

    test('§4 rule 5: while memory is tight no upload is checked or joined, and both work after', async () => {
      let tight = true;
      const { storage, service, media } = open({ memoryTight: () => tight });
      const accountId = new ObjectId().toHexString();
      await service.start();
      try {
        const body = files.pdf(400);
        const signed = await media.signUpload(
          { purpose: sellerDocument.name, accountId, type: 'pdf', bytes: body.length },
          call,
        );
        if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
        await storage.put(signed.upload.url, { headers: signed.upload.headers, body });
        const file = { assetId: signed.assetId, purpose: sellerDocument.name };
        const refused = { status: 503, retryAfterSeconds: 30 };
        await expect(media.confirmUpload(file, call)).rejects.toMatchObject(refused);
        // What a file is may still be asked.
        expect((await media.status(file, call)).state).toBe('uploaded');
        tight = false;
        expect((await media.confirmUpload(file, call)).state).toBe('ready');
        const join = { ...file, accountId, recordId: 'application-tight' };
        tight = true;
        await expect(media.attach(join, call)).rejects.toMatchObject(refused);
        tight = false;
        expect((await media.attach(join, call)).state).toBe('attached');
      } finally {
        await service.stop();
      }
    });

    test('§3.1, §3.2: a public image goes to the provider, is checked, joined and shown', async () => {
      const { provider, service, media } = open();
      const signed = await media.signUpload(
        { purpose: productImage.name, accountId: seller, type: 'jpeg', bytes: 64 },
        call,
      );
      expect(signed.upload.method).toBe('POST');
      expect(signed.expiresAt).toBe('2026-12-10T06:10:00.000Z');
      if (signed.upload.method !== 'POST') throw new Error('A public image is a form upload.');
      expect(signed.upload.fields['public_id']).toBe(signed.assetId);
      expect(signed.upload.fields['folder']).toBe('products');

      const ofAsset = { assetId: signed.assetId, purpose: productImage.name };
      // Before the file comes: not ready, and nothing to join or show.
      await expect(media.confirmUpload(ofAsset, call)).rejects.toMatchObject({
        status: 409,
        code: 'MEDIA_NOT_READY',
      });
      expect((await media.status(ofAsset, call)).state).toBe('uploaded');

      await provider.upload(signed.upload.fields, files.jpeg());
      const ready = await media.confirmUpload(ofAsset, call);
      expect(ready).toEqual({
        ...ofAsset,
        state: 'ready',
        type: 'jpeg',
        bytes: 64,
        rejectReason: null,
      });
      // The same confirm again is the same answer.
      expect(await media.confirmUpload(ofAsset, call)).toEqual(ready);

      // AC-MEDIA-3: another account's join, and another purpose's, find nothing.
      await expect(
        media.attach({ ...ofAsset, accountId: buyer, recordId: 'product-1' }, call),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        media.status({ assetId: signed.assetId, purpose: sellerDocument.name }, call),
      ).rejects.toMatchObject({ status: 404 });

      const attached = await media.attach(
        { ...ofAsset, accountId: seller, recordId: 'product-1' },
        call,
      );
      expect(attached.state).toBe('attached');
      expect(
        await media.attach({ ...ofAsset, accountId: seller, recordId: 'product-1' }, call),
      ).toEqual(attached);
      // Joined to one record, a file never joins a second one.
      await expect(
        media.attach({ ...ofAsset, accountId: seller, recordId: 'product-2' }, call),
      ).rejects.toMatchObject({ status: 409, code: 'MEDIA_NOT_READY' });

      const { urls } = await media.publicUrls(
        {
          assetIds: [signed.assetId, signed.assetId],
          purpose: productImage.name,
          transformation: 'fit-640',
        },
        call,
      );
      expect(Object.keys(urls)).toEqual([signed.assetId]);
      expect(urls[signed.assetId]).toBe(provider.deliveryUrl(signed.assetId, 'fit-640'));

      const record = await admin
        .db(dbName)
        .collection(ASSETS)
        .findOne({ _id: signed.assetId as never });
      expect(record).toMatchObject({
        owner: { service: 'catalog', recordId: 'product-1' },
        key: signed.assetId,
        hash: null,
        accountId: seller,
      });
      await service.stop();
    });

    test('docs/ARCHITECTURE.md §10.2 rule 3: each read of a request ends on the server after 2 seconds', async () => {
      const { client, started } = watchedClient('media-query-time');
      const { provider, storage, service, media } = open({ client });
      const accountId = new ObjectId().toHexString();
      const jpeg = files.jpeg();
      const image = await media.signUpload(
        { purpose: productImage.name, accountId, type: 'jpeg', bytes: jpeg.byteLength },
        call,
      );
      if (image.upload.method !== 'POST') throw new Error('A public image is a form upload.');
      await provider.upload(image.upload.fields, jpeg);
      const pdf = files.pdf(120);
      const paper = await media.signUpload(
        { purpose: sellerDocument.name, accountId, type: 'pdf', bytes: pdf.byteLength },
        call,
      );
      if (paper.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
      await storage.put(paper.upload.url, { headers: paper.upload.headers, body: pdf });
      for (const [{ assetId }, { name: purpose }] of [
        [image, productImage],
        [paper, sellerDocument],
      ] as const) {
        const ofAsset = { assetId, purpose };
        await media.confirmUpload(ofAsset, call);
        await media.confirmUpload(ofAsset, call);
        await media.status(ofAsset, call);
        await media.attach({ ...ofAsset, accountId, recordId: 'record-time' }, call);
      }
      await media.publicUrls(
        { assetIds: [image.assetId], purpose: productImage.name, transformation: 'fit-640' },
        call,
      );
      await media.privateUrl(
        { assetId: paper.assetId, purpose: sellerDocument.name, recordId: 'record-time' },
        call,
      );

      const reads = readTimesOf(started);
      expect(reads).toContain(`find ${ASSETS} ${String(QUERY_MAX_TIME_MS)}`);
      expect(reads).toEqual(reads.map((read) => read.replace(/\S+$/, String(QUERY_MAX_TIME_MS))));
      await service.stop();
    });

    test('SR-061: a purpose takes only its own types and sizes, and a purpose of the list', async () => {
      const { service, media } = open();
      await expect(
        media.signUpload(
          { purpose: productImage.name, accountId: seller, type: 'pdf', bytes: 9 },
          call,
        ),
      ).rejects.toMatchObject({ status: 422, code: 'MEDIA_TYPE_NOT_ALLOWED' });
      await expect(
        media.signUpload(
          { purpose: productImage.name, accountId: seller, type: 'png', bytes: 5 * MB + 1 },
          call,
        ),
      ).rejects.toMatchObject({ status: 413, code: 'MEDIA_TOO_LARGE' });
      // The purpose's own limit is below the type's.
      await expect(
        media.signUpload(
          { purpose: claimVideo.name, accountId: buyer, type: 'mp4', bytes: 65 },
          call,
        ),
      ).rejects.toMatchObject({ status: 413, code: 'MEDIA_TOO_LARGE' });
      await expect(
        media.signUpload(
          { purpose: 'catalog.banner', accountId: seller, type: 'png', bytes: 9 },
          call,
        ),
      ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
      await expect(
        media.signUpload(
          { purpose: productImage.name, accountId: seller, type: 'svg' as never, bytes: 9 },
          call,
        ),
      ).rejects.toMatchObject({ name: 'ZodError' });
      expect(
        await admin
          .db(dbName)
          .collection(ASSETS)
          .countDocuments({ type: 'pdf', accountId: seller }),
      ).toBe(0);
      await service.stop();
    });

    test('SR-062: a private PDF goes to the storage, is checked and hashed, and is seen only by its record', async () => {
      const { storage, service, media } = open();
      const pdf = files.pdf(120);
      const signed = await media.signUpload(
        { purpose: sellerDocument.name, accountId: seller, type: 'pdf', bytes: pdf.byteLength },
        call,
      );
      if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
      expect(signed.upload.headers['content-type']).toBe('application/pdf');
      await storage.put(signed.upload.url, { headers: signed.upload.headers, body: pdf });

      const ofAsset = { assetId: signed.assetId, purpose: sellerDocument.name };
      expect((await media.confirmUpload(ofAsset, call)).state).toBe('ready');
      const record = await admin
        .db(dbName)
        .collection(ASSETS)
        .findOne({ _id: signed.assetId as never });
      // Kept as the checked bytes at a key of its own; the upload's key is gone (D-499).
      const uploadKey = `seller-documents/${signed.assetId}`;
      expect(String(record?.['key']).startsWith(`${uploadKey}.`)).toBe(true);
      expect(await storage.head('private', uploadKey)).toBeNull();
      expect(record?.['hash']).toBe(createHash('sha256').update(pdf).digest('hex'));
      // The upload URL still works for minutes: a PUT through it never reaches the kept file.
      const swapped = files.pdf(120);
      swapped[swapped.byteLength - 2] = 0x20;
      await storage.put(signed.upload.url, { headers: signed.upload.headers, body: swapped });

      // Not joined yet: no URL.
      await expect(
        media.privateUrl({ ...ofAsset, recordId: 'seller-1' }, call),
      ).rejects.toMatchObject({ status: 404 });
      await media.attach({ ...ofAsset, accountId: seller, recordId: 'seller-1' }, call);
      // Another record's URL: none.
      await expect(
        media.privateUrl({ ...ofAsset, recordId: 'seller-2' }, call),
      ).rejects.toMatchObject({ status: 404 });

      const { url, expiresAt } = await media.privateUrl({ ...ofAsset, recordId: 'seller-1' }, call);
      expect(expiresAt).toBe('2026-12-10T06:05:00.000Z');
      const fetched = await storage.get(url);
      expect(fetched.body).toEqual(pdf);
      expect(fetched.body).not.toEqual(swapped);
      expect(fetched.headers['content-disposition']).toBe('attachment');
      // A public file has no private URL.
      await expect(
        media.publicUrls(
          { assetIds: [signed.assetId], purpose: sellerDocument.name, transformation: 'fit-640' },
          call,
        ),
      ).resolves.toEqual({ urls: {} });
      await service.stop();
    });

    test('R-007: private files are read one at a time in the process, and one confirmed at once many times is read once', async () => {
      const { storage, service, media, jobs } = open();
      await service.start();
      let held = 0;
      let most = 0;
      const reads: string[] = [];
      // As a real storage: the bytes take a while, and the caller holds them until they are written.
      const counted =
        <A extends unknown[], T>(change: number, work: (...args: A) => Promise<T>) =>
        async (...args: A): Promise<T> => {
          held += change;
          most = Math.max(most, held);
          await new Promise((resolve) => setTimeout(resolve, 10));
          return work(...args);
        };
      const [read, write] = [storage.read.bind(storage), storage.write.bind(storage)];
      vi.spyOn(storage, 'read').mockImplementation((bucket, key) => {
        reads.push(key);
        return counted(1, read)(bucket, key);
      });
      vi.spyOn(storage, 'write').mockImplementation(async (input) => {
        await counted(0, write)(input);
        held -= 1;
      });
      const uploaded = async (type: 'pdf' | 'jpeg', body: Uint8Array) => {
        const signed = await media.signUpload(
          { purpose: sellerDocument.name, accountId: seller, type, bytes: body.byteLength },
          call,
        );
        if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
        await storage.put(signed.upload.url, { headers: signed.upload.headers, body });
        return { assetId: signed.assetId, purpose: sellerDocument.name };
      };
      const confirms = (of: { assetId: string; purpose: string }, times: number) =>
        Promise.all(Array.from({ length: times }, () => media.confirmUpload(of, call)));

      const one = await uploaded('pdf', files.pdf(120));
      const views = await confirms(one, 12);
      expect(new Set(views.map(({ state }) => state))).toEqual(new Set(['ready']));
      expect(reads).toEqual([`seller-documents/${one.assetId}`]);

      // Different files at once, and the encode of an image, which holds its bytes too.
      const more = [
        await uploaded('pdf', files.pdf(130)),
        await uploaded('jpeg', await phonePhoto('jpeg')),
        await uploaded('pdf', files.pdf(140)),
      ];
      await Promise.all(more.map((file) => confirms(file, 3)));
      for (const file of more) expect((await media.status(file, call)).state).toBe('ready');
      expect(jobs.ran.length).toBeGreaterThan(0);
      // One read of each file, and the encode's.
      expect(reads).toHaveLength(1 + more.length + 1);
      expect(held).toBe(0);
      expect(most).toBe(1);
      await service.stop();
    });

    test('SR-062, D-495 rule 2: a private image is encoded again, upright and bare, before it is ready', async () => {
      const { storage, service, media, jobs } = open();
      await service.start();
      const photo = await phonePhoto('jpeg');
      const signed = await media.signUpload(
        { purpose: sellerDocument.name, accountId: seller, type: 'jpeg', bytes: photo.byteLength },
        call,
      );
      if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
      await storage.put(signed.upload.url, { headers: signed.upload.headers, body: photo });

      const ofAsset = { assetId: signed.assetId, purpose: sellerDocument.name };
      // `uploaded` while its encode is queued (here the job ran in the call that queued it).
      expect((await media.confirmUpload(ofAsset, call)).state).toBe('uploaded');
      expect(jobs.ran).toEqual([`media.asset.encode.${signed.assetId}`]);
      const view = await media.status(ofAsset, call);
      expect(view.state).toBe('ready');
      // The encoded copy has a key of its own, and the file as it came is gone (D-499).
      const uploadKey = `seller-documents/${signed.assetId}`;
      const key = String(
        (
          await admin
            .db(dbName)
            .collection(ASSETS)
            .findOne({ _id: signed.assetId as never })
        )?.['key'],
      );
      expect(key.startsWith(`${uploadKey}.`)).toBe(true);
      expect(await storage.head('private', uploadKey)).toBeNull();
      // The job read the checked bytes from a copy of their own, which then went: one file is left,
      // with one suffix (D-499).
      const files = await storage.list({ bucket: 'private', prefix: uploadKey, limit: 10 });
      expect(files.items).toEqual([key]);
      expect(key.slice(uploadKey.length + 1)).not.toContain('.');
      const kept = await storage.read('private', key);
      const meta = await sharp(kept).metadata();
      expect(meta.exif).toBeUndefined();
      expect([meta.width, meta.height]).toEqual([20, 40]);
      expect(Buffer.from(kept).includes('PhoneMaker')).toBe(false);
      expect(view.bytes).toBe(kept.byteLength);
      const record = await admin
        .db(dbName)
        .collection(ASSETS)
        .findOne({ _id: signed.assetId as never });
      expect(record?.['hash']).toBe(createHash('sha256').update(kept).digest('hex'));
      expect(record?.['encodeAt']).toBeUndefined();

      // Confirmed again, or the same job twice: nothing changes (§4 rule 4).
      expect((await media.confirmUpload(ofAsset, call)).state).toBe('ready');
      await service.assets.encode(signed.assetId);
      expect(await storage.read('private', key)).toEqual(kept);
      expect(jobs.ran).toHaveLength(1);
      await service.stop();
    });

    test('D-495 rule 2: an image libvips will not decode is turned back by its encode', async () => {
      const { storage, service, media, logger } = open();
      await service.start();
      // A JPEG's first bytes, then nothing of an image: the type check passes, the decode does not.
      const fake = files.jpeg(256);
      const signed = await media.signUpload(
        { purpose: sellerDocument.name, accountId: seller, type: 'jpeg', bytes: fake.byteLength },
        call,
      );
      if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
      await storage.put(signed.upload.url, { headers: signed.upload.headers, body: fake });
      const ofAsset = { assetId: signed.assetId, purpose: sellerDocument.name };
      await media.confirmUpload(ofAsset, call);
      expect(await media.status(ofAsset, call)).toMatchObject({
        state: 'rejected',
        rejectReason: 'type',
      });
      expect(await storage.head('private', `seller-documents/${signed.assetId}`)).toBeNull();
      expect(logger.lines).toContainEqual({
        level: 'warn',
        fields: { assetId: signed.assetId, purpose: sellerDocument.name, reason: 'type' },
        message: 'An upload was turned back.',
      });
      await service.stop();
    });

    test('R-010: an encode that was not queued is queued again by the next confirm or the ticker', async () => {
      const { storage, service, media, jobs, logger } = open();
      await service.start();
      const queueLost = async () => {
        const photo = await phonePhoto('png');
        const signed = await media.signUpload(
          { purpose: sellerDocument.name, accountId: seller, type: 'png', bytes: photo.byteLength },
          call,
        );
        if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
        await storage.put(signed.upload.url, { headers: signed.upload.headers, body: photo });
        const ofAsset = { assetId: signed.assetId, purpose: sellerDocument.name };
        expect((await media.confirmUpload(ofAsset, call)).state).toBe('uploaded');
        return ofAsset;
      };

      jobs.down = true;
      const first = await queueLost();
      const second = await queueLost();
      expect(
        logger.lines.filter((line) => line.message.startsWith('An encode was not queued')),
      ).toHaveLength(2);
      expect(await service.assets.pendingEncodes(10)).toEqual([first.assetId, second.assetId]);
      jobs.down = false;

      // The client asks again: queued again.
      await media.confirmUpload(first, call);
      expect((await media.status(first, call)).state).toBe('ready');
      // Nobody asks: the ticker puts it back.
      await service.tick();
      expect((await media.status(second, call)).state).toBe('ready');
      expect(await service.assets.pendingEncodes(10)).toEqual([]);
      await service.stop();
    });

    test('R-010: the storage is away during an encode: the job hears a 503, which its queue waits out without a try', async () => {
      const { storage, service, media, jobs } = open();
      await service.start();
      const photo = await phonePhoto('png');
      const signed = await media.signUpload(
        { purpose: sellerDocument.name, accountId: seller, type: 'png', bytes: photo.byteLength },
        call,
      );
      if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
      await storage.put(signed.upload.url, { headers: signed.upload.headers, body: photo });
      const ofAsset = { assetId: signed.assetId, purpose: sellerDocument.name };
      jobs.down = true;
      await media.confirmUpload(ofAsset, call);

      storage.failNext();
      // The inline jobs run the encode in the requeue, so the tick gives back what the job threw.
      await expect(service.tick()).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
      expect((await media.status(ofAsset, call)).state).toBe('uploaded');
      await service.tick();
      expect((await media.status(ofAsset, call)).state).toBe('ready');
      await service.stop();
    });

    test('D-496: a provider that keeps WebP gives a WebP record; a file kept as it came is turned back', async () => {
      const { provider, service, media } = open({ publicKeptType: 'webp' });
      const sign = () =>
        media.signUpload(
          { purpose: productImage.name, accountId: seller, type: 'jpeg', bytes: 64 },
          call,
        );
      const kept = await sign();
      if (kept.upload.method !== 'POST') throw new Error('A public image is a form upload.');
      // Cloudinary turns the JPEG that came into WebP before it keeps it.
      await provider.upload(kept.upload.fields, files.webp());
      expect(
        await media.confirmUpload({ assetId: kept.assetId, purpose: productImage.name }, call),
      ).toMatchObject({ state: 'ready', type: 'webp' });

      const asItCame = await sign();
      if (asItCame.upload.method !== 'POST') throw new Error('A public image is a form upload.');
      await provider.upload(asItCame.upload.fields, files.jpeg());
      expect(
        await media.confirmUpload({ assetId: asItCame.assetId, purpose: productImage.name }, call),
      ).toMatchObject({ state: 'rejected', rejectReason: 'type' });
      await service.stop();
    });

    test('AC-MEDIA-1: HTML sent as a JPEG is rejected and its file removed', async () => {
      const { storage, service, media, logger } = open();
      const html = files.html(64);
      const signed = await media.signUpload(
        { purpose: sellerDocument.name, accountId: seller, type: 'jpeg', bytes: html.byteLength },
        call,
      );
      if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
      await storage.put(signed.upload.url, { headers: signed.upload.headers, body: html });

      const rejected = await media.confirmUpload(
        { assetId: signed.assetId, purpose: sellerDocument.name },
        call,
      );
      expect(rejected).toMatchObject({ state: 'rejected', rejectReason: 'type' });
      expect(await storage.head('private', `seller-documents/${signed.assetId}`)).toBeNull();
      expect(logger.lines).toContainEqual({
        level: 'warn',
        fields: { assetId: signed.assetId, purpose: sellerDocument.name, reason: 'type' },
        message: 'An upload was turned back.',
      });
      await expect(
        media.attach(
          {
            assetId: signed.assetId,
            purpose: sellerDocument.name,
            accountId: seller,
            recordId: 's',
          },
          call,
        ),
      ).rejects.toMatchObject({ status: 409 });
      await service.stop();
    });

    test('SR-061: an upload that never came runs out with its signed time', async () => {
      const { clock, service, media } = open();
      const signed = await media.signUpload(
        { purpose: sellerDocument.name, accountId: seller, type: 'png', bytes: 64 },
        call,
      );
      const ofAsset = { assetId: signed.assetId, purpose: sellerDocument.name };
      clock.advance(10 * 60 * 1000 + 1);
      await expect(media.confirmUpload(ofAsset, call)).rejects.toMatchObject({
        status: 409,
        code: 'MEDIA_UPLOAD_EXPIRED',
      });
      await service.stop();
    });

    test('SR-008, D-495 rule 4: a day is full at its files, then the next IST day is open', async () => {
      const limits: DayLimits = {
        common: { files: 3, bytes: 100 * MB },
        seller_catalog: { files: 300, bytes: 500 * MB },
      };
      // 18:00 IST: six hours to the next IST day. Years ahead, as every test of the day's counts:
      // their records' TTL runs on the database's real clock, so a count of a day already past
      // could be removed between two uploads.
      const { clock, service, media } = open({ dayLimits: () => limits, start: DAYS_START });
      const account = new ObjectId().toHexString();
      const sign = () =>
        media.signUpload(
          { purpose: sellerDocument.name, accountId: account, type: 'png', bytes: 64 },
          call,
        );
      // Five at once: exactly three pass.
      const results = await Promise.allSettled([sign(), sign(), sign(), sign(), sign()]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
      await expect(sign()).rejects.toMatchObject({
        status: 429,
        code: 'MEDIA_DAY_LIMIT',
        retryAfterSeconds: 6 * 60 * 60,
      });
      // The seller's catalog is its own limit.
      await expect(
        media.signUpload(
          { purpose: productImage.name, accountId: account, type: 'png', bytes: 64 },
          call,
        ),
      ).resolves.toMatchObject({ upload: { method: 'POST' } });
      clock.advance(6 * 60 * 60 * 1000);
      await expect(sign()).resolves.toMatchObject({ upload: { method: 'PUT' } });
      await service.stop();
    });

    test('SR-008: a day is full at its bytes too', async () => {
      const limits: DayLimits = {
        common: { files: 30, bytes: 100 },
        seller_catalog: { files: 300, bytes: 500 * MB },
      };
      const { service, media } = open({ dayLimits: () => limits, start: DAYS_START });
      const account = new ObjectId().toHexString();
      const sign = (bytes: number) =>
        media.signUpload(
          { purpose: sellerDocument.name, accountId: account, type: 'png', bytes },
          call,
        );
      await sign(60);
      await expect(sign(41)).rejects.toMatchObject({ status: 429 });
      await sign(40);
      await expect(sign(1)).rejects.toMatchObject({ status: 429 });
      await expect(sign(101)).rejects.toMatchObject({ status: 429 });
      await service.stop();
    });

    test('a provider that is down is a 503, and the record waits for the cleanup', async () => {
      const { provider, storage, service, media } = open();
      const image = await media.signUpload(
        { purpose: productImage.name, accountId: seller, type: 'png', bytes: 64 },
        call,
      );
      provider.failNext();
      await expect(
        media.confirmUpload({ assetId: image.assetId, purpose: productImage.name }, call),
      ).rejects.toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE', retryAfterSeconds: 30 });
      const signed = await media.signUpload(
        { purpose: sellerDocument.name, accountId: seller, type: 'png', bytes: 64 },
        call,
      );
      storage.failNext();
      await expect(
        media.confirmUpload({ assetId: signed.assetId, purpose: sellerDocument.name }, call),
      ).rejects.toMatchObject({ status: 503 });
      // Both still wait, `uploaded`, for the client's next confirm or the cleanup.
      const states = await admin
        .db(dbName)
        .collection(ASSETS)
        .find({ _id: { $in: [image.assetId, signed.assetId] as never[] } })
        .toArray();
      expect(states.map((record) => String(record['state']))).toEqual(['uploaded', 'uploaded']);
      await service.stop();
    });

    test("§10.3 rule 10: an account's delete takes its id off its files and its days", async () => {
      const { service, media } = open();
      const account = new ObjectId();
      await media.signUpload(
        { purpose: sellerDocument.name, accountId: account.toHexString(), type: 'png', bytes: 64 },
        call,
      );
      const session = admin.startSession();
      try {
        for (const collection of [assetsCollection, uploadDaysCollection]) {
          if (!('run' in collection.accountDelete)) throw new Error('Both take the account.');
          await collection.accountDelete.run({ db: admin.db(dbName), session, accountId: account });
        }
      } finally {
        await session.endSession();
      }
      const db = admin.db(dbName);
      expect(await db.collection(ASSETS).countDocuments({ accountId: account.toHexString() })).toBe(
        0,
      );
      expect(
        await db.collection(UPLOAD_DAYS).countDocuments({ accountId: account.toHexString() }),
      ).toBe(0);
      await service.stop();
    });

    test('D-554 rule 12: identity’s news of a closed account does the same, once however often it comes', async () => {
      const { service, media, clock } = open();
      const [gone, stays] = [new ObjectId().toHexString(), new ObjectId().toHexString()];
      for (const accountId of [gone, stays]) {
        await media.signUpload(
          { purpose: sellerDocument.name, accountId, type: 'png', bytes: 64 },
          call,
        );
      }
      const db = admin.db(dbName);
      const outbox = createOutbox({
        service: 'identity',
        subscriptions: { 'identity.account.erased': ['media'] },
        clock,
      });
      const payload = await withTransaction(
        admin,
        async (session) => {
          await outbox.append(db, session, accountErasedEvent, {
            aggregate: { type: 'account', id: gone, version: 0 },
            actor: { type: 'system', id: 'laptop' },
            correlationId: 'req-close',
            causationId: 'req-close',
            data: { accountId: gone, app: 'seller', why: 'asked' },
          });
          const mine = { aggregateKey: `account:${gone}` };
          const event = await db
            .collection<OutboxRecord>(OUTBOX_COLLECTION)
            .findOneAndDelete(mine, { session });
          return event?.payload ?? '';
        },
        { clock },
      );
      const [inbox, ...more] = service.inboxes ?? [];
      expect(more).toEqual([]);
      expect(inbox?.subscriber).toBe('media');
      const request = { subscriber: 'media', payload, attempt: 1, maxAttempts: 5 };
      for (const attempt of [1, 2]) {
        expect(await inbox?.receive({ ...request, attempt })).toBe('delivered');
      }
      const countOf = async (accountId: string) =>
        Promise.all(
          [ASSETS, UPLOAD_DAYS].map((name) => db.collection(name).countDocuments({ accountId })),
        );
      expect(await countOf(gone)).toEqual([0, 0]);
      expect(await countOf(stays)).toEqual([1, 1]);
      await service.stop();
    });

    test('/ready asks its database, its dispatcher and its ticker; its probe gives the outbox and the pool', async () => {
      const { service } = open();
      const checks = () => Promise.all(service.readiness.map((check) => check.check()));
      expect(service.readiness.map((check) => check.name)).toEqual([
        'mongo:media',
        'dispatcher:media',
        'ticker:media',
      ]);
      expect(await checks()).toEqual([true, false, false]);
      await service.start();
      expect(await checks()).toEqual([true, true, true]);
      expect(await service.probe?.()).toEqual({
        outboxAgeSeconds: expect.any(Number) as number,
        deadLetters: 0,
        dbPoolWaitMs: expect.any(Number) as number,
      });
      await service.stop();
    });

    test('SR-009, D-521: the uploads switch stops every new upload, and its change goes to audit', async () => {
      const { service, media, clock } = open({ start: new Date('2026-12-18T04:30:00.000Z') });
      const binding = service.facades.find(
        (bound) => bound.facade === killSwitchesFacadeOf('media'),
      );
      expect(binding).toBeDefined();
      const switches = createFacadeClient(
        killSwitchesFacadeOf('media'),
        inProcessTransport(killSwitchesFacadeOf('media'), binding?.implementation as never),
      );
      const db = admin.db(dbName);
      await db.collection('settings').deleteMany({});
      await db.collection(OUTBOX_COLLECTION).deleteMany({});
      expect(await switches.killSwitchStates({}, call)).toEqual({
        switches: [{ key: 'media.uploads', on: false, changedAt: null, changedBy: null }],
      });
      const asked = {
        purpose: productImage.name,
        accountId: seller,
        type: 'jpeg',
        bytes: 64,
      } as const;
      const owner = {
        accountId: new ObjectId().toHexString(),
        personId: new ObjectId().toHexString(),
        role: 'master',
        app: 'master' as const,
        sessionId: new ObjectId().toHexString(),
      };
      const change = { actor: owner, requestId: 'req-switch', ip: null, browser: null };
      const on = await switches.setKillSwitch({ key: 'media.uploads', on: true, ...change }, call);
      expect(on).toEqual({
        changed: true,
        state: {
          key: 'media.uploads',
          on: true,
          changedAt: '2026-12-18T04:30:00.000Z',
          changedBy: owner.accountId,
        },
      });
      const assetsBefore = await db.collection(ASSETS).countDocuments();
      await expect(media.signUpload(asked, call)).rejects.toMatchObject({
        status: 503,
        code: 'MEDIA_UPLOADS_PAUSED',
        message: 'Uploads are paused right now.',
      });
      // No record and no day's count for an upload that never started.
      expect(await db.collection(ASSETS).countDocuments()).toBe(assetsBefore);
      const [event] = await db.collection(OUTBOX_COLLECTION).find({}).toArray();
      expect(JSON.parse(String(event?.['payload']))).toMatchObject({
        type: 'media.audit.recorded',
        data: {
          action: 'media.killSwitch.changed',
          target: { type: 'killSwitch', id: 'media.uploads' },
          changes: [{ field: 'on', shown: true, before: false, after: true }],
        },
      });
      await expect(
        switches.setKillSwitch({ key: 'media.checkout', on: true, ...change }, call),
      ).rejects.toMatchObject({ status: 404 });
      clock.advance(60_000);
      await switches.setKillSwitch({ key: 'media.uploads', on: false, ...change }, call);
      await expect(media.signUpload(asked, call)).resolves.toMatchObject({
        expiresAt: '2026-12-18T04:41:00.000Z',
      });
      expect(await db.collection(OUTBOX_COLLECTION).countDocuments()).toBe(2);
    });

    test('D-522: Master changes a day limit through its facade, with a fresh code; uploads take it at once, and audit gets it', async () => {
      const { service, media } = open({ start: new Date('2026-12-18T04:30:00.000Z') });
      const binding = service.facades.find((bound) => bound.facade === settingsFacadeOf('media'));
      expect(binding).toBeDefined();
      const settings = createFacadeClient(
        settingsFacadeOf('media'),
        inProcessTransport(settingsFacadeOf('media'), binding?.implementation as never),
      );
      const db = admin.db(dbName);
      await db.collection('settings').deleteMany({});
      await db.collection(OUTBOX_COLLECTION).deleteMany({});
      const master = {
        accountId: new ObjectId().toHexString(),
        personId: new ObjectId().toHexString(),
        app: 'master' as const,
        sessionId: new ObjectId().toHexString(),
        deviceId: new ObjectId().toHexString(),
        authenticator: true,
        stepUpUntil: Date.parse('2026-12-18T05:30:00.000Z'),
        grants: [
          {
            role: 'master',
            permission: 'media.settings.change',
            scope: { type: 'global' as const },
          },
        ],
      };
      const asMaster = { actor: master, requestId: 'req-setting' };
      const { settings: states } = await settings.settingStates({}, asMaster);
      expect(states.map((state) => [state.key, state.value, state.source])).toEqual([
        ['media.dayLimit.common.files', 30, 'default'],
        ['media.dayLimit.common.bytes', 100 * MB, 'default'],
        ['media.dayLimit.sellerCatalog.files', 300, 'default'],
        ['media.dayLimit.sellerCatalog.bytes', 500 * MB, 'default'],
        ['media.match.unknownMax', 50, 'default'],
      ]);
      const asked = {
        key: 'media.dayLimit.common.files',
        value: 1,
        reason: 'One file a day for this test.',
        ip: null,
        browser: null,
      };
      // The call's own actor is checked by media (SR-071): an old code changes nothing.
      const noCode: Actor = { ...master };
      delete noCode.stepUpUntil;
      await expect(
        settings.setSetting(asked, { actor: noCode, requestId: 'req-old-code' }),
      ).rejects.toMatchObject({ status: 403, code: 'STEP_UP_REQUIRED' });
      await expect(settings.setSetting(asked, asMaster)).resolves.toMatchObject({
        value: 1,
        source: 'set',
        changedBy: master.accountId,
      });
      const sign = () =>
        media.signUpload(
          { purpose: sellerDocument.name, accountId: buyer, type: 'png', bytes: 64 },
          call,
        );
      await expect(sign()).resolves.toMatchObject({ upload: { method: 'PUT' } });
      await expect(sign()).rejects.toMatchObject({ status: 429, code: 'MEDIA_DAY_LIMIT' });
      const [event] = await db.collection(OUTBOX_COLLECTION).find({}).toArray();
      expect(JSON.parse(String(event?.['payload']))).toMatchObject({
        type: 'media.audit.recorded',
        data: {
          action: 'media.setting.changed',
          target: { type: 'setting', id: 'media.dayLimit.common.files' },
          reason: 'One file a day for this test.',
        },
      });
      await settings.setSetting({ ...asked, value: null }, asMaster);
      await service.stop();
    });
  },
);
