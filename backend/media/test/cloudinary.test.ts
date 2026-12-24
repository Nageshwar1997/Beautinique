import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { MediaError } from '@beautinique/backend-media';
import { MEDIA_TRANSFORMATIONS } from '@beautinique/shared-contracts';
import { createFakeClock } from '@beautinique/shared-clock';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';

import { createCloudinaryProvider } from '../src/cloudinary/provider.ts';
import { callSignature, deliverySignature } from '../src/cloudinary/sign.ts';
import {
  CLOUDINARY_TRANSFORMATIONS,
  INCOMING_TRANSFORMATION,
} from '../src/cloudinary/transformations.ts';

const KEYS = {
  cloudName: 'bq-test',
  apiKey: '123456789012345',
  apiSecret: 'a-secret-of-27-characters-x',
};

describe('Cloudinary signatures', () => {
  // The examples of Cloudinary's "authentication signatures" and "delivery URL signatures" pages.
  test('signs an Upload API call as the docs example does', () => {
    expect(
      callSignature(
        {
          timestamp: '1315060510',
          public_id: 'sample_image',
          eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
        },
        'abcd',
        'sha1',
      ),
    ).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
    expect(callSignature({ timestamp: '1315060510' }, 'abcd', 'sha1')).toBe(
      'a21ad0f63beb4de2e5575204b79ab90bffb02c10',
    );
  });

  test('signs with SHA-256 over the same text', () => {
    const text = 'public_id=sample_image&timestamp=1315060510abcd';
    expect(
      callSignature({ timestamp: '1315060510', public_id: 'sample_image' }, 'abcd', 'sha256'),
    ).toBe(createHash('sha256').update(text).digest('hex'));
  });

  test('signs a delivery URL as the docs example does', () => {
    expect(
      deliverySignature('c_fill,w_300,h_250/e_grayscale/sample-authenticated.png', 'abcd'),
    ).toBe('iDy_JeBq');
  });

  test('gives each named transformation, and only those, a fitted form', () => {
    expect([...CLOUDINARY_TRANSFORMATIONS.keys()]).toEqual(MEDIA_TRANSFORMATIONS);
    expect(CLOUDINARY_TRANSFORMATIONS.get('fit-320')).toBe('c_limit,h_320,w_320/f_auto,q_auto');
    expect(CLOUDINARY_TRANSFORMATIONS.get('fit-1920')).toBe('c_limit,h_1920,w_1920/f_auto,q_auto');
  });
});

interface Seen {
  method: string;
  url: string;
  authorization: string | undefined;
  body: string;
}

