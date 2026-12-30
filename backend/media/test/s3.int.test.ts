import { randomUUID } from 'node:crypto';

import { MediaError } from '@beautinique/backend-media';
import { createFakeClock, systemClock, type Clock } from '@beautinique/shared-clock';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { localBucketsOf, prepareLocalBuckets } from '../src/local/buckets.ts';
import { createS3Client } from '../src/s3/client.ts';
import { createS3Storage } from '../src/s3/storage.ts';
import { integrationRuns, LOCAL_S3, S3_PORT } from './utils/containers.ts';
import { files } from './utils/fixtures.ts';

// The S3 adapter on the local S3 container (D-495 rules 3 and 6): the signatures as a real S3
// server checks them. Each run writes under its own prefix and removes what it wrote.
const runs = await integrationRuns('s3.int.test.ts', [S3_PORT]);
const buckets = localBucketsOf(LOCAL_S3.bucket);
const prefix = `test-${randomUUID().slice(0, 8)}`;
const clientOf = (clock: Clock = systemClock, secret: string = LOCAL_S3.credentials.secret) =>
  createS3Client({
    endpoint: LOCAL_S3.endpoint,
    region: LOCAL_S3.region,
    credentials: { keyId: LOCAL_S3.credentials.keyId, secret },
    clock,
  });
// A fake clock at the real time, so the server takes its signatures; a test moves it seconds only.
const clock = createFakeClock(new Date());
const client = clientOf(clock);
const storage = createS3Storage({ client, buckets, clock, holdRetentionMs: 1_000 });
const written: { bucket: 'private' | 'hold'; key: string }[] = [];
const keyOf = (name: string, bucket: 'private' | 'hold' = 'private') => {
  const key = `${prefix}/${name}`;
  written.push({ bucket, key });
  return key;
};
const send = (url: string, init: RequestInit) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });

