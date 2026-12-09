import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { inspect } from 'node:util';

import { defineConfig, parseConfig } from '@beautinique/backend-config';
import { describe, expect, it } from 'vitest';
import { string } from 'zod';

import {
  generateSealingKeyPair,
  OpeningKey,
  openSealed,
  parseOpeningKey,
} from '../src/break-glass.ts';
import { CryptoError } from '../src/errors.ts';
import * as mainEntry from '../src/index.ts';
import {
  createSealer,
  holdsPrivateKey,
  MAX_HELD_BYTES,
  noPrivateKeysRule,
  parseSealingKey,
  SealingKey,
  sealingKeySchema,
} from '../src/sealing.ts';
import { isZero, wipedBy } from './utils/wipes.ts';

const NAME = 'IDENTITY_HOLD_KEY';
const user = { collection: 'users', recordId: '6747a1b2c3d4e5f601234567' };
const fields = {
  name: 'Asha Verma',
  phone: '+919876543210',
  consents: [{ kind: 'marketing', at: '2026-11-01' }],
};

// The laptop's test key pair (SR-097: "round trip with the laptop's test key").
// Built in each test that uses them, not while the file is collected: a change that makes the
// building throw then fails that test (docs/LESSONS.md §6).
const fixtures = () => {
  const pair = generateSealingKeyPair('h1');
  const sealer = createSealer({ service: 'identity', key: parseSealingKey(pair.publicKey, NAME) });
  const opening = parseOpeningKey(pair.privateKey);
  return { pair, sealer, opening };
};
const openAt = { service: 'identity', ...user };

/** A copy with one base64url character of one part changed. */
function changed(sealed: string, part: number, at = 0): string {
  const parts = sealed.split('.');
  const text = parts[part] as string;
  parts[part] = text.slice(0, at) + (text[at] === 'A' ? 'B' : 'A') + text.slice(at + 1);
  return parts.join('.');
}

