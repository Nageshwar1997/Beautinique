// The test-mode day of media's live keys (OT-26 step 5, docs/OPERATIONS.md §1 rule 8): `npm run
// live:check -w @beautinique/service-media`. For that day `backend/media/.env.development` has
// MEDIA_PROVIDER=live, the Cloudinary keys and a test B2 bucket, whose name ends in -test. This runs
// media with two purposes of its own and serves a page at http://127.0.0.1:8090 that uploads from
// the browser as an app does: a signed form to Cloudinary, a presigned PUT to the bucket. Each check
// shows on the page. It prints no key, and removes the files it made when asked or at Ctrl+C.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import type { JobQueues } from '@beautinique/backend-events';
import { createMongoClient } from '@beautinique/backend-mongo';
import type { FacadeResolver } from '@beautinique/backend-server-kit';
import { systemClock } from '@beautinique/shared-clock';
import { defineMediaPurpose, type MediaFileType } from '@beautinique/shared-contracts';
import sharp from 'sharp';

import { CLOUDINARY_DELIVERY, createCloudinaryProvider } from '../src/cloudinary/provider.ts';
import { deliverySignature } from '../src/cloudinary/sign.ts';
import { CLOUDINARY_KEPT_TYPE } from '../src/cloudinary/transformations.ts';
import { loadMediaConfig } from '../src/config.ts';
import type { MediaLogger } from '../src/logger.ts';
import { LOCAL_HOLD_RETENTION_MS } from '../src/open.ts';
import { createS3Client } from '../src/s3/client.ts';
import { createS3Storage } from '../src/s3/storage.ts';
import { createMediaService, MEDIA_POOL_SIZE } from '../src/service.ts';
import { removeUploads } from './cleanup.ts';

const PORT = 8090;
const HOST = `127.0.0.1:${String(PORT)}`;
/** The page's origin: the test bucket's CORS allows this one only. */
const ORIGIN = `http://${HOST}`;
const ACCOUNT = 'live-check';
const RECORD = `live-check-${randomUUID()}`;
const IMAGE_TYPES = new Map<string, MediaFileType>([
  ['jpeg', 'jpeg'],
  ['png', 'png'],
  ['webp', 'webp'],
]);
const BODY_LIMIT = 16 * 1024;

interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

class Refused extends Error {}

const config = loadMediaConfig({ ...process.env, NODE_ENV: 'development' });
if (config.MEDIA_PROVIDER !== 'live') {
  console.error(
    'MEDIA_PROVIDER is local in backend/media/.env.development: the test day sets it to live (OT-26 step 5).',
  );
  process.exit(1);
}
if (!config.MEDIA_STORAGE_BUCKET.endsWith('-test')) {
  console.error(
    `${config.MEDIA_STORAGE_BUCKET} is not a test bucket (its name ends in -test): this check never writes to a live bucket.`,
  );
  process.exit(1);
}

const publicPurpose = defineMediaPurpose({
  name: 'media.live_check_image',
  owner: 'media',
  visibility: 'public',
  types: ['jpeg', 'png', 'webp'],
  folder: 'live-check-images',
  dayLimit: 'common',
});
const privatePurpose = defineMediaPurpose({
  name: 'media.live_check_file',
  owner: 'media',
  visibility: 'private',
  types: ['jpeg', 'png', 'webp'],
  folder: 'live-check-files',
  dayLimit: 'common',
});

const line =
  (level: string) =>
  (fields: Readonly<Record<string, unknown>>, message: string): void => {
    console.log(`${level} ${message} ${JSON.stringify(fields)}`);
  };
const logger: MediaLogger = { error: line('error'), warn: line('warn'), info: line('info') };

// The encode runs in the request, as the heavy queue would run it: no Valkey for one day's check.
const jobs: JobQueues = {
  service: (_service, { db, kinds }) => ({
    async enqueue(kind, recordId) {
      await kind.run(recordId, { db });
    },
    async requeuePending() {
      let count = 0;
      for (const kind of kinds) {
        for (const recordId of await kind.pending(db, 100)) {
          await kind.run(recordId, { db });
          count += 1;
        }
      }
      return count;
    },
  }),
  startWorkers() {},
  holdHeavy() {},
  depths: () => Promise.resolve({}),
  close: () => Promise.resolve(),
};

