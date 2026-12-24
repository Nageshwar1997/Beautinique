import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { createJobQueues, createQueueConnection } from '@beautinique/backend-events';
import { createMongoClient } from '@beautinique/backend-mongo';
import { createFacadeClient, inProcessTransport } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { ObjectId, type MongoClient } from 'mongodb';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import type { MediaKeys } from '../src/config.ts';
import { mediaFacade } from '../src/facade.ts';
import { localBucketsOf, prepareLocalBuckets } from '../src/local/buckets.ts';
import { createLocalProvider } from '../src/local/provider.ts';
import { openMediaService } from '../src/open.ts';
import { createS3Client } from '../src/s3/client.ts';
import { createS3Storage } from '../src/s3/storage.ts';
import { createMediaService } from '../src/service.ts';
import {
  integrationRuns,
  LOCAL_S3,
  MONGO_PORT,
  MONGO_URI,
  S3_PORT,
  VALKEY_PORT,
  VALKEY_URL,
} from './utils/containers.ts';
import {
  files,
  inlineJobs,
  memoryLogger,
  notifyFake,
  phonePhoto,
  productImage,
  PURPOSES,
  sellerDocument,
} from './utils/fixtures.ts';

// The laptop's adapters on the local S3 container (D-495 rule 3): the `local` provider's signed
// form, and the whole media service on them, as the browser uses it.
const runs = await integrationRuns('local.int.test.ts', [MONGO_PORT, S3_PORT, VALKEY_PORT]);
const call = { actor: undefined, requestId: 'req-media-local' };
const seller = new ObjectId().toHexString();
const buckets = localBucketsOf(LOCAL_S3.bucket);
const run = randomUUID().slice(0, 8);
const dbName = `bq_test_media_local_${run}`;
// A fake clock at the real time, so the server takes its signatures; tests move it seconds only.
const clock = createFakeClock(new Date());
const s3 = createS3Client({
  endpoint: LOCAL_S3.endpoint,
  region: LOCAL_S3.region,
  credentials: LOCAL_S3.credentials,
  clock,
});
const logger = memoryLogger();
const provider = createLocalProvider({
  client: s3,
  bucket: buckets.public,
  clock,
  logger,
  transformations: ['fit-640'],
  port: 0,
});
const storage = createS3Storage({
  client: s3,
  buckets: { private: buckets.private, hold: buckets.hold },
  clock,
  holdRetentionMs: 1_000,
});
const publicIds: string[] = [];
const privateKeys: string[] = [];
const newId = () => {
  const id = randomBytes(16).toString('base64url');
  publicIds.push(id);
  return id;
};
const send = (url: string, init: RequestInit) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
const formOf = (fields: Readonly<Record<string, string>>, file?: Uint8Array) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  if (file !== undefined) form.append('file', new Blob([file]), 'upload');
  return form;
};
const signFor = (publicId: string, folder = 'products', ahead = 600_000) =>
  provider.signUpload({
    publicId,
    folder,
    types: ['jpeg', 'png'],
    expiresAt: new Date(clock.now().getTime() + ahead),
  });