describe('the sealed copy of held data (docs/ARCHITECTURE.md §10.3 rule 4, SR-097, D-399)', () => {
  it('SR-097: a copy sealed with the public key opens with the test private key, as it was', () => {
    const { sealer, opening } = fixtures();
    const sealed = sealer.seal(fields, user);

    expect(sealed).toMatch(
      /^s1\.h1\.[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$/,
    );
    expect(openSealed(sealed, opening, openAt)).toEqual(fields);
    expect(sealer.keyId).toBe('h1');
    expect(sealer.service).toBe('identity');
  });

  it('SR-097: a copy sealed by an earlier build still opens: the key derivation and the associated data stay', () => {
    // A test key pair from a fixed seed (PKCS#8 of X25519), and a copy it sealed on 2026-11-30.
    const seedDer = Buffer.concat([
      Buffer.from('302e020100300506032b656e04220420', 'hex'),
      Buffer.alloc(32, 7),
    ]);
    const earlierCopy =
      's1.h1.UUCXng-w4LIFxXLnFahIcxc6VqCrYDCptrkhlUJdhFM.gSPTXWpWjUy60QKX.' +
      '_7Ps_5CURnFEBwmhetjuWQgmC3ZPWJ1JLRQDy5-2c3nCpAsvgOF_BIPONP4X.ZTBQyBquXBSHgrfY7RekRA';

    expect(
      openSealed(earlierCopy, parseOpeningKey(`h1:${seedDer.toString('base64url')}`), openAt),
    ).toEqual({ name: 'Asha Verma', phone: '+919876543210' });
  });

  it('SR-097: the shared secret and the AES key of a copy are wiped after sealing and after opening', () => {
    const { sealer, opening } = fixtures();
    let sealed = '';
    const wipedBySeal = wipedBy(() => {
      sealed = sealer.seal(fields, user);
    });
    const wipedByOpen = wipedBy(() => openSealed(sealed, opening, openAt));

    for (const wiped of [wipedBySeal, wipedByOpen]) {
      expect(wiped).toHaveLength(2);
      for (const secret of wiped) {
        expect(secret).toHaveLength(32);
        expect(isZero(secret)).toBe(true);
      }
    }
  });

  it('SR-097: the copy has none of the data in the clear, and two copies of the same data differ', () => {
    const { sealer } = fixtures();
    const first = sealer.seal(fields, user);
    const second = sealer.seal(fields, user);

    expect(first).not.toBe(second);
    expect(first.split('.')[2]).not.toBe(second.split('.')[2]);
    for (const text of ['Asha', 'Verma', '9876543210', 'marketing']) {
      expect(first).not.toContain(text);
      expect(first).not.toContain(Buffer.from(text).toString('base64url').slice(0, 5));
    }
  });

  it('SR-097: the service cannot open a copy: its entry has no way to, and its sealer only seals', () => {
    const { pair, sealer } = fixtures();
    const exported = Object.keys(mainEntry);

    expect(exported).not.toContain('openSealed');
    expect(exported).not.toContain('parseOpeningKey');
    expect(exported).not.toContain('generateSealingKeyPair');
    expect(Object.keys(sealer).sort()).toEqual(['keyId', 'seal', 'service']);
    // Its config key is public: SPKI, and the private key does not come out of it.
    const key = parseSealingKey(pair.publicKey, NAME);
    expect(JSON.stringify(key)).toBe(`{"name":"${NAME}","id":"h1"}`);
    expect(inspect(key)).toBe(`SealingKey(${NAME}: h1)`);
  });

  it('SR-097: a private key in the live config stops the boot, by its key name and without the value', () => {
    const { pair } = fixtures();
    const config = defineConfig({
      service: 'identity',
      keys: { [NAME]: sealingKeySchema(NAME) },
      rules: [noPrivateKeysRule()],
    });

    expect(parseConfig(config, { [NAME]: pair.publicKey }, 'file')[NAME]).toBeInstanceOf(
      SealingKey,
    );
    try {
      parseConfig(config, { [NAME]: pair.privateKey }, 'file');
      expect.unreachable();
    } catch (error) {
      expect(String(error)).toContain(
        `${NAME} holds a private key: a live server keeps only the public key (SR-097, D-399).`,
      );
      expect(String(error)).not.toContain(pair.privateKey.slice(3, 30));
    }
  });

  it('SR-097: a private key in any other text key of the config stops the boot too', () => {
    const { pair } = fixtures();
    const OTHER = 'IDENTITY_SIGNING_SECRET';
    const config = defineConfig({
      service: 'identity',
      keys: { [OTHER]: string(`${OTHER} is required.`) },
      rules: [noPrivateKeysRule()],
    });
    const pem = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({
      format: 'pem',
      type: 'pkcs8',
    });
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
      format: 'der',
      type: 'pkcs1',
    });
    const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({
      format: 'der',
      type: 'sec1',
    });
    // A PEM as its file holds it ends with a line break, which stops the boot before any rule.
    expect(() => parseConfig(config, { [OTHER]: String(pem) }, 'file')).toThrow(
      `${OTHER} has a space or a line break at its start or end`,
    );
    const holding = [
      pair.privateKey,
      pair.privateKey.slice(3),
      String(pem).trim(),
      rsa.toString('base64'),
      `x:${ec.toString('base64url')}`,
    ];
    for (const value of holding) {
      expect(() => parseConfig(config, { [OTHER]: value }, 'file')).toThrow(
        `${OTHER} holds a private key: a live server keeps only public keys (SR-097, D-399).`,
      );
    }
    const notKeys = [
      pair.publicKey,
      'a plain secret of 40 characters or more....',
      'short',
      randomBytes(48).toString('base64url'),
    ];
    for (const value of notKeys) {
      expect(holdsPrivateKey(value)).toBe(false);
      expect(parseConfig(config, { [OTHER]: value }, 'file')[OTHER]).toBe(value);
    }
    expect(
      noPrivateKeysRule()({ [OTHER]: 42, [NAME]: parseSealingKey(pair.publicKey, NAME) }),
    ).toEqual([]);
  });

  it('a sealing key that is not an X25519 public key in <id>:<base64url> is refused, never with the value', () => {
    const { pair } = fixtures();
    const rsaPublic = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({
      format: 'der',
      type: 'spki',
    });
    const cases: [unknown, string][] = [
      ['', `${NAME} is empty.`],
      [undefined, `${NAME} is empty.`],
      [pair.publicKey.slice(3), `${NAME} is not <id>:<public key>.`],
      [
        `H1${pair.publicKey.slice(2)}`,
        `${NAME} has a key id that is not small letters and digits, up to 16.`,
      ],
      [`${pair.publicKey}=`, `${NAME}: the key h1 is not in base64url.`],
      ['h1:AAAA', `${NAME}: the key h1 is not a public key.`],
      [`h1:${rsaPublic.toString('base64url')}`, `${NAME}: the key h1 is not an X25519 public key.`],
    ];
    for (const [text, message] of cases) {
      expect(() => parseSealingKey(text, NAME)).toThrow(new RangeError(message));
    }
    expect(sealingKeySchema(NAME).safeParse(1).error?.issues[0]?.message).toBe(
      `${NAME} is required.`,
    );
    expect(sealingKeySchema(NAME).safeParse('h1:AAAA').error?.issues[0]).toMatchObject({
      code: 'custom',
      message: `${NAME}: the key h1 is not a public key.`,
    });
    const fake = { name: NAME, id: 'h1' } as unknown as SealingKey;
    expect(() => createSealer({ service: 'identity', key: fake })).toThrow(
      'The key must be a sealing key from parseSealingKey.',
    );
    const key = parseSealingKey(pair.publicKey, NAME);
    expect(() => createSealer({ service: 'Identity', key })).toThrow(
      new RangeError('The service is small letters and digits, starting with a letter, up to 32.'),
    );
  });

  it('a sealing key is only the public half of X25519, frozen, and its id may be one letter', () => {
    const x25519 = generateKeyPairSync('x25519');
    expect(() => new SealingKey(NAME, 'h1', x25519.privateKey)).toThrow(
      new RangeError(`${NAME}: the key h1 is not an X25519 public key.`),
    );
    const key = new SealingKey(NAME, 'h1', x25519.publicKey);
    expect(Object.isFrozen(key)).toBe(true);

    const short = generateSealingKeyPair('a');
    const sealed = createSealer({
      service: 'identity',
      key: parseSealingKey(short.publicKey, NAME),
    }).seal(fields, user);
    expect(sealed.startsWith('s1.a.')).toBe(true);
    expect(openSealed(sealed, parseOpeningKey(short.privateKey), openAt)).toEqual(fields);
  });

  it('SR-097: a private key is found as PEM of any kind, or as DER between other text', () => {
    const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
    const sec1 = ec.export({ format: 'pem', type: 'sec1' }).toString();
    const pkcs8 = ec.export({ format: 'der', type: 'pkcs8' }).toString('base64');

    expect(sec1).toContain('-----BEGIN EC PRIVATE KEY-----');
    expect(holdsPrivateKey(sec1)).toBe(true);
    expect(holdsPrivateKey(`h1:${pkcs8}`)).toBe(true);
    expect(holdsPrivateKey(`note ;; ${pkcs8}, more`)).toBe(true);
    expect(holdsPrivateKey('mongodb://127.0.0.1:27017/identity, a note; more')).toBe(false);
  });

  it('SR-097: a private key is found as DER over several lines, and as a JWK alone, in a key set or deeper', () => {
    const x25519 = generateKeyPairSync('x25519');
    const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const lines = (
      ec.privateKey
        .export({ format: 'der', type: 'pkcs8' })
        .toString('base64')
        .match(/.{1,64}/g) ?? []
    ).join('\n');
    const privateJwk = x25519.privateKey.export({ format: 'jwk' });
    const publicJwk = x25519.publicKey.export({ format: 'jwk' });

    // A PEM's lines without its BEGIN line: no line alone is a key.
    expect(lines.split('\n').length).toBeGreaterThan(1);
    expect(holdsPrivateKey(lines)).toBe(true);
    const holding = [
      privateJwk,
      ec.privateKey.export({ format: 'jwk' }),
      { keys: [publicJwk, privateJwk] },
      { a: { b: [1, null, 'text', privateJwk] }, c: 'after' },
    ];
    for (const json of holding) expect(holdsPrivateKey(JSON.stringify(json))).toBe(true);
    const notHolding = [
      publicJwk,
      { keys: [publicJwk] },
      { kty: 'oct', k: randomBytes(32).toString('base64url') },
      { a: null, b: 'text', c: [1, 2] },
      42,
      'text',
    ];
    for (const json of notHolding) expect(holdsPrivateKey(JSON.stringify(json))).toBe(false);
    expect(holdsPrivateKey('{"kty":"OKP"')).toBe(false);

    const OTHER = 'IDENTITY_PUSH_KEY';
    expect(noPrivateKeysRule()({ [OTHER]: JSON.stringify(privateJwk) })).toEqual([
      {
        key: OTHER,
        message: `${OTHER} holds a private key: a live server keeps only public keys (SR-097, D-399).`,
      },
    ]);
  });

  it('SR-097: a copy that was changed, is of another record or service, or meets another key does not open', () => {
    const { sealer, opening } = fixtures();
    const sealed = sealer.seal(fields, user);
    for (const part of [2, 3, 4, 5]) {
      expect(() => openSealed(changed(sealed, part), opening, openAt)).toThrow(CryptoError);
    }
    expect(() =>
      openSealed(sealed, opening, { ...openAt, recordId: '6747a1b2c3d4e5f601234568' }),
    ).toThrow(
      new CryptoError(
        'Could not open the held copy of identity.users:6747a1b2c3d4e5f601234568: it was changed, or is of another record.',
      ),
    );
    expect(() => openSealed(sealed, opening, { ...openAt, collection: 'devices' })).toThrow(
      CryptoError,
    );
    expect(() => openSealed(sealed, opening, { ...openAt, service: 'commerce' })).toThrow(
      CryptoError,
    );

    const otherPair = generateSealingKeyPair('h1');
    expect(() => openSealed(sealed, parseOpeningKey(otherPair.privateKey), openAt)).toThrow(
      CryptoError,
    );
    const h2 = parseOpeningKey(generateSealingKeyPair('h2').privateKey);
    expect(() => openSealed(sealed, h2, openAt)).toThrow(
      new CryptoError(
        'The held copy of identity.users:6747a1b2c3d4e5f601234567 is sealed with the key h1, not h2.',
      ),
    );
  });

  it('what is not a sealed copy is refused as one', () => {
    const { sealer, opening } = fixtures();
    const sealed = sealer.seal(fields, user);
    const parts = sealed.split('.');
    const notCopies = [
      'plain text',
      sealed.replace('s1.', 's2.'),
      [parts[0], 'H1', ...parts.slice(2)].join('.'),
      [...parts.slice(0, 2), 'AAAA', ...parts.slice(3)].join('.'),
      [...parts.slice(0, 3), 'AAAA', ...parts.slice(4)].join('.'),
      [...parts.slice(0, 5), 'AAAA'].join('.'),
      [...parts.slice(0, 4), 'A=', parts[5]].join('.'),
      // A part that is not base64url at all, in each of the parts of a fixed length.
      [...parts.slice(0, 2), 'A=', ...parts.slice(3)].join('.'),
      [...parts.slice(0, 3), 'A=', ...parts.slice(4)].join('.'),
      [...parts.slice(0, 5), 'A='].join('.'),
      `${sealed}.x`,
      7,
    ];
    for (const copy of notCopies) {
      expect(() => openSealed(copy as string, opening, openAt)).toThrow(
        new CryptoError(
          'The held copy of identity.users:6747a1b2c3d4e5f601234567 is not a sealed copy.',
        ),
      );
    }
  });

  it('a held copy is an object of fields, as JSON, up to 1 MB', () => {
    const { sealer, opening } = fixtures();
    const refused = `The held copy of identity.users:${user.recordId} must be an object of the fields taken out.`;
    class Fields {
      name = 'Asha';
    }
    const notFields = [null, undefined, 'Asha', 7, ['Asha'], {}, new Map([['name', 'Asha']])];
    for (const given of [...notFields, new Fields(), new Date()]) {
      expect(() => sealer.seal(given as Record<string, unknown>, user)).toThrow(
        new RangeError(refused),
      );
    }
    // An object made without a prototype is an object of fields too.
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, { name: 'Asha' });
    expect(openSealed(sealer.seal(bare, user), opening, openAt)).toEqual({ name: 'Asha' });

    const notJson = new RangeError(`The held copy of identity.users:${user.recordId} is not JSON.`);
    const circular: Record<string, unknown> = { name: 'Asha' };
    circular['self'] = circular;
    const notJsonCopies = [
      circular,
      { name: { toJSON: () => JSON.parse('{') as unknown } },
      // Its own toJSON makes the whole copy something else than an object of fields.
      { name: 'Asha', toJSON: () => undefined },
      { name: 'Asha', toJSON: () => 'Asha' },
    ];
    for (const copy of notJsonCopies) expect(() => sealer.seal(copy, user)).toThrow(notJson);
    const big = { notes: 'a'.repeat(MAX_HELD_BYTES) };
    expect(() => sealer.seal(big, user)).toThrow(
      new RangeError(`The held copy of identity.users:${user.recordId} is more than 1 MB.`),
    );
    const largest = { n: 'a'.repeat(MAX_HELD_BYTES - '{"n":""}'.length) };
    expect(openSealed(sealer.seal(largest, user), opening, openAt)).toEqual(largest);
    expect(() => sealer.seal(fields, { collection: 'users', recordId: 'a.b' })).toThrow(RangeError);
  });

  it('SR-097: a held copy holds all it was given: what JSON would change or leave out is refused, by its field', () => {
    const { sealer } = fixtures();
    const lostAt = (field: string) =>
      new RangeError(
        `The held copy of identity.users:${user.recordId} has a value JSON would change or leave out, at "${field}".`,
      );
    const cases: [Record<string, unknown>, string][] = [
      [{ prefs: new Map([['lang', 'en']]) }, 'prefs'],
      [{ tags: new Set(['a']) }, 'tags'],
      [{ error: new Error('Asha') }, 'error'],
      [{ pattern: /Asha/ }, 'pattern'],
      [{ amount: 10n }, 'amount'],
      [{ score: Number.NaN }, 'score'],
      [{ limit: Number.POSITIVE_INFINITY }, 'limit'],
      [{ greet: () => 'Asha' }, 'greet'],
      [{ mark: Symbol('Asha') }, 'mark'],
      // In an array, JSON writes null for undefined and for a hole.
      [{ phones: ['+919876543210', undefined] }, '1'],
      // eslint-disable-next-line no-sparse-arrays -- the hole is what is tested.
      [{ phones: ['+919876543210', , '+919876543211'] }, '1'],
      [{ addresses: [{ name: 'Asha', at: new Map() }] }, 'at'],
    ];
    for (const [copy, field] of cases) {
      expect(() => sealer.seal(copy, user)).toThrow(lostAt(field));
      try {
        sealer.seal(copy, user);
      } catch (error) {
        expect(String(error)).not.toContain('Asha');
      }
    }
  });

  it('SR-097: what JSON keeps comes back as it went in; a date as its ISO text, and a field given as undefined is left out', () => {
    const { sealer, opening } = fixtures();
    const copy = {
      name: 'Asha Verma',
      count: 0,
      verified: true,
      middleName: null,
      phones: ['+919876543210', null, 7],
      address: { city: 'Pune', lines: [{ text: 'Flat 4' }] },
      gstin: undefined,
      erasedAt: new Date('2026-11-27T06:00:00.000Z'),
    };
    expect(openSealed(sealer.seal(copy, user), opening, openAt)).toStrictEqual({
      name: 'Asha Verma',
      count: 0,
      verified: true,
      middleName: null,
      phones: ['+919876543210', null, 7],
      address: { city: 'Pune', lines: [{ text: 'Flat 4' }] },
      erasedAt: '2026-11-27T06:00:00.000Z',
    });
  });
});