const clock = systemClock;
const provider = createCloudinaryProvider({
  cloudName: config.MEDIA_CLOUDINARY_CLOUD_NAME,
  apiKey: config.MEDIA_CLOUDINARY_API_KEY,
  apiSecret: config.MEDIA_CLOUDINARY_API_SECRET,
  clock,
});
const endpoint = new URL(config.MEDIA_STORAGE_ENDPOINT);
const storage = createS3Storage({
  client: createS3Client({
    endpoint: config.MEDIA_STORAGE_ENDPOINT,
    region: config.MEDIA_STORAGE_REGION,
    credentials: { keyId: config.MEDIA_STORAGE_KEY_ID, secret: config.MEDIA_STORAGE_SECRET },
    clock,
  }),
  buckets: { private: config.MEDIA_STORAGE_BUCKET, hold: null },
  clock,
  holdRetentionMs: LOCAL_HOLD_RETENTION_MS,
});
const service = createMediaService({
  client: createMongoClient({
    uri: config.MEDIA_MONGO_URI,
    appName: 'bq-media-live-check',
    maxPoolSize: MEDIA_POOL_SIZE,
  }),
  releaseClient: createMongoClient({
    uri: config.MEDIA_RELEASE_MONGO_URI,
    appName: 'bq-media-live-check-release',
    maxPoolSize: 1,
    socketTimeoutMS: 0,
  }),
  dbName: config.MEDIA_MONGO_DB,
  clock,
  logger,
  provider,
  publicKeptType: CLOUDINARY_KEPT_TYPE,
  storage,
  fakes: [],
  purposes: [publicPurpose, privatePurpose],
  jobs,
  alert: (alert) => {
    logger.warn({ alert }, 'ops alert');
  },
  // The weekly match's alerts go to the log: this run calls no other service.
  facades: (() => ({
    raiseAlert: (alert: unknown) => {
      logger.warn({ alert }, 'media alert');
      return Promise.resolve(null);
    },
  })) as unknown as FacadeResolver,
  // This run changes no kill switch, so it has no audit event to deliver (D-521).
  delivery: { subscribers: new Set(['audit']), deliver: () => Promise.resolve('unavailable') },
});

/** The files this run made, by asset id: Cloudinary's public ids and the bucket's keys. */
const made = { public: new Map<string, string>(), private: new Map<string, string>() };
const delivery = `${CLOUDINARY_DELIVERY}/${encodeURIComponent(config.MEDIA_CLOUDINARY_CLOUD_NAME)}`;

/**
 * A photo as a phone sends it: 4000 by 3000 with EXIF orientation 6, so it shows 3000 wide and 4000
 * high, with a maker and a place in its EXIF. Its words read upright only when the turn is applied.
 */
