// Web push with `node:crypto` only (D-482 rule 7): the message is encrypted for the browser with
// RFC 8291 (`aes128gcm`, RFC 8188), and the request is signed for the push service with VAPID
// (RFC 8292, ES256). No dependency: the two RFCs are small, and RFC 8291's own example tests it.
import {
  createCipheriv,
  createECDH,
  createHmac,
  createPrivateKey,
  randomBytes,
  sign,
  type KeyObject,
} from 'node:crypto';

/** A VAPID key pair in base64url: the public key uncompressed (65 bytes), the private key 32 bytes. */
export interface VapidKeys {
  readonly publicKey: string;
  readonly privateKey: string;
}

const CURVE = 'prime256v1';
const PRIVATE_KEY_BYTES = 32;
const PUBLIC_KEY = /^B[A-Za-z0-9_-]{86}$/;
const PRIVATE_KEY = /^[A-Za-z0-9_-]{43}$/;

/** The record size of the one record a message is (RFC 8188 §2): the RFC 8291 example's. */
export const RECORD_SIZE = 4096;
/**
 * Room for the message: a push service takes a body of 4096 bytes (RFC 8030 §7.2), which holds the
 * header (86 bytes), the message, its padding byte and the tag.
 */
export const MAX_PLAINTEXT_BYTES = RECORD_SIZE - 1 - 16 - 86;
/** How long a VAPID token is good for: RFC 8292 §2 allows up to 24 hours. */
export const VAPID_TOKEN_SECONDS = 12 * 60 * 60;

const fromB64 = (value: string): Buffer => Buffer.from(value, 'base64url');
const b64 = (value: Uint8Array): string => Buffer.from(value).toString('base64url');
const hmac = (key: Uint8Array, ...data: Uint8Array[]): Buffer => {
  const mac = createHmac('sha256', key);
  for (const part of data) mac.update(part);
  return mac.digest();
};

/**
 * A new VAPID key pair (the owner's `npm run vapid:keys`, OT-21; the fake's own pair at boot).
 * Node gives the private key without its leading zero bytes (about 1 key in 256 is shorter), so it
 * is padded back to its 32 bytes: the shape `vapidKeysProblem` asks for, and the JWK's `d`.
 */
export function generateVapidKeys(): VapidKeys {
  const ecdh = createECDH(CURVE);
  ecdh.generateKeys();
  const key = ecdh.getPrivateKey();
  return Object.freeze({
    publicKey: b64(ecdh.getPublicKey()),
    privateKey: b64(Buffer.concat([Buffer.alloc(PRIVATE_KEY_BYTES - key.length), key])),
  });
}

/**
 * Whether the two keys are a VAPID pair: their shape, and the public key is the one the private
 * key makes. A message names neither value.
 */
export function vapidKeysProblem(keys: VapidKeys): string | undefined {
  if (!PUBLIC_KEY.test(keys.publicKey))
    return 'is not a P-256 public key in base64url (87 characters)';
  if (!PRIVATE_KEY.test(keys.privateKey))
    return 'is not a P-256 private key in base64url (43 characters)';
  try {
    const ecdh = createECDH(CURVE);
    ecdh.setPrivateKey(fromB64(keys.privateKey));
    if (b64(ecdh.getPublicKey()) !== keys.publicKey) return 'is not the pair of the public key';
  } catch {
    return 'is not a P-256 private key';
  }
  return undefined;
}

/** The private key as a `KeyObject` for ES256 (its JWK: the public key's x and y, and d). */
export function vapidSigningKey(keys: VapidKeys): KeyObject {
  const point = fromB64(keys.publicKey);
  return createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: b64(point.subarray(1, 33)),
      y: b64(point.subarray(33, 65)),
      d: keys.privateKey,
    },
    format: 'jwk',
  });
}

const jsonB64 = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/**
 * The `Authorization` header of a push (RFC 8292 §3): a JWT for the push service's origin, good for
 * 12 hours, with the contact of the sender (the Master app's address, D-482), signed ES256 as
 * `r || s`, and the public key.
 */
export function vapidAuthorization(options: {
  endpoint: string;
  keys: VapidKeys;
  signingKey: KeyObject;
  subject: string;
  now: Date;
}): string {
  const header = jsonB64({ typ: 'JWT', alg: 'ES256' });
  const claims = jsonB64({
    aud: new URL(options.endpoint).origin,
    exp: Math.floor(options.now.getTime() / 1000) + VAPID_TOKEN_SECONDS,
    sub: options.subject,
  });
  const signature = sign('sha256', Buffer.from(`${header}.${claims}`), {
    key: options.signingKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `vapid t=${header}.${claims}.${b64(signature)}, k=${options.keys.publicKey}`;
}

export interface EncryptInput {
  plaintext: Uint8Array;
  /** The browser's `p256dh`: its P-256 public key, uncompressed. */
  uaPublic: Uint8Array;
  /** The browser's `auth`: 16 bytes. */
  authSecret: Uint8Array;
  /** The sender's key of this one message: a new one each time; given only by RFC 8291's example. */
  asPrivate?: Uint8Array;
  /** 16 random bytes each time; given only by RFC 8291's example. */
  salt?: Uint8Array;
}

const KEY_INFO = Buffer.from('WebPush: info\0');
const CEK_INFO = Buffer.from('Content-Encoding: aes128gcm\0\x01');
const NONCE_INFO = Buffer.from('Content-Encoding: nonce\0\x01');

/**
 * A message encrypted for one browser (RFC 8291 §3, RFC 8188 §2): an ECDH secret with a key of
 * this message only, mixed with the browser's auth secret, gives the key and nonce of AES-128-GCM.
 * The body is the header (salt, record size, the sender's public key) and one record.
 */
export function encryptPayload(input: EncryptInput): Buffer {
  if (input.plaintext.length > MAX_PLAINTEXT_BYTES) {
    throw new RangeError(`A push message is ${String(MAX_PLAINTEXT_BYTES)} bytes or less.`);
  }
  const ecdh = createECDH(CURVE);
  if (input.asPrivate === undefined) ecdh.generateKeys();
  else ecdh.setPrivateKey(input.asPrivate);
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(input.uaPublic);
  const salt = input.salt ?? randomBytes(16);

  const prkKey = hmac(input.authSecret, ecdhSecret);
  const ikm = hmac(prkKey, KEY_INFO, input.uaPublic, asPublic, Buffer.of(1));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, CEK_INFO).subarray(0, 16);
  const nonce = hmac(prk, NONCE_INFO).subarray(0, 12);

  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const record = Buffer.concat([
    cipher.update(input.plaintext),
    cipher.update(Buffer.of(2)),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(RECORD_SIZE);
  return Buffer.concat([salt, size, Buffer.of(asPublic.length), asPublic, record]);
}