describe('the Cloudinary provider', () => {
  const clock = createFakeClock(new Date('2026-12-10T06:30:00.000Z'));
  const seen: Seen[] = [];
  let answer: (request: Seen) => { status: number; body: string } = () => ({
    status: 200,
    body: '{}',
  });
  let server: Server;
  let base = '';

  const read = (request: IncomingMessage): Promise<string> =>
    new Promise((resolve) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        resolve(Buffer.concat(chunks).toString('utf8'));
      });
    });

  beforeAll(async () => {
    server = createServer((request, response) => {
      void read(request).then((body) => {
        const one: Seen = {
          method: request.method ?? '',
          url: request.url ?? '',
          authorization: request.headers.authorization,
          body,
        };
        seen.push(one);
        const { status, body: text } = answer(one);
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(text);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  afterEach(() => {
    seen.length = 0;
  });

  const provider = () =>
    createCloudinaryProvider({
      ...KEYS,
      clock,
      apiBase: base,
      deliveryBase: base,
      timeoutMs: 2000,
    });

  const resource = {
    asset_id: 'b1',
    public_id: 'Abc123',
    asset_folder: 'products',
    format: 'jpg',
    bytes: 2048,
    created_at: '2026-12-10T06:31:00Z',
  };

  test('D-496: keeps each public image as WebP, at most 2048 px, quality 90 and bare', () => {
    expect(INCOMING_TRANSFORMATION).toBe('c_limit,h_2048,w_2048,q_90,f_webp/fl_force_strip');
  });

  test('signs an upload: random id, folder, formats, kept as WebP, no overwrite, a 10 minute end', async () => {
    const expiresAt = new Date(clock.now().getTime() + 600_000);
    const upload = await provider().signUpload({
      publicId: 'Abc123',
      folder: 'products',
      types: ['jpeg', 'webp'],
      expiresAt,
    });
    expect(upload.url).toBe(`${base}/v1_1/bq-test/image/upload`);
    expect(upload.expiresAt).toEqual(expiresAt);
    const { signature, api_key: apiKey, ...params } = upload.fields;
    expect(params).toEqual({
      allowed_formats: 'jpg,webp',
      asset_folder: 'products',
      overwrite: 'false',
      public_id: 'Abc123',
      // Cloudinary keeps a signature for an hour, so it is set back to end at `expiresAt`.
      timestamp: String(Math.floor(expiresAt.getTime() / 1000) - 3600),
      transformation: INCOMING_TRANSFORMATION,
      type: 'upload',
    });
    expect(apiKey).toBe(KEYS.apiKey);
    expect(signature).toBe(callSignature(params, KEYS.apiSecret, 'sha256'));
    expect(JSON.stringify(upload)).not.toContain(KEYS.apiSecret);
  });

  test('refuses an upload of no type', async () => {
    await expect(
      provider().signUpload({ publicId: 'x', folder: 'f', types: [], expiresAt: clock.now() }),
    ).rejects.toThrow(RangeError);
  });

  test('reads an asset through the Admin API with HTTP Basic', async () => {
    answer = () => ({ status: 200, body: JSON.stringify(resource) });
    await expect(provider().getAsset('Abc123')).resolves.toEqual({
      publicId: 'Abc123',
      folder: 'products',
      type: 'jpeg',
      bytes: 2048,
      createdAt: new Date('2026-12-10T06:31:00Z'),
    });
    expect(seen[0]).toMatchObject({
      method: 'GET',
      url: '/v1_1/bq-test/resources/image/upload/Abc123',
    });
    expect(seen[0]?.authorization).toBe(
      `Basic ${Buffer.from(`${KEYS.apiKey}:${KEYS.apiSecret}`).toString('base64')}`,
    );
  });

  test('a missing asset is null', async () => {
    answer = () => ({ status: 404, body: '{"error":{"message":"Resource not found"}}' });
    await expect(provider().getAsset('nope')).resolves.toBeNull();
  });

  test('a format media does not take is an error, not a type', async () => {
    answer = () => ({ status: 200, body: JSON.stringify({ ...resource, format: 'svg' }) });
    await expect(provider().getAsset('Abc123')).rejects.toThrow('not an image type of media');
  });

  test('down, out of its limit or refusing the keys: unavailable, or an error without the key', async () => {
    for (const status of [500, 503, 420, 429]) {
      answer = () => ({ status, body: '{}' });
      const thrown = await provider()
        .getAsset('Abc123')
        .catch((error: unknown) => error);
      expect(thrown).toBeInstanceOf(MediaError);
      expect((thrown as MediaError).kind).toBe('unavailable');
    }
    answer = () => ({ status: 401, body: '{"error":{"message":"Invalid api_key"}}' });
    const refused = await provider()
      .getAsset('Abc123')
      .catch((error: unknown) => error as Error);
    expect(refused).toBeInstanceOf(Error);
    expect(refused).not.toBeInstanceOf(MediaError);
    expect((refused as Error).message).not.toContain(KEYS.apiSecret);
    const down = createCloudinaryProvider({ ...KEYS, clock, apiBase: 'http://127.0.0.1:1' });
    await expect(down.getAsset('Abc123')).rejects.toMatchObject({ kind: 'unavailable' });
  });

  test('delivers only a named transformation, through a signed URL', () => {
    const url = provider().deliveryUrl('Abc123', 'fit-320');
    const path = 'c_limit,h_320,w_320/f_auto,q_auto/Abc123';
    expect(url).toBe(
      `${base}/bq-test/image/upload/s--${deliverySignature(path, KEYS.apiSecret)}--/${path}`,
    );
    expect(() => provider().deliveryUrl('Abc123', 'w_5000')).toThrow(RangeError);
  });

  test('removes an asset with a signed call; one already gone is removed too', async () => {
    answer = () => ({ status: 200, body: '{"result":"ok"}' });
    await provider().remove('Abc123');
    const form = Object.fromEntries(new URLSearchParams(seen[0]?.body ?? ''));
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/v1_1/bq-test/image/destroy' });
    const { signature, api_key: apiKey, ...params } = form;
    expect(params).toEqual({
      invalidate: 'true',
      public_id: 'Abc123',
      timestamp: String(Math.floor(clock.now().getTime() / 1000)),
      type: 'upload',
    });
    expect(apiKey).toBe(KEYS.apiKey);
    expect(signature).toBe(callSignature(params, KEYS.apiSecret, 'sha256'));
    answer = () => ({ status: 200, body: '{"result":"not found"}' });
    await expect(provider().remove('Abc123')).resolves.toBeUndefined();
    answer = () => ({ status: 400, body: '{"error":{"message":"Bad id"}}' });
    await expect(provider().remove('Abc123')).rejects.toThrow('Bad id');
  });

  test('lists a folder by pages', async () => {
    answer = (request) => ({
      status: 200,
      body: JSON.stringify(
        request.url.includes('next_cursor=')
          ? { resources: [{ ...resource, public_id: 'Def456' }] }
          : { resources: [resource], next_cursor: 'c2' },
      ),
    });
    const first = await provider().list({ folder: 'products', limit: 1 });
    expect(first.items.map((item) => item.publicId)).toEqual(['Abc123']);
    expect(first.next).toBe('c2');
    const second = await provider().list({ folder: 'products', limit: 1, cursor: first.next });
    expect(second).toMatchObject({ items: [{ publicId: 'Def456' }], next: null });
    expect(seen.map((one) => one.url)).toEqual([
      '/v1_1/bq-test/resources/by_asset_folder?asset_folder=products&max_results=1',
      '/v1_1/bq-test/resources/by_asset_folder?asset_folder=products&max_results=1&next_cursor=c2',
    ]);
    await expect(provider().list({ folder: 'products', limit: 501 })).rejects.toThrow(RangeError);
  });

  test('lists a file of any format, or of none, for the match to find; one with no id is a broken answer', async () => {
    const listed = (resources: unknown[]) => () => ({
      status: 200,
      body: JSON.stringify({ resources }),
    });
    const { format, ...noFormat } = resource;
    expect(format).toBeTypeOf('string');
    answer = listed([
      { ...resource, public_id: 'logo', format: 'svg' },
      { ...noFormat, public_id: 'notes' },
      resource,
    ]);
    const page = await provider().list({ folder: 'products' });
    expect(page.items.map((item) => item.publicId)).toEqual(['logo', 'notes', 'Abc123']);
    // The check of an upload stays strict.
    answer = () => ({ status: 200, body: JSON.stringify({ ...resource, format: 'svg' }) });
    await expect(provider().getAsset('Abc123')).rejects.toThrow('not an image type of media');
    answer = listed([{ format: 'svg' }]);
    await expect(provider().list({ folder: 'products' })).rejects.toThrow('without its id');
  });

  test('takes no notification in R1', () => {
    expect(provider().verifyNotification({ body: '{}', timestamp: '1', signature: 'x' })).toBe(
      false,
    );
  });
});
