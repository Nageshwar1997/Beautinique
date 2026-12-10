import { createHash } from 'node:crypto';

import { MediaError } from '@beautinique/backend-media';
import type { Clock } from '@beautinique/shared-clock';

import {
  canonicalQuery,
  EMPTY_SHA256,
  presignQuery,
  sha256Hex,
  signHeaders,
  uriEncode,
  type S3Credentials,
} from './sigv4.ts';

/** How long one call to the S3 server may take before it counts as down. */
export const S3_TIMEOUT_MS = 15_000;

export interface S3ClientOptions {
  /** `http(s)://host[:port]`, path style: `<endpoint>/<bucket>/<key>`. */
  endpoint: string;
  region: string;
  credentials: S3Credentials;
  clock: Clock;
  timeoutMs?: number;
}

export interface S3Call {
  method: 'GET' | 'HEAD' | 'PUT' | 'DELETE' | 'POST';
  bucket: string;
  /** Left out for a call on the bucket itself. */
  key?: string;
  query?: Readonly<Record<string, string>>;
  /** Signed with the call, such as `content-type` or `x-amz-meta-*`. */
  headers?: Readonly<Record<string, string>>;
  body?: Uint8Array;
}

export interface S3Answer {
  status: number;
  headers: Headers;
  body: Uint8Array;
}

export interface S3Presign {
  method: 'GET' | 'PUT';
  bucket: string;
  key: string;
  query?: Readonly<Record<string, string>>;
  /** Headers the client must send as they are, such as the exact type and size of an upload. */
  headers?: Readonly<Record<string, string>>;
  expiresInSeconds: number;
}

export interface S3Client {
  send(call: S3Call): Promise<S3Answer>;
  presign(request: S3Presign): string;
}

/**
 * An S3 server's answer that is not what the call expects: the error's code from its XML, never
 * the URL or the key (docs/ARCHITECTURE.md §8 rule 3).
 */
export function s3Failure(what: string, answer: S3Answer): Error {
  const code = /<Code>([^<]{1,100})<\/Code>/.exec(Buffer.from(answer.body).toString('utf8'))?.[1];
  return new Error(`S3 ${what} answered ${String(answer.status)}${code ? ` ${code}` : ''}.`);
}

/** The `Content-MD5` of a body, which some S3 calls (a bucket's CORS) require. */
export function contentMd5(body: Uint8Array): string {
  return createHash('md5').update(body).digest('base64');
}

/**
 * A small S3 client on `fetch` (D-495 rule 6): every call signed with SigV4, path style, with a
 * time limit. A server that does not answer, or answers 5xx or 429, is `unavailable`; any other answer
 * goes back to the caller as it is.
 */
export function createS3Client({
  endpoint,
  region,
  credentials,
  clock,
  timeoutMs = S3_TIMEOUT_MS,
}: S3ClientOptions): S3Client {
  const base = new URL(endpoint);
  const origin = base.origin;
  const host = base.host;
  const pathOf = (bucket: string, key?: string): string =>
    key === undefined
      ? `/${uriEncode(bucket)}`
      : `/${uriEncode(bucket)}/${uriEncode(key, { path: true })}`;

  return {
    async send({ method, bucket, key, query = {}, headers = {}, body }) {
      const path = pathOf(bucket, key);
      const signed = signHeaders({
        method,
        host,
        path,
        query,
        headers,
        payloadHash: body === undefined ? EMPTY_SHA256 : sha256Hex(body),
        credentials,
        region,
        now: clock.now(),
      });
      const search = canonicalQuery(query);
      let response: Response;
      let bytes: Uint8Array;
      try {
        response = await fetch(`${origin}${path}${search === '' ? '' : `?${search}`}`, {
          method,
          headers: signed,
          ...(body === undefined ? {} : { body }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        bytes = new Uint8Array(await response.arrayBuffer());
      } catch {
        throw new MediaError('unavailable', 'The object storage did not answer.');
      }
      // B2 answers 429 past its rate limit: down for now, like a 5xx.
      if (response.status >= 500 || response.status === 429) {
        throw new MediaError(
          'unavailable',
          `The object storage answered ${String(response.status)}.`,
        );
      }
      return { status: response.status, headers: response.headers, body: bytes };
    },

    presign({ method, bucket, key, query, headers, expiresInSeconds }) {
      const path = pathOf(bucket, key);
      const search = presignQuery({
        method,
        host,
        path,
        ...(query === undefined ? {} : { query }),
        ...(headers === undefined ? {} : { headers }),
        credentials,
        region,
        now: clock.now(),
        expiresInSeconds,
      });
      return `${origin}${path}?${search}`;
    },
  };
}
