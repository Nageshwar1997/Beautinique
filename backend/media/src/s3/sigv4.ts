import { createHash, createHmac } from 'node:crypto';

// AWS Signature Version 4 for S3 (D-495 rule 6): the presigned URL of an upload or a download, and
// the `Authorization` header of the server's own calls. Media's own code, on Node's `crypto`, with
// no SDK; the tests check it against the examples AWS gives and against a real S3 server.

/** An S3 key: its id and its secret. The secret is never logged nor put in an error. */
export interface S3Credentials {
  keyId: string;
  secret: string;
}

/** The SHA-256 of an empty body, which every bodiless call signs. */
export const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

/** What a presigned URL signs in place of a body it never sees. */
export const UNSIGNED_PAYLOAD = 'UNSIGNED-PAYLOAD';

const ALGORITHM = 'AWS4-HMAC-SHA256';
const SERVICE = 's3';

export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

const hmac = (key: string | Buffer, text: string): Buffer =>
  createHmac('sha256', key).update(text).digest();

/**
 * RFC 3986 as SigV4 asks: every byte but `A-Z a-z 0-9 - _ . ~` percent-encoded, in capitals. A
 * path keeps its `/`; a query's name or value does not.
 */
export function uriEncode(text: string, { path = false }: { path?: boolean } = {}): string {
  const encoded = encodeURIComponent(text).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return path ? encoded.replaceAll('%2F', '/') : encoded;
}

/** `20130524T000000Z`: the time a signature is made at. */
export function amzDate(now: Date): string {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

/** The query as it is signed and sent: names and values encoded, in the order of the names. */
export function canonicalQuery(query: Readonly<Record<string, string>>): string {
  return Object.entries(query)
    .map(([name, value]) => [uriEncode(name), uriEncode(value)] as const)
    .sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : 1) : a < b ? -1 : 1))
    .map(([name, value]) => `${name}=${value}`)
    .join('&');
}

interface Canonical {
  method: string;
  /** The path as sent: already encoded, `/<bucket>/<key>`. */
  path: string;
  query: Readonly<Record<string, string>>;
  /** Every header that is signed; the names in any case. */
  headers: Readonly<Record<string, string>>;
  payloadHash: string;
}

function signatureOf(
  { method, path, query, headers, payloadHash }: Canonical,
  { credentials, region, now }: { credentials: S3Credentials; region: string; now: Date },
): { signature: string; signedHeaders: string; scope: string } {
  const lower = new Map(
    Object.entries(headers).map(([name, value]) => [
      name.toLowerCase(),
      value.trim().replace(/\s+/g, ' '),
    ]),
  );
  const names = [...lower.keys()].sort();
  const signedHeaders = names.join(';');
  const request = [
    method,
    path,
    canonicalQuery(query),
    names.map((name) => `${name}:${lower.get(name) ?? ''}\n`).join(''),
    signedHeaders,
    payloadHash,
  ].join('\n');
  const time = amzDate(now);
  const day = time.slice(0, 8);
  const scope = `${day}/${region}/${SERVICE}/aws4_request`;
  const toSign = [ALGORITHM, time, scope, sha256Hex(request)].join('\n');
  const key = hmac(
    hmac(hmac(hmac(`AWS4${credentials.secret}`, day), region), SERVICE),
    'aws4_request',
  );
  return { signature: hmac(key, toSign).toString('hex'), signedHeaders, scope };
}

export interface SignInput {
  method: string;
  /** The server's `host[:port]`, as the `Host` header sends it. */
  host: string;
  /** Already encoded: `/<bucket>/<key>`. */
  path: string;
  query?: Readonly<Record<string, string>>;
  /** The other headers that are signed, such as `content-type`; never `host`. */
  headers?: Readonly<Record<string, string>>;
  /** The SHA-256 of the body in hex (`EMPTY_SHA256` for none). */
  payloadHash: string;
  credentials: S3Credentials;
  region: string;
  now: Date;
}

/**
 * The headers of a signed call: the given ones, `x-amz-date`, `x-amz-content-sha256` and
 * `authorization`. `Host` is signed but left out, since `fetch` sends it from the URL.
 */
export function signHeaders(input: SignInput): Record<string, string> {
  const headers: Record<string, string> = {
    ...input.headers,
    'x-amz-date': amzDate(input.now),
    'x-amz-content-sha256': input.payloadHash,
  };
  const { signature, signedHeaders, scope } = signatureOf(
    {
      method: input.method,
      path: input.path,
      query: input.query ?? {},
      headers: { ...headers, host: input.host },
      payloadHash: input.payloadHash,
    },
    input,
  );
  headers['authorization'] =
    `${ALGORITHM} Credential=${input.credentials.keyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return headers;
}

export interface PresignInput extends Omit<SignInput, 'payloadHash'> {
  /** How long the URL works: S3 takes 1 second to 7 days. */
  expiresInSeconds: number;
}

/** The query of a presigned URL: the given query, the `X-Amz-*` fields and the signature. */
export function presignQuery(input: PresignInput): string {
  const query: Record<string, string> = {
    ...input.query,
    'X-Amz-Algorithm': ALGORITHM,
    'X-Amz-Credential': `${input.credentials.keyId}/${amzDate(input.now).slice(0, 8)}/${input.region}/${SERVICE}/aws4_request`,
    'X-Amz-Date': amzDate(input.now),
    'X-Amz-Expires': String(input.expiresInSeconds),
  };
  const headers = { ...input.headers, host: input.host };
  query['X-Amz-SignedHeaders'] = Object.keys(headers)
    .map((name) => name.toLowerCase())
    .sort()
    .join(';');
  const { signature } = signatureOf(
    {
      method: input.method,
      path: input.path,
      query,
      headers,
      payloadHash: UNSIGNED_PAYLOAD,
    },
    input,
  );
  return `${canonicalQuery(query)}&X-Amz-Signature=${signature}`;
}