describe.runIf(runs)('the local provider on the local S3 container', () => {
  beforeAll(async () => {
    await prepareLocalBuckets(s3, buckets);
    await provider.listen();
  });

  afterAll(async () => {
    for (const id of publicIds) await provider.remove(id);
    await provider.close();
  });

  test('a signed form keeps the image as it came, and shows it only through a named transformation', async () => {
    const publicId = newId();
    const signed = await signFor(publicId);
    expect(signed.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/upload$/);
    expect(signed.fields).toMatchObject({
      public_id: publicId,
      folder: 'products',
      allowed_formats: 'jpeg,png',
      overwrite: 'false',
    });
    const image = files.png(500);
    const sent = await send(signed.url, { method: 'POST', body: formOf(signed.fields, image) });
    expect(sent.status).toBe(200);
    expect(sent.headers.get('access-control-allow-origin')).toBe('*');
    expect(await sent.json()).toMatchObject({ public_id: publicId, format: 'png', bytes: 500 });
    expect(await provider.getAsset(publicId)).toMatchObject({
      publicId,
      folder: 'products',
      type: 'png',
      bytes: 500,
    });

    const shown = await send(provider.deliveryUrl(publicId, 'fit-640'), { method: 'GET' });
    expect(shown.status).toBe(200);
    expect(shown.headers.get('content-type')).toBe('image/png');
    expect(shown.headers.get('x-content-type-options')).toBe('nosniff');
    expect(Buffer.from(await shown.arrayBuffer()).equals(Buffer.from(image))).toBe(true);
    expect(() => provider.deliveryUrl(publicId, 'fit-1600')).toThrow(RangeError);
    const unnamed = provider.deliveryUrl(publicId, 'fit-640').replace('/fit-640/', '/fit-1600/');
    expect((await send(unnamed, { method: 'GET' })).status).toBe(404);
    expect((await send(provider.deliveryUrl(newId(), 'fit-640'), { method: 'GET' })).status).toBe(
      404,
    );
    expect(provider.verifyNotification({ body: '{}', timestamp: '1', signature: 'x' })).toBe(false);
  });

  test('it turns back a changed field, a wrong type, no file, not a form, a late upload and a huge one', async () => {
    const publicId = newId();
    const signed = await signFor(publicId);
    const post = (body: NonNullable<RequestInit['body']>, headers: Record<string, string> = {}) =>
      send(signed.url, { method: 'POST', body, headers });
    expect((await post(formOf({ ...signed.fields, folder: 'other' }, files.png()))).status).toBe(
      401,
    );
    expect((await post(formOf(signed.fields, files.html()))).status).toBe(400);
    expect((await post(formOf(signed.fields))).status).toBe(400);
    expect(
      (await post(JSON.stringify(signed.fields), { 'content-type': 'application/json' })).status,
    ).toBe(400);
    const huge = await post(formOf(signed.fields, files.png(10 * 1024 * 1024 + 1)));
    expect(huge.status).toBe(413);
    expect(await provider.getAsset(publicId)).toBeNull();

    const late = await signFor(newId(), 'products', 1_000);
    clock.advance(2_000);
    const refused = await send(late.url, {
      method: 'POST',
      body: formOf(late.fields, files.png()),
    });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({
      error: { message: 'The signed upload is past its time.' },
    });
  });

  test('an image is never replaced: a second upload gets the first back', async () => {
    const publicId = newId();
    const first = await signFor(publicId);
    await send(first.url, { method: 'POST', body: formOf(first.fields, files.png(100)) });
    const second = await signFor(publicId);
    const again = await send(second.url, {
      method: 'POST',
      body: formOf(second.fields, files.jpeg(300)),
    });
    expect(await again.json()).toMatchObject({ format: 'png', bytes: 100 });
  });

  test("a folder's images a page at a time, in the order of their ids; a removed one is gone", async () => {
    const folder = `list-${run}`;
    const ids = [newId(), newId(), newId()];
    for (const id of [...ids, newId()]) {
      const signed = await signFor(id, ids.includes(id) ? folder : 'products');
      await send(signed.url, { method: 'POST', body: formOf(signed.fields, files.jpeg()) });
    }
    const sorted = [...ids].sort();
    const first = await provider.list({ folder, limit: 2 });
    expect(first.items.map((item) => item.publicId)).toEqual(sorted.slice(0, 2));
    expect(first.next).toBe(sorted[1]);
    const second = await provider.list({ folder, limit: 2, cursor: first.next });
    expect(second.items.map((item) => item.publicId)).toEqual(sorted.slice(2));
    expect(second.next).toBeNull();

    await provider.remove(sorted[0] ?? '');
    expect(await provider.getAsset(sorted[0] ?? '')).toBeNull();
    await provider.remove(sorted[0] ?? '');
  });

  test('a signed upload needs the listener', async () => {
    const idle = createLocalProvider({
      client: s3,
      bucket: buckets.public,
      clock,
      logger,
      transformations: [],
      port: 0,
    });
    await expect(
      idle.signUpload({
        publicId: newId(),
        folder: 'products',
        types: ['png'],
        expiresAt: new Date(clock.now().getTime() + 60_000),
      }),
    ).rejects.toThrow(/has not started/);
  });
});

