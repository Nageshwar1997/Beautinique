import {
  createCipheriv,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  type JsonWebKey,
  type KeyObject,
} from 'node:crypto';
import { inspect } from 'node:util';

import { NEVER, string } from 'zod';

import { checkService, recordContext, type RecordPlace } from './context.ts';
import { KEY_ID } from './keyring.ts';
import { fromBase64url, toBase64url } from './utils/base64url.ts';

// The sealed copy of held data (docs/ARCHITECTURE.md §10.3 rule 4, SR-097, D-399): sealed with a
// public key, so the live server can seal and never open. Each copy has a new X25519 key of its
// own; with the service's public key it gives a shared secret, HKDF-SHA256 makes the AES-256-GCM
// key of it, and the record the copy is of is the associated data (D-469). Opening is only in
// `@beautinique/backend-crypto/break-glass`, with the private key that never is on the server.

export const SEAL_VERSION = 's1';
export const SEAL_IV_BYTES = 12;
export const SEAL_TAG_BYTES = 16;
const SEAL_KEY_BYTES = 32;
/** The largest held copy, as JSON in UTF-8 bytes. */
export const MAX_HELD_BYTES = 1024 * 1024;

const PEM_PRIVATE_KEY = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/;
const PRIVATE_DER_TYPES = ['pkcs8', 'pkcs1', 'sec1'] as const;

function isPrivateKeyDer(bytes: Buffer): boolean {
  for (const type of PRIVATE_DER_TYPES) {
    try {
      createPrivateKey({ key: bytes, format: 'der', type });
      return true;
    } catch {
      // Not a private key of this type.
    }
  }
  return false;
}

/**
 * Whether a text is JSON that holds a private key as a JWK (with its private part, `d`): alone, in
 * a key set or anywhere deeper. JSON.parse hands each value, the deepest first, to the check; JSON
 * too deep for it throws, and is no JWK.
 */
function holdsPrivateJwk(text: string): boolean {
  let found = false;
  try {
    JSON.parse(text, (_key, value: unknown) => {
      try {
        createPrivateKey({ key: value as JsonWebKey, format: 'jwk' });
        found = true;
      } catch {
        // Not a private key as a JWK; what holds it is tried after it.
      }
      return value;
    });
  } catch {
    // Not JSON.
  }
  return found;
}

/**
 * Whether a text holds a private key: a PEM one, a DER one in base64 or base64url (alone, as a
 * part of the text like `h1:<key>`, or over several lines), or a JWK in JSON.
 */
export function holdsPrivateKey(text: string): boolean {
  if (PEM_PRIVATE_KEY.test(text) || holdsPrivateJwk(text)) return true;
  // The whole text and every part are tried as base64 (which takes base64url too, and skips line
  // breaks: a PEM's lines without its BEGIN line): a part that is no key fails to parse at once,
  // and two separators in a row only give an empty part, which is none.
  return [text, ...text.split(/[\s,:;]/)].some((part) =>
    isPrivateKeyDer(Buffer.from(part, 'base64')),
  );
}

/**
 * A rule for a service's config (`@beautinique/backend-config`): any text value that holds a
 * private key stops the process at boot, so a private key put in the live env by mistake is
 * caught (SR-097, D-399). It names the key, never the value.
 */
export function noPrivateKeysRule(): (
  config: Readonly<Record<string, unknown>>,
) => { key: string; message: string }[] {
  return (config) =>
    Object.entries(config)
      .filter(([, value]) => typeof value === 'string' && holdsPrivateKey(value))
      .map(([key]) => ({
        key,
        message: `${key} holds a private key: a live server keeps only public keys (SR-097, D-399).`,
      }));
}

/** The 32 raw bytes of an X25519 key's public half, from the public or the private key. */
export function rawPublicKey(key: KeyObject): Buffer {
  // The JWK of a private key has its public half (`x`) too.
  const { x } = key.export({ format: 'jwk' });
  return Buffer.from(String(x), 'base64url');
}

/** The AES-256-GCM key of one copy, from the shared secret and both public keys. */
export function sealKey(
  shared: Buffer,
  ephemeral: Buffer,
  recipient: Buffer,
  keyId: string,
): Buffer {
  const info = `beautinique seal ${SEAL_VERSION} ${keyId}`;
  const salt = Buffer.concat([ephemeral, recipient]);
  return Buffer.from(hkdfSync('sha256', shared, salt, info, SEAL_KEY_BYTES));
}

interface PublicHalf {
  key: KeyObject;
  raw: Buffer;
}

const publicHalves = new WeakMap<SealingKey, PublicHalf>();

/** The public key a service seals with, from its config. It never holds a private key. */
export class SealingKey {
  /** The config key it came from, for messages. */
  readonly name: string;
  /** Its id, in every copy it seals, to know which private key opens it. */
  readonly id: string;

  constructor(name: string, id: string, key: KeyObject) {
    if (key.type !== 'public' || key.asymmetricKeyType !== 'x25519') {
      throw new RangeError(`${name}: the key ${id} is not an X25519 public key.`);
    }
    this.name = name;
    this.id = id;
    publicHalves.set(this, { key, raw: rawPublicKey(key) });
    Object.freeze(this);
  }

  toJSON(): { name: string; id: string } {
    return { name: this.name, id: this.id };
  }

  [inspect.custom](): string {
    return `SealingKey(${this.name}: ${this.id})`;
  }
}

/**
 * The sealing key from its config text, `<id>:<public key>`, the key in DER (SPKI) and base64url,
 * as `generateSealingKeyPair` of the break-glass entry gives it. A private key is refused (the
 * process does not start), and so is anything else wrong; the message never has the value.
 */