describe('the break-glass keys', () => {
  it('generateSealingKeyPair gives a public key the config takes and a private key that opens its copies', () => {
    const made = generateSealingKeyPair('h7');
    expect(made.publicKey).toMatch(/^h7:[A-Za-z0-9_-]+$/);
    expect(made.privateKey).toMatch(/^h7:[A-Za-z0-9_-]+$/);
    expect(holdsPrivateKey(made.privateKey)).toBe(true);
    expect(holdsPrivateKey(made.publicKey)).toBe(false);
    expect(() => generateSealingKeyPair('H7')).toThrow(
      new RangeError('A key id is small letters and digits, up to 16.'),
    );
  });

  it('an opening key is logged by its id only, and anything else as an opening key is refused', () => {
    const { pair, sealer, opening } = fixtures();
    expect(JSON.stringify(opening)).toBe('{"id":"h1"}');
    expect(inspect(opening)).toBe('OpeningKey(h1)');
    const cases: [unknown, string][] = [
      ['', 'The opening key is empty.'],
      [3, 'The opening key is empty.'],
      [pair.privateKey.slice(3), 'The opening key is not <id>:<private key>.'],
      [
        `H1${pair.privateKey.slice(2)}`,
        'The opening key has an id that is not small letters and digits, up to 16.',
      ],
      [`${pair.privateKey}=`, 'The opening key h1 is not in base64url.'],
      [pair.publicKey, 'The opening key h1 is not a private key.'],
    ];
    for (const [text, message] of cases) {
      expect(() => parseOpeningKey(text)).toThrow(new RangeError(message));
    }
    const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({
      format: 'der',
      type: 'pkcs8',
    });
    expect(() => parseOpeningKey(`h1:${ec.toString('base64url')}`)).toThrow(
      new RangeError('The opening key h1 is not an X25519 private key.'),
    );
    const fake = { id: 'h1' } as unknown as OpeningKey;
    expect(() => openSealed(sealer.seal(fields, user), fake, openAt)).toThrow(
      'The key must be an opening key from parseOpeningKey.',
    );
  });

  it('an opening key is only the private half of X25519, frozen, and its id may be one letter', () => {
    const { opening } = fixtures();
    const x25519 = generateKeyPairSync('x25519');
    expect(() => new OpeningKey('h1', x25519.publicKey)).toThrow(
      new RangeError('The opening key h1 is not an X25519 private key.'),
    );
    expect(Object.isFrozen(opening)).toBe(true);
    expect(parseOpeningKey(generateSealingKeyPair('a').privateKey).id).toBe('a');
  });
});
