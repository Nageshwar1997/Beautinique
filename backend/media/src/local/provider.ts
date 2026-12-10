import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  detectFileType,
  FILE_TYPES,
  IMAGE_TYPES,
  MAX_UPLOAD_BYTES,
  MediaError,
  UPLOAD_URL_TTL_SECONDS,
  type ImageType,
  type MediaProvider,
  type ProviderAsset,
  type SignUploadRequest,
} from '@beautinique/backend-media';
import type { Clock } from '@beautinique/shared-clock';

import type { MediaLogger } from '../logger.ts';
import { s3Failure, type S3Client } from '../s3/client.ts';
import { tagOf, tagsOf } from '../s3/xml.ts';
import { boundaryOf, parseMultipart, type FormPart } from './multipart.ts';

/** Where media's `local` provider answers on the laptop (127.0.0.1), beside media's own port. */
export const LOCAL_PROVIDER_PORT = 8015;

// A signature works for an hour from its `timestamp`, as the provider's own (the upload's end is
// sent as `timestamp`, an hour before it).
const SIGNATURE_LIFE_SECONDS = 60 * 60;
// The provider takes a file of any size, and the media service checks the size after the upload.
// This process keeps a body in memory, so it stops at twice an image's limit.
const BODY_LIMIT_BYTES = MAX_UPLOAD_BYTES.image * 2;
const PUBLIC_ID = /^[A-Za-z0-9_-]{16,128}$/;
const FOLDER = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const FOLDER_META = 'x-amz-meta-folder';
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;
const IMAGE_TYPE_SET: ReadonlySet<string> = new Set(IMAGE_TYPES);
const TYPE_BY_CONTENT_TYPE = new Map(
  IMAGE_TYPES.map((type) => [FILE_TYPES[type].contentType, type] as const),
);

export interface LocalProviderOptions {
  client: S3Client;
  /** The bucket of the public images, on the local S3 container. */
  bucket: string;
  clock: Clock;
  logger: MediaLogger;
  /** The named transformations; it builds no other (SR-096). */
  transformations: readonly string[];
  /** The port on 127.0.0.1; 0 for any free one. */
  port: number;
}

export interface LocalProvider extends MediaProvider {
  /** Starts its listener; a signed upload and an image's URL need it. */
  listen(): Promise<void>;
  close(): Promise<void>;
}

/** An upload that the provider turns back, with its status. */
class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function signedText(fields: Readonly<Record<string, string>>): string {
  return Object.keys(fields)
    .filter((name) => name !== 'signature')
    .sort()
    .map((name) => `${name}=${fields[name] ?? ''}`)
    .join('&');
}

function checkRequest(request: SignUploadRequest, now: Date): void {
  if (!PUBLIC_ID.test(request.publicId)) {
    throw new RangeError('publicId must be 16 to 128 letters, digits, "_" or "-".');
  }
  if (!FOLDER.test(request.folder)) {
    throw new RangeError('folder must be lowercase letters, digits, "_" or "-".');
  }
  if (request.types.length === 0 || !request.types.every((type) => IMAGE_TYPE_SET.has(type))) {
    throw new RangeError(`types must be some of ${IMAGE_TYPES.join(', ')}.`);
  }
  const ahead = request.expiresAt.getTime() - now.getTime();
  if (!(ahead > 0 && ahead <= UPLOAD_URL_TTL_SECONDS * 1000)) {
    throw new RangeError(`expiresAt must be within ${String(UPLOAD_URL_TTL_SECONDS)} s from now.`);
  }
}

async function bodyOf(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const part = chunk as Buffer;
    size += part.length;
    if (size > BODY_LIMIT_BYTES) throw new Refused(413, 'The upload is too large.');
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}

function answer(
  response: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  const binary = body instanceof Uint8Array;
  response.writeHead(status, {
    'access-control-allow-origin': '*',
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
    ...(binary ? {} : { 'content-type': 'application/json; charset=utf-8' }),
    ...headers,
  });
  response.end(binary ? body : JSON.stringify(body));
}

/**
 * The laptop's media provider (D-495 rule 3): Cloudinary's way of working on the local S3
 * container. The browser sends a signed form to this process's own listener, which checks the
 * signature, the time and the type from the bytes, keeps the image as it came (no encode) and never
 * replaces one; an image is shown only through a named transformation (the image as it is). It is
 * a fake (`media-local`), so a production boot stops (SR-102); it has no notification (rule 5).
 */