export function parseSealingKey(text: unknown, name: string): SealingKey {
  if (typeof text !== 'string' || text === '') throw new RangeError(`${name} is empty.`);
  if (holdsPrivateKey(text)) {
    throw new RangeError(
      `${name} holds a private key: a live server keeps only the public key (SR-097, D-399).`,
    );
  }
  const colon = text.indexOf(':');
  if (colon < 1) throw new RangeError(`${name} is not <id>:<public key>.`);
  const id = text.slice(0, colon);
  if (!KEY_ID.test(id)) {
    throw new RangeError(`${name} has a key id that is not small letters and digits, up to 16.`);
  }
  const der = fromBase64url(text.slice(colon + 1));
  if (der === undefined) throw new RangeError(`${name}: the key ${id} is not in base64url.`);
  let key: KeyObject;
  try {
    key = createPublicKey({ key: der, format: 'der', type: 'spki' });
  } catch {
    throw new RangeError(`${name}: the key ${id} is not a public key.`);
  }
  return new SealingKey(name, id, key);
}

/** The schema of the sealing key in a service's config: `IDENTITY_HOLD_KEY: sealingKeySchema('IDENTITY_HOLD_KEY')`. */
export function sealingKeySchema(name: string) {
  return string(`${name} is required.`).transform((text, ctx) => {
    try {
      return parseSealingKey(text, name);
    } catch (error) {
      // parseSealingKey throws only its own RangeError, whose message names the key and no value.
      ctx.addIssue({ code: 'custom', message: (error as RangeError).message });
      return NEVER;
    }
  });
}

/**
 * Whether JSON keeps a value as it is, after its own `toJSON` (a date gives its ISO text, an
 * ObjectId its hex): text, a finite number, true or false, null, an array or a plain object, and
 * `undefined` for a field of an object, which is left out (the record did not have it). A Map, a
 * Set, a class's object, a function, NaN or an `undefined` in an array would come back otherwise,
 * or not at all: a held copy refuses them, so it holds all it was given (SR-097).
 */
function keptByJson(value: unknown, inArray: boolean): boolean {
  if (value === undefined) return !inArray;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'object') {
    return value === null || Array.isArray(value) || isPlainObject(value);
  }
  // What is left: text and true or false are kept; a BigInt, a function and a symbol are not.
  return typeof value === 'string' || typeof value === 'boolean';
}

/** An object of fields: made by `{}` or JSON, not by a class (a Map, a Date, an Error). */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  // A text's or a number's prototype is its wrapper's (String.prototype), never one of these two.
  if (value === null || value === undefined) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export interface SealerOptions {
  service: string;
  /** The service's `hold` key, from its config. */
  key: SealingKey;
}

export interface Sealer {
  readonly service: string;
  /** The id of the key it seals with. */
  readonly keyId: string;
  /**
   * `s1.<keyId>.<ephemeral key>.<iv>.<ciphertext>.<tag>`: the fields taken out of a record, as
   * JSON, sealed. Two copies of the same fields never look alike.
   */
  seal(fields: Readonly<Record<string, unknown>>, place: RecordPlace): string;
}

/** The sealing of held copies of one service, with its public `hold` key. It cannot open them. */
export function createSealer({ service, key }: SealerOptions): Sealer {
  checkService(service);
  const half = publicHalves.get(key);
  if (half === undefined)
    throw new RangeError('The key must be a sealing key from parseSealingKey.');

  return Object.freeze({
    service,
    keyId: key.id,
    seal(fields: Readonly<Record<string, unknown>>, place: RecordPlace) {
      const context = recordContext(service, place);
      // Checked as what it is at run time: a caller in plain JavaScript may give anything.
      const given: unknown = fields;
      if (!isPlainObject(given) || Object.keys(given).length === 0) {
        throw new RangeError(
          `The held copy of ${context} must be an object of the fields taken out.`,
        );
      }
      // The field JSON would not keep as it is, when there is one.
      let lost: string | undefined;
      // JSON.stringify hands the whole object first: after its own `toJSON`, it must still be one.
      let whole = true;
      let json: string;
      try {
        json = JSON.stringify(fields, function keep(this: unknown, field: string, value: unknown) {
          const first = whole;
          whole = false;
          if (first ? isPlainObject(value) : keptByJson(value, Array.isArray(this))) return value;
          if (!first) lost = field;
          throw new RangeError(field);
        });
      } catch {
        throw new RangeError(
          lost === undefined
            ? `The held copy of ${context} is not JSON.`
            : `The held copy of ${context} has a value JSON would change or leave out, at "${lost}".`,
        );
      }
      const bytes = Buffer.from(json);
      if (bytes.length > MAX_HELD_BYTES) {
        throw new RangeError(`The held copy of ${context} is more than 1 MB.`);
      }
      const ephemeral = generateKeyPairSync('x25519');
      const ephemeralRaw = rawPublicKey(ephemeral.publicKey);
      const shared = diffieHellman({ privateKey: ephemeral.privateKey, publicKey: half.key });
      const aesKey = sealKey(shared, ephemeralRaw, half.raw, key.id);
      shared.fill(0);
      const iv = randomBytes(SEAL_IV_BYTES);
      // GCM's tag is 16 bytes (SEAL_TAG_BYTES) unless asked otherwise.
      const cipher = createCipheriv('aes-256-gcm', aesKey, iv);
      cipher.setAAD(Buffer.from(context));
      const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
      aesKey.fill(0);
      return [
        SEAL_VERSION,
        key.id,
        toBase64url(ephemeralRaw),
        toBase64url(iv),
        toBase64url(ciphertext),
        toBase64url(cipher.getAuthTag()),
      ].join('.');
    },
  });
}