describe.runIf(runs)('the S3 adapter on the local container', () => {
  beforeAll(async () => {
    await prepareLocalBuckets(client, buckets);
  });

  afterAll(async () => {
    clock.advance(5_000);
    for (const { bucket, key } of written) await storage.remove(bucket, key);
  });

  test('the buckets are made once and the browser may upload to the private one', async () => {
    await prepareLocalBuckets(client, buckets);
    for (const bucket of [buckets.private, buckets.hold, buckets.public]) {
      expect((await client.send({ method: 'HEAD', bucket })).status).toBe(200);
    }
    const cors = await client.send({ method: 'GET', bucket: buckets.private, query: { cors: '' } });
    expect(cors.status).toBe(200);
    expect(Buffer.from(cors.body).toString('utf8')).toContain('<AllowedMethod>PUT</AllowedMethod>');
  });

  test('a presigned PUT takes the exact type and size, and nothing else', async () => {
    const body = files.pdf(2_000);
    const key = keyOf('document.pdf');
    const upload = await storage.presignPut({
      bucket: 'private',
      key,
      contentType: 'application/pdf',
      bytes: body.length,
      expiresInSeconds: 600,
    });
    expect(upload.headers).toEqual({ 'content-type': 'application/pdf', 'content-length': '2000' });
    const bigger = files.pdf(2_001);
    const refused = await send(upload.url, {
      method: 'PUT',
      headers: { 'content-type': 'application/pdf' },
      body: bigger,
    });
    expect(refused.status).toBe(403);
    const otherType = await send(upload.url, {
      method: 'PUT',
      headers: { 'content-type': 'image/png' },
      body,
    });
    expect(otherType.status).toBe(403);
    expect(await storage.head('private', key)).toBeNull();

    const sent = await send(upload.url, { method: 'PUT', headers: upload.headers, body });
    expect(sent.status).toBe(200);
    const stored = await storage.head('private', key);
    expect(stored).toMatchObject({
      bucket: 'private',
      key,
      bytes: 2_000,
      contentType: 'application/pdf',
      retainUntil: null,
    });
    expect(Buffer.from(await storage.read('private', key)).equals(Buffer.from(body))).toBe(true);
  });

  test('a presigned GET is short and says whether the browser saves the file', async () => {
    const body = files.png(300);
    const key = keyOf('photo.png');
    await storage.write({ bucket: 'private', key, body, contentType: 'image/png' });
    for (const disposition of ['attachment', 'inline'] as const) {
      const url = await storage.presignGet({
        bucket: 'private',
        key,
        expiresInSeconds: 300,
        disposition,
      });
      const opened = await send(url, { method: 'GET' });
      expect(opened.status).toBe(200);
      expect(opened.headers.get('content-disposition')).toBe(disposition);
      expect(opened.headers.get('content-type')).toBe('image/png');
      expect(Buffer.from(await opened.arrayBuffer()).equals(Buffer.from(body))).toBe(true);
    }
    // Signed a minute ago for one second: past its time.
    const past = createS3Storage({
      client: clientOf(createFakeClock(new Date(Date.now() - 60_000))),
      buckets,
      clock,
      holdRetentionMs: 1_000,
    });
    const expired = await past.presignGet({
      bucket: 'private',
      key,
      expiresInSeconds: 1,
      disposition: 'inline',
    });
    // Refused: Garage answers 400 (its date is too old), S3 and B2 403 (the request has expired).
    expect([400, 403]).toContain((await send(expired, { method: 'GET' })).status);
    const changed = (
      await storage.presignGet({
        bucket: 'private',
        key,
        expiresInSeconds: 300,
        disposition: 'inline',
      })
    ).replace('response-content-disposition=inline', 'response-content-disposition=attachment');
    expect((await send(changed, { method: 'GET' })).status).toBe(403);
  });

  test('a file that is not there: no head, and a read is not found', async () => {
    expect(await storage.head('private', `${prefix}/missing`)).toBeNull();
    await expect(storage.read('private', `${prefix}/missing`)).rejects.toMatchObject({
      kind: 'not_found',
    });
    await storage.remove('private', `${prefix}/missing`);
  });

  test('the hold bucket keeps a file until its retention ends', async () => {
    const key = keyOf('held.pdf', 'hold');
    await storage.write({
      bucket: 'hold',
      key,
      body: files.pdf(100),
      contentType: 'application/pdf',
    });
    const held = await storage.head('hold', key);
    expect(held?.retainUntil?.getTime()).toBe(clock.now().getTime() + 1_000);
    await expect(
      storage.write({ bucket: 'hold', key, body: files.pdf(50), contentType: 'application/pdf' }),
    ).rejects.toMatchObject({ kind: 'retention' });
    await expect(storage.remove('hold', key)).rejects.toMatchObject({ kind: 'retention' });
    clock.advance(1_001);
    await storage.remove('hold', key);
    expect(await storage.head('hold', key)).toBeNull();
  });

  test('§3.4 rule 4: a listing by prefix gives the keys, one call a page and none a file', async () => {
    const keys = ['b.pdf', 'a.pdf', 'c.pdf'].map((name) => keyOf(`list/${name}`));
    for (const key of keys) {
      await storage.write({
        bucket: 'private',
        key,
        body: files.pdf(10),
        contentType: 'application/pdf',
      });
    }
    const sent: string[] = [];
    const counted = createS3Storage({
      client: {
        ...client,
        send: (request) => {
          sent.push(request.method);
          return client.send(request);
        },
      },
      buckets,
      clock,
      holdRetentionMs: 1_000,
    });
    const first = await counted.list({ bucket: 'private', prefix: `${prefix}/list/`, limit: 2 });
    expect(first).toEqual({
      items: [`${prefix}/list/a.pdf`, `${prefix}/list/b.pdf`],
      next: `${prefix}/list/b.pdf`,
    });
    const second = await counted.list({
      bucket: 'private',
      prefix: `${prefix}/list/`,
      limit: 2,
      cursor: first.next,
    });
    expect(second).toEqual({ items: [`${prefix}/list/c.pdf`], next: null });
    expect(sent).toEqual(['GET', 'GET']);
  });

  test('a wrong key is an error; a server that does not answer is unavailable', async () => {
    const wrong = createS3Storage({
      client: clientOf(clock, '1'.repeat(64)),
      buckets,
      clock,
      holdRetentionMs: 1_000,
    });
    await expect(wrong.head('private', `${prefix}/any`)).rejects.toThrow(/S3 HEAD answered 403/);
    const down = createS3Storage({
      client: createS3Client({
        endpoint: 'http://127.0.0.1:1',
        region: LOCAL_S3.region,
        credentials: LOCAL_S3.credentials,
        clock,
      }),
      buckets,
      clock,
      holdRetentionMs: 1_000,
    });
    const failure = await down.head('private', `${prefix}/any`).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(MediaError);
    expect(failure).toMatchObject({ kind: 'unavailable' });
  });

  test('the checks of the port before any call', async () => {
    await expect(
      storage.presignPut({
        bucket: 'private',
        key: '../x',
        contentType: 'application/pdf',
        bytes: 1,
        expiresInSeconds: 60,
      }),
    ).rejects.toThrow(RangeError);
    await expect(
      storage.presignPut({
        bucket: 'private',
        key: 'a',
        contentType: 'text/html',
        bytes: 1,
        expiresInSeconds: 60,
      }),
    ).rejects.toThrow(/contentType must be one of/);
    await expect(
      storage.presignGet({
        bucket: 'private',
        key: 'a',
        expiresInSeconds: 301,
        disposition: 'inline',
      }),
    ).rejects.toThrow(/expiresInSeconds/);
  });
});