export function createLocalProvider({
  client,
  bucket,
  clock,
  logger,
  transformations,
  port,
}: LocalProviderOptions): LocalProvider {
  const secret = randomBytes(32);
  const named: ReadonlySet<string> = new Set(transformations);
  const sign = (text: string) => createHmac('sha256', secret).update(text).digest('hex');
  let base: string | undefined;
  const baseUrl = (): string => {
    if (base === undefined) throw new Error('The local media provider has not started.');
    return base;
  };

  const getAsset = async (publicId: string): Promise<ProviderAsset | null> => {
    if (!PUBLIC_ID.test(publicId)) return null;
    const found = await client.send({ method: 'HEAD', bucket, key: publicId });
    if (found.status === 404) return null;
    if (found.status !== 200) throw s3Failure('HEAD', found);
    return {
      publicId,
      folder: found.headers.get(FOLDER_META) ?? '',
      type: TYPE_BY_CONTENT_TYPE.get(found.headers.get('content-type') ?? '') ?? 'jpeg',
      bytes: Number(found.headers.get('content-length') ?? 0),
      createdAt: new Date(found.headers.get('last-modified') ?? 0),
    };
  };

  const upload = async (request: IncomingMessage): Promise<ProviderAsset> => {
    const contentType = request.headers['content-type'] ?? '';
    const boundary = boundaryOf(contentType);
    if (boundary === undefined) throw new Refused(400, 'The upload is a multipart form.');
    const body = await bodyOf(request);
    let parts: FormPart[];
    try {
      parts = parseMultipart(body, boundary);
    } catch {
      throw new Refused(400, 'The upload is a multipart form.');
    }
    const fields: Record<string, string> = {};
    let file: Buffer | undefined;
    for (const part of parts) {
      if (part.name in fields || (part.name === 'file' && file !== undefined)) {
        throw new Refused(400, `The form has ${part.name} twice.`);
      }
      if (part.filename === null) fields[part.name] = part.body.toString('utf8');
      else if (part.name === 'file') file = part.body;
    }
    const signature = Buffer.from(fields['signature'] ?? '');
    const expected = Buffer.from(sign(signedText(fields)));
    if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
      throw new Refused(401, 'The upload is not signed, or a signed field changed.');
    }
    const endsAt = (Number(fields['timestamp']) + SIGNATURE_LIFE_SECONDS) * 1000;
    if (!(clock.now().getTime() <= endsAt))
      throw new Refused(400, 'The signed upload is past its time.');
    if (file === undefined) throw new Refused(400, 'The upload has no file.');
    const bytes = new Uint8Array(file);
    const allowed = (fields['allowed_formats'] ?? '').split(',');
    const type = detectFileType(bytes);
    if (type === null || !allowed.includes(type)) {
      throw new Refused(400, `The file is not one of ${allowed.join(', ')}.`);
    }
    const publicId = fields['public_id'] ?? '';
    // No overwrite: an image already there stays as it is, and the upload gets it back.
    const kept = await getAsset(publicId);
    if (kept !== null) return kept;
    const put = await client.send({
      method: 'PUT',
      bucket,
      key: publicId,
      headers: {
        'content-type': FILE_TYPES[type].contentType,
        [FOLDER_META]: fields['folder'] ?? '',
      },
      body: bytes,
    });
    if (put.status !== 200) throw s3Failure('PUT', put);
    return {
      publicId,
      folder: fields['folder'] ?? '',
      type: type as ImageType,
      bytes: bytes.length,
      createdAt: clock.now(),
    };
  };

  const image = async (response: ServerResponse, transformation: string, publicId: string) => {
    if (!named.has(transformation) || !PUBLIC_ID.test(publicId)) {
      answer(response, 404, { error: { message: 'No such image.' } });
      return;
    }
    const found = await client.send({ method: 'GET', bucket, key: publicId });
    if (found.status === 404) {
      answer(response, 404, { error: { message: 'No such image.' } });
      return;
    }
    if (found.status !== 200) throw s3Failure('GET', found);
    answer(response, 200, found.body, {
      'content-type': found.headers.get('content-type') ?? 'application/octet-stream',
      'cache-control': 'public, max-age=300',
    });
  };

  const server = createServer((request, response) => {
    const path = (request.url ?? '/').split('?')[0] ?? '/';
    const parts = path.split('/');
    const work = async (): Promise<void> => {
      if (request.method === 'POST' && path === '/upload') {
        const asset = await upload(request);
        answer(response, 200, {
          public_id: asset.publicId,
          folder: asset.folder,
          format: asset.type,
          bytes: asset.bytes,
          created_at: asset.createdAt.toISOString(),
        });
      } else if (request.method === 'GET' && parts.length === 4 && parts[1] === 'image') {
        await image(response, parts[2] ?? '', parts[3] ?? '');
      } else {
        answer(response, 404, { error: { message: 'Not found.' } });
      }
    };
    work().catch((error: unknown) => {
      if (error instanceof Refused) {
        answer(response, error.status, { error: { message: error.message } });
        if (error.status === 413) request.destroy();
      } else if (error instanceof MediaError && error.kind === 'unavailable') {
        answer(response, 503, { error: { message: 'The storage did not answer.' } });
      } else {
        logger.error({ err: error }, 'The local media provider failed.');
        answer(response, 500, { error: { message: 'The upload failed.' } });
      }
    });
  });

  return {
    // A wrong request is a rejection, as the port's other calls.
    signUpload: (request) =>
      Promise.resolve().then(() => {
        checkRequest(request, clock.now());
        const fields: Record<string, string> = {
          public_id: request.publicId,
          folder: request.folder,
          allowed_formats: request.types.join(','),
          timestamp: String(
            Math.floor(request.expiresAt.getTime() / 1000) - SIGNATURE_LIFE_SECONDS,
          ),
          overwrite: 'false',
          resource_type: 'image',
          type: 'upload',
        };
        fields['signature'] = sign(signedText(fields));
        return {
          url: `${baseUrl()}/upload`,
          fields: Object.freeze(fields),
          expiresAt: request.expiresAt,
        };
      }),

    getAsset,

    deliveryUrl(publicId, transformation) {
      if (!named.has(transformation)) {
        throw new RangeError(`"${transformation}" is not a named transformation.`);
      }
      return `${baseUrl()}/image/${transformation}/${publicId}`;
    },

    async remove(publicId) {
      if (!PUBLIC_ID.test(publicId)) return;
      const removed = await client.send({ method: 'DELETE', bucket, key: publicId });
      if (removed.status !== 204 && removed.status !== 200 && removed.status !== 404) {
        throw s3Failure('DELETE', removed);
      }
    },

    // The images are kept by public id, their folder in their metadata: a page of one folder reads
    // the listing in the order of the ids and looks at each image (the laptop's few files).
    async list({ folder, cursor = null, limit = DEFAULT_LIMIT }) {
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
        throw new RangeError(`limit must be a whole number from 1 to ${String(MAX_LIMIT)}.`);
      }
      const items: ProviderAsset[] = [];
      let after = cursor;
      for (;;) {
        const listed = await client.send({
          method: 'GET',
          bucket,
          query: {
            'list-type': '2',
            'max-keys': '1000',
            ...(after === null ? {} : { 'start-after': after }),
          },
        });
        if (listed.status !== 200) throw s3Failure('list', listed);
        const xml = Buffer.from(listed.body).toString('utf8');
        const keys = tagsOf(xml, 'Contents').map((contents) => tagOf(contents, 'Key') ?? '');
        for (const key of keys) {
          const asset = await getAsset(key);
          if (asset?.folder !== folder) continue;
          // One past the page says whether there is a next one.
          if (items.length === limit) return { items, next: items.at(-1)?.publicId ?? null };
          items.push(asset);
        }
        if (tagOf(xml, 'IsTruncated') !== 'true' || keys.length === 0) return { items, next: null };
        after = keys.at(-1) ?? null;
      }
    },

    // No notification in R1 (D-495 rule 5): none is the provider's own.
    verifyNotification: () => false,

    listen() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => {
          server.off('error', reject);
          base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
          resolve();
        });
      });
    },

    close() {
      return new Promise((resolve) => {
        if (!server.listening) {
          resolve();
          return;
        }
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      });
    },
  };
}