describe.runIf(runs)('the media service on the laptop adapters', () => {
  let admin: MongoClient;
  const client = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-media', maxPoolSize: 3 });
  const releaseClient = createMongoClient({
    uri: MONGO_URI,
    appName: 'bq-test-media-release',
    maxPoolSize: 1,
  });
  const service = createMediaService({
    client,
    releaseClient,
    dbName,
    clock,
    logger,
    provider,
    storage,
    fakes: ['media-local'],
    jobs: inlineJobs(),
    alert: () => undefined,
    facades: notifyFake().facades,
    delivery: { subscribers: new Set(['audit']), deliver: () => Promise.resolve('delivered') },
    tickMs: 60_000,
    bootDelayMs: 60_000,
    purposes: PURPOSES,
    transformations: ['fit-640'],
  });
  const media = createFacadeClient(
    mediaFacade,
    inProcessTransport(mediaFacade, service.facades[0]?.implementation as never),
  );

  beforeAll(async () => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-media-admin', maxPoolSize: 2 });
    await prepareLocalBuckets(s3, buckets);
    await provider.listen();
    await service.start();
  });

  afterAll(async () => {
    clock.advance(5_000);
    for (const key of privateKeys) await storage.remove('private', key);
    for (const id of publicIds) await provider.remove(id);
    await provider.close();
    await service.stop();
    await admin.db(dbName).dropDatabase();
    await admin.close();
  });

  test('§3.1: a public image from the browser to its URL', async () => {
    const signed = await media.signUpload(
      { purpose: productImage.name, accountId: seller, type: 'png', bytes: 200 },
      call,
    );
    publicIds.push(signed.assetId);
    if (signed.upload.method !== 'POST') throw new Error('A public image is a form upload.');
    const image = files.png(200);
    const sent = await send(signed.upload.url, {
      method: 'POST',
      body: formOf(signed.upload.fields, image),
    });
    expect(sent.status).toBe(200);
    const ofAsset = { assetId: signed.assetId, purpose: productImage.name };
    expect(await media.confirmUpload(ofAsset, call)).toMatchObject({ state: 'ready', type: 'png' });
    await media.attach({ ...ofAsset, accountId: seller, recordId: 'product-1' }, call);
    const { urls } = await media.publicUrls(
      { assetIds: [signed.assetId], purpose: productImage.name, transformation: 'fit-640' },
      call,
    );
    const shown = await send(urls[signed.assetId] ?? '', { method: 'GET' });
    expect(Buffer.from(await shown.arrayBuffer()).equals(Buffer.from(image))).toBe(true);
    await expect(
      media.publicUrls(
        { assetIds: [signed.assetId], purpose: productImage.name, transformation: 'fit-1600' },
        call,
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  test('§3.2: a private PDF from the browser, hashed, and saved through a short URL', async () => {
    const pdf = files.pdf(3_000);
    const signed = await media.signUpload(
      { purpose: sellerDocument.name, accountId: seller, type: 'pdf', bytes: pdf.length },
      call,
    );
    privateKeys.push(`seller-documents/${signed.assetId}`);
    if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
    const put = await send(signed.upload.url, {
      method: 'PUT',
      headers: signed.upload.headers,
      body: pdf,
    });
    expect(put.status).toBe(200);
    const ofAsset = { assetId: signed.assetId, purpose: sellerDocument.name };
    expect(await media.confirmUpload(ofAsset, call)).toMatchObject({
      state: 'ready',
      bytes: 3_000,
    });
    const record = await admin
      .db(dbName)
      .collection('assets')
      .findOne({ _id: signed.assetId as never });
    expect(String(record?.['hash'])).toBe(createHash('sha256').update(pdf).digest('hex'));
    // Kept at a key of its own, and the upload's key is gone (D-499).
    const keptKey = String(record?.['key']);
    privateKeys.push(keptKey);
    expect(keptKey.startsWith(`seller-documents/${signed.assetId}.`)).toBe(true);
    expect(await storage.head('private', `seller-documents/${signed.assetId}`)).toBeNull();
    await media.attach({ ...ofAsset, accountId: seller, recordId: 'seller-1' }, call);
    const { url } = await media.privateUrl({ ...ofAsset, recordId: 'seller-1' }, call);
    const saved = await send(url, { method: 'GET' });
    expect(saved.headers.get('content-disposition')).toBe('attachment');
    expect(Buffer.from(await saved.arrayBuffer()).equals(Buffer.from(pdf))).toBe(true);
  });

  test('AC-MEDIA-1: HTML sent as a PDF is rejected, and its file removed from the storage', async () => {
    const html = files.html(400);
    const signed = await media.signUpload(
      { purpose: sellerDocument.name, accountId: seller, type: 'pdf', bytes: html.length },
      call,
    );
    if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
    await send(signed.upload.url, { method: 'PUT', headers: signed.upload.headers, body: html });
    const ofAsset = { assetId: signed.assetId, purpose: sellerDocument.name };
    expect(await media.confirmUpload(ofAsset, call)).toMatchObject({
      state: 'rejected',
      rejectReason: 'type',
    });
    expect(await storage.head('private', `seller-documents/${signed.assetId}`)).toBeNull();
  });
});

describe.runIf(runs)('media opened from its config', () => {
  test('it makes its buckets and listener at its start, and names its fake', async () => {
    const config: MediaKeys = {
      MEDIA_MONGO_URI: MONGO_URI,
      MEDIA_RELEASE_MONGO_URI: MONGO_URI,
      MEDIA_MONGO_DB: `${dbName}_open`,
      MEDIA_PROVIDER: 'local',
      MEDIA_STORAGE_ENDPOINT: LOCAL_S3.endpoint,
      MEDIA_STORAGE_REGION: LOCAL_S3.region,
      MEDIA_STORAGE_BUCKET: LOCAL_S3.bucket,
      MEDIA_STORAGE_KEY_ID: LOCAL_S3.credentials.keyId,
      MEDIA_STORAGE_SECRET: LOCAL_S3.credentials.secret,
      MEDIA_CLOUDINARY_CLOUD_NAME: 'local-none',
      MEDIA_CLOUDINARY_API_KEY: 'local-none',
      MEDIA_CLOUDINARY_API_SECRET: 'local-none',
    };
    const service = openMediaService(config, {
      clock,
      logger,
      jobs: inlineJobs(),
      alert: () => undefined,
      facades: notifyFake().facades,
      delivery: { subscribers: new Set(['audit']), deliver: () => Promise.resolve('delivered') },
      localPort: 0,
    });
    expect(service.fakes).toEqual(['media-local']);
    await service.start();
    try {
      for (const check of service.readiness) expect(await check.check()).toBe(true);
      for (const bucket of [buckets.private, buckets.hold, buckets.public]) {
        expect((await s3.send({ method: 'HEAD', bucket })).status).toBe(200);
      }
    } finally {
      await service.stop();
      const admin = createMongoClient({
        uri: MONGO_URI,
        appName: 'bq-test-media-admin',
        maxPoolSize: 1,
      });
      await admin.db(config.MEDIA_MONGO_DB).dropDatabase();
      await admin.close();
    }
  });
});

describe.runIf(runs)('live: Cloudinary and the B2 bucket, from its config', () => {
  test('it names no fake, and makes no bucket and no listener', () => {
    const config: MediaKeys = {
      MEDIA_MONGO_URI: MONGO_URI,
      MEDIA_RELEASE_MONGO_URI: MONGO_URI,
      MEDIA_MONGO_DB: `${dbName}_live`,
      MEDIA_PROVIDER: 'live',
      MEDIA_STORAGE_ENDPOINT: 'https://s3.eu-central-003.backblazeb2.com',
      MEDIA_STORAGE_REGION: 'eu-central-003',
      MEDIA_STORAGE_BUCKET: 'bq-media-test',
      MEDIA_STORAGE_KEY_ID: '0030000000000000000000001',
      MEDIA_STORAGE_SECRET: 'K003AAAAAAAAAAAAAAAAAAAAAAAAAAA',
      MEDIA_CLOUDINARY_CLOUD_NAME: 'bq-test',
      MEDIA_CLOUDINARY_API_KEY: '123456789012345',
      MEDIA_CLOUDINARY_API_SECRET: 'a-secret-of-27-characters-x',
    };
    const service = openMediaService(config, {
      clock,
      logger,
      jobs: inlineJobs(),
      alert: () => undefined,
      facades: notifyFake().facades,
      delivery: { subscribers: new Set(['audit']), deliver: () => Promise.resolve('delivered') },
    });
    expect(service.fakes).toEqual([]);
    expect(service.service).toBe('media');
  });
});

describe.runIf(runs)('a private image on the real heavy queue (Valkey) and in Garage', () => {
  const prefix = `bq-test-media-${run}`;
  const connection = createQueueConnection(VALKEY_URL, prefix);
  const jobs = createJobQueues({ connection, prefix, logger, alert: () => undefined });
  const client = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-media', maxPoolSize: 3 });
  const releaseClient = createMongoClient({
    uri: MONGO_URI,
    appName: 'bq-test-media-release',
    maxPoolSize: 1,
  });
  const queueDb = `${dbName}_queue`;
  const service = createMediaService({
    client,
    releaseClient,
    dbName: queueDb,
    clock,
    logger,
    provider,
    storage,
    fakes: ['media-local'],
    jobs,
    alert: () => undefined,
    facades: notifyFake().facades,
    delivery: { subscribers: new Set(['audit']), deliver: () => Promise.resolve('delivered') },
    tickMs: 60_000,
    bootDelayMs: 60_000,
    purposes: PURPOSES,
    transformations: ['fit-640'],
  });
  const media = createFacadeClient(
    mediaFacade,
    inProcessTransport(mediaFacade, service.facades[0]?.implementation as never),
  );

  beforeAll(async () => {
    await prepareLocalBuckets(s3, buckets);
    await service.start();
    jobs.startWorkers();
  });

  afterAll(async () => {
    await jobs.close();
    await service.stop();
    await connection.quit();
    for (const key of privateKeys) await storage.remove('private', key);
    const admin = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-media-admin',
      maxPoolSize: 1,
    });
    await admin.db(queueDb).dropDatabase();
    await admin.close();
  });

  test('it is encoded by the worker, and kept upright and bare at a key of its own', async () => {
    const photo = await phonePhoto('png');
    const signed = await media.signUpload(
      { purpose: sellerDocument.name, accountId: seller, type: 'png', bytes: photo.byteLength },
      call,
    );
    if (signed.upload.method !== 'PUT') throw new Error('A private file is a PUT.');
    const key = `seller-documents/${signed.assetId}`;
    privateKeys.push(key);
    const put = await send(signed.upload.url, {
      method: 'PUT',
      headers: signed.upload.headers,
      body: photo,
    });
    expect(put.status).toBe(200);
    const ofAsset = { assetId: signed.assetId, purpose: sellerDocument.name };
    expect((await media.confirmUpload(ofAsset, call)).state).toBe('uploaded');

    let state = 'uploaded';
    for (let tries = 0; tries < 100 && state === 'uploaded'; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      state = (await media.status(ofAsset, call)).state;
    }
    expect(state).toBe('ready');
    // The encoded copy has a key of its own, and the upload's key is gone (D-499).
    const admin = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-media-admin',
      maxPoolSize: 1,
    });
    const keptKey = String(
      (
        await admin
          .db(queueDb)
          .collection('assets')
          .findOne({ _id: signed.assetId as never })
      )?.['key'],
    );
    await admin.close();
    privateKeys.push(keptKey);
    expect(keptKey.startsWith(`${key}.`)).toBe(true);
    expect(await storage.head('private', key)).toBeNull();
    const kept = await storage.read('private', keptKey);
    const meta = await sharp(kept).metadata();
    expect(meta.format).toBe('png');
    expect(meta.exif).toBeUndefined();
    expect([meta.width, meta.height]).toEqual([20, 40]);
  });
});