async function samplePhoto(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="3000">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#f5d0c5"/><stop offset="1" stop-color="#7a3b69"/>
  </linearGradient></defs>
  <g transform="matrix(0 -1 1 0 0 3000)">
    <rect width="3000" height="4000" fill="url(#g)"/>
    <text x="1500" y="900" font-family="sans-serif" font-size="260" text-anchor="middle" fill="#fff">TOP</text>
    <text x="1500" y="2000" font-family="sans-serif" font-size="200" text-anchor="middle" fill="#fff">Media live check</text>
    <text x="1500" y="3600" font-family="sans-serif" font-size="160" text-anchor="middle" fill="#fff">bottom</text>
  </g>
</svg>`;
  return sharp(Buffer.from(svg))
    .withMetadata({ orientation: 6 })
    .withExif({
      IFD0: { Make: 'LiveCheckPhone', Copyright: 'Media live check' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '19/1 4/1 0/1' },
    })
    .jpeg({ quality: 80 })
    .toBuffer();
}

async function fetched(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  return {
    status: response.status,
    type: response.headers.get('content-type') ?? '',
    disposition: response.headers.get('content-disposition'),
    error: response.headers.get('x-cld-error'),
    body: Buffer.from(await response.arrayBuffer()),
  };
}

/** What the image keeps of its metadata, and its size as stored. */
async function looked(body: Buffer) {
  const meta = await sharp(body).metadata();
  const kept = [
    meta.exif === undefined ? null : 'EXIF',
    meta.xmp === undefined ? null : 'XMP',
    meta.iptc === undefined ? null : 'IPTC',
  ].filter((name) => name !== null);
  return {
    format: meta.format,
    width: meta.width,
    height: meta.height,
    kept,
    text: `${meta.format}, ${String(meta.width)}x${String(meta.height)}, metadata ${kept.length === 0 ? 'none' : kept.join(' and ')}`,
  };
}

function sizeCheck(
  image: { width: number; height: number },
  longSide: number,
  own: boolean,
): Check {
  const fits = Math.max(image.width, image.height) <= longSide;
  return own
    ? { name: `At most ${String(longSide)} px on its long side`, ok: fits, detail: '' }
    : {
        name: `At most ${String(longSide)} px on its long side, and upright (EXIF turn applied)`,
        ok: fits && image.height > image.width,
        detail: `${String(image.width)}x${String(image.height)}`,
      };
}

async function sign(body: Record<string, unknown>) {
  const kind = body.kind === 'public' || body.kind === 'private' ? body.kind : null;
  const type = typeof body.type === 'string' ? IMAGE_TYPES.get(body.type) : undefined;
  if (kind === null || type === undefined || typeof body.bytes !== 'number') {
    throw new Refused('kind is public or private, type jpeg, png or webp, and bytes a number.');
  }
  const purpose = kind === 'public' ? publicPurpose : privatePurpose;
  const signed = await service.assets.sign({
    purpose: purpose.name,
    accountId: ACCOUNT,
    type,
    bytes: body.bytes,
  });
  const checks: Check[] = [];
  if (signed.upload.method === 'POST') {
    const { fields } = signed.upload;
    made.public.set(signed.assetId, fields.public_id ?? '');
    const signature = fields.signature ?? '';
    checks.push({
      name: 'The upload form is signed with SHA-256, for a WebP copy',
      ok:
        /^[0-9a-f]{64}$/.test(signature) &&
        fields.format === undefined &&
        (fields.transformation ?? '').includes('f_webp'),
      detail: `signature of ${String(signature.length)} hex characters, format ${fields.format ?? 'not sent'}, transformation ${fields.transformation ?? 'none'}`,
    });
  } else {
    const url = new URL(signed.upload.url);
    const prefix = `/${config.MEDIA_STORAGE_BUCKET}/`;
    made.private.set(signed.assetId, decodeURIComponent(url.pathname.slice(prefix.length)));
    checks.push({
      name: 'The upload is a presigned PUT to the test bucket',
      ok:
        url.origin === endpoint.origin &&
        url.pathname.startsWith(prefix) &&
        url.searchParams.has('X-Amz-Signature'),
      detail: `${url.host}${prefix}`,
    });
  }
  return { assetId: signed.assetId, upload: signed.upload, checks };
}

async function checkPublic(assetId: string, own: boolean) {
  const publicId = made.public.get(assetId);
  if (publicId === undefined) throw new Refused('No such upload of this run.');
  const checks: Check[] = [];
  const view = await service.assets.confirm({ assetId, purpose: publicPurpose.name });
  checks.push({
    name: 'Media confirmed the upload as WebP',
    ok: view.state === 'ready' && view.type === 'webp',
    detail: `${view.state}, ${view.type}, ${String(view.bytes)} bytes${view.rejectReason === null ? '' : `, ${view.rejectReason}`}`,
  });
  if (view.state !== 'ready') return { checks, signedUrl: null };

  const bare = await fetched(`${delivery}/image/upload/${publicId}`);
  checks.push({
    name: 'The kept image itself does not open without a signature',
    ok: bare.status === 401 || bare.status === 403,
    detail: `${String(bare.status)}${bare.error === null ? '' : `, ${bare.error}`}`,
  });
  const secret = config.MEDIA_CLOUDINARY_API_SECRET;
  const original = await fetched(
    `${delivery}/image/upload/s--${deliverySignature(publicId, secret)}--/${publicId}`,
  );
  checks.push({
    name: 'The kept image itself opens through a signed URL',
    ok: original.status === 200,
    detail: `${String(original.status)} ${original.type}${original.error === null ? '' : `, ${original.error}`}`,
  });
  if (original.status === 200) {
    const image = await looked(original.body);
    checks.push({
      name: 'The kept image is WebP with no EXIF, XMP or IPTC',
      ok: image.format === 'webp' && image.kept.length === 0,
      detail: image.text,
    });
    const size = sizeCheck(image, 2048, own);
    checks.push({ ...size, detail: size.detail || image.text });
  }

  const urls = await service.assets.publicUrls({
    assetIds: [assetId],
    purpose: publicPurpose.name,
    transformation: 'fit-640',
  });
  const signedUrl = urls[assetId] ?? '';
  const shown = await fetched(signedUrl);
  checks.push({
    name: 'The signed URL (fit-640) opens',
    ok: shown.status === 200 && shown.type.startsWith('image/'),
    detail: `${String(shown.status)} ${shown.type}`,
  });
  const unsigned = await fetched(`${delivery}/image/upload/c_limit,h_321,w_321/${publicId}`);
  checks.push({
    name: 'An unsigned new transformation is turned back (Strict transformations)',
    ok: unsigned.status === 401 || unsigned.status === 403,
    detail: `${String(unsigned.status)}${unsigned.error === null ? '' : `, ${unsigned.error}`}`,
  });
  // Strict transformations stop a size that is not made yet; one Cloudinary has made is a public
  // copy. So a changed signature asks for a size no request made: fit-160.
  const small = await service.assets.publicUrls({
    assetIds: [assetId],
    purpose: publicPurpose.name,
    transformation: 'fit-160',
  });
  const changed = await fetched(
    (small[assetId] ?? '').replace(/\/s--[^/]+--\//, '/s--AAAAAAAA--/'),
  );
  checks.push({
    name: 'A changed signature does not make a new size (fit-160)',
    ok: changed.status === 401 || changed.status === 403,
    detail: `${String(changed.status)}${changed.error === null ? '' : `, ${changed.error}`}`,
  });
  return { checks, signedUrl };
}

async function checkPrivate(assetId: string, own: boolean) {
  if (!made.private.has(assetId)) throw new Refused('No such upload of this run.');
  const purpose = privatePurpose.name;
  const checks: Check[] = [];
  await service.assets.confirm({ assetId, purpose });
  // The encode ran in the confirm's queue call; the record says how it ended.
  const view = await service.assets.status({ assetId, purpose });
  checks.push({
    name: 'Media confirmed the file and encoded it again',
    ok: view.state === 'ready',
    detail: `${view.state}, ${view.type}, ${String(view.bytes)} bytes${view.rejectReason === null ? '' : `, ${view.rejectReason}`}`,
  });
  if (view.state !== 'ready') return { checks, url: null };

  await service.assets.attach({ assetId, purpose, accountId: ACCOUNT, recordId: RECORD });
  const { url } = await service.assets.privateUrl({ assetId, purpose, recordId: RECORD });
  const asked = new URL(url).searchParams.get('response-content-disposition');
  const got = await fetched(url);
  checks.push({
    name: 'The private URL opens, with the disposition it asked for',
    ok: got.status === 200 && asked !== null && got.disposition === asked,
    detail: `${String(got.status)}, asked ${asked ?? 'none'}, answered ${got.disposition ?? 'none'}`,
  });
  if (got.status === 200) {
    const image = await looked(got.body);
    checks.push({
      name: 'The kept file has no EXIF, XMP or IPTC',
      ok: image.kept.length === 0,
      detail: image.text,
    });
    const size = sizeCheck(image, 3200, own);
    checks.push({ ...size, detail: size.detail || image.text });
  }
  return { checks, url };
}

async function cleanup(): Promise<Check[]> {
  const publicIds = [...made.public.values()].filter((id) => id !== '');
  const keys = [...made.private.values()];
  for (const publicId of publicIds) await provider.remove(publicId);
  const leftImages = (
    await Promise.all(publicIds.map((publicId) => provider.getAsset(publicId)))
  ).filter((asset) => asset !== null).length;
  // Each upload's file is at a key of its own by now, after the upload's (D-499).
  const uploads = await removeUploads(storage, keys);
  made.public.clear();
  made.private.clear();
  return [
    {
      name: 'The test images are gone from Cloudinary',
      ok: leftImages === 0,
      detail: `${String(publicIds.length)} removed, ${String(leftImages)} left`,
    },
    {
      name: 'The test files are gone from the bucket',
      ok: uploads.left === 0,
      detail: `${String(uploads.removed)} removed, ${String(uploads.left)} left`,
    },
  ];
}

async function bodyOf(request: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const parts: Buffer[] = [];
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > BODY_LIMIT) throw new Refused('The body is too large.');
    parts.push(part);
  }
  const value: unknown = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}');
  if (typeof value !== 'object' || value === null) throw new Refused('The body is a JSON object.');
  return value as Record<string, unknown>;
}

const page = readFileSync(new URL('live-check.html', import.meta.url), 'utf8');
const sample = await samplePhoto();
const policy = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  `img-src 'self' ${CLOUDINARY_DELIVERY} ${endpoint.origin}`,
  `connect-src 'self' https://api.cloudinary.com ${endpoint.origin}`,
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const json = (status: number, value: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    response.end(JSON.stringify(value));
  };
  // Only this address, so no other site's page reaches it (DNS rebinding, a cross-site POST).
  if (request.headers.host !== HOST) {
    response.writeHead(421, { 'content-type': 'text/plain' });
    response.end(`Open ${ORIGIN}`);
    return;
  }
  const path = new URL(request.url ?? '/', ORIGIN).pathname;
  if (request.method === 'GET' && path === '/') {
    response.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': policy,
      'referrer-policy': 'no-referrer',
    });
    response.end(page);
    return;
  }
  if (request.method === 'GET' && path === '/sample.jpg') {
    response.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' });
    response.end(sample);
    return;
  }
  if (request.method !== 'POST' || request.headers.origin !== ORIGIN) {
    json(404, { error: 'Not found.' });
    return;
  }
  try {
    const body = await bodyOf(request);
    const assetId = typeof body.assetId === 'string' ? body.assetId : '';
    const own = body.own === true;
    if (path === '/api/sign') json(200, await sign(body));
    else if (path === '/api/public') json(200, await checkPublic(assetId, own));
    else if (path === '/api/private') json(200, await checkPrivate(assetId, own));
    else if (path === '/api/cleanup') json(200, { checks: await cleanup() });
    else json(404, { error: 'Not found.' });
  } catch (error) {
    json(error instanceof Refused ? 400 : 500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

await service.start();
const server = createServer((request, response) => {
  void answer(request, response);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Media live check: open ${ORIGIN} in the browser.`);
  console.log(
    `Cloudinary cloud ${config.MEDIA_CLOUDINARY_CLOUD_NAME}, bucket ${config.MEDIA_STORAGE_BUCKET} (${config.MEDIA_STORAGE_REGION}).`,
  );
  console.log('Ctrl+C removes the files it made and stops.');
});

process.once('SIGINT', () => {
  server.close();
  void cleanup()
    .then((checks) => {
      for (const check of checks)
        console.log(`${check.ok ? 'ok' : 'NOT OK'} ${check.name}: ${check.detail}`);
    })
    .catch((error: unknown) => {
      console.error(
        `The files were not all removed: ${error instanceof Error ? error.message : String(error)}`,
      );
    })
    .finally(() => service.stop());
});
