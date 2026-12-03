import { createDecipheriv, createECDH, createHmac, createPublicKey, verify } from 'node:crypto';

import { describe, expect, test } from 'vitest';

import {
  encryptPayload,
  generateVapidKeys,
  MAX_PLAINTEXT_BYTES,
  RECORD_SIZE,
  vapidAuthorization,
  vapidKeysProblem,
  vapidSigningKey,
} from '../src/push/webpush.ts';

const b64 = (value: string): Buffer => Buffer.from(value, 'base64url');

// RFC 8291 §5 (Appendix A): its own example, end to end.
const RFC = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  // The RFC's published example value, not a secret: the secret scan is told so on its line.
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg', // gitleaks:allow
  header:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  ciphertext: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
};

const hmac = (key: Uint8Array, ...data: Uint8Array[]) => {
  const mac = createHmac('sha256', key);
  for (const part of data) mac.update(part);
  return mac.digest();
};

/** What a browser does with a message (RFC 8291 §3.4): the test's own decryption. */
function decrypt(body: Buffer, uaPrivate: Buffer, authSecret: Buffer): Buffer {
  const salt = body.subarray(0, 16);
  const idLength = body.readUInt8(20);
  const asPublic = body.subarray(21, 21 + idLength);
  const record = body.subarray(21 + idLength);
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(uaPrivate);
  const uaPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(asPublic);
  const ikm = hmac(
    hmac(authSecret, secret),
    Buffer.from('WebPush: info\0'),
    uaPublic,
    asPublic,
    Buffer.of(1),
  );
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(record.subarray(record.length - 16));
  const padded = Buffer.concat([
    decipher.update(record.subarray(0, record.length - 16)),
    decipher.final(),
  ]);
  expect(padded.at(-1)).toBe(2);
  return padded.subarray(0, padded.length - 1);
}

describe('the push message encryption (RFC 8291, RFC 8188; D-482 rule 7)', () => {
  test("RFC 8291's own example gives its body byte for byte", () => {
    const body = encryptPayload({
      plaintext: b64(RFC.plaintext),
      uaPublic: b64(RFC.uaPublic),
      authSecret: b64(RFC.authSecret),
      asPrivate: b64(RFC.asPrivate),
      salt: b64(RFC.salt),
    });
    expect(body.toString('base64url')).toBe(
      Buffer.concat([b64(RFC.header), b64(RFC.ciphertext)]).toString('base64url'),
    );
    expect(body.readUInt32BE(16)).toBe(RECORD_SIZE);
  });

  test('a message with a new key and salt each time is read back by the browser', () => {
    const browser = createECDH('prime256v1');
    browser.generateKeys();
    const authSecret = Buffer.from('0123456789abcdef');
    const plaintext = Buffer.from(JSON.stringify({ severity: 2, title: 'Beautinique Master' }));
    const first = encryptPayload({ plaintext, uaPublic: browser.getPublicKey(), authSecret });
    const second = encryptPayload({ plaintext, uaPublic: browser.getPublicKey(), authSecret });
    expect(first.equals(second)).toBe(false);
    expect(decrypt(first, browser.getPrivateKey(), authSecret).toString()).toBe(
      plaintext.toString(),
    );
  });

  test("the test's own decryption reads RFC 8291's example, so it checks what a browser would", () => {
    const body = Buffer.concat([b64(RFC.header), b64(RFC.ciphertext)]);
    expect(decrypt(body, b64(RFC.uaPrivate), b64(RFC.authSecret)).toString()).toBe(
      'When I grow up, I want to be a watermelon',
    );
  });

  test('a message too long for one record of a 4096-byte body is refused', () => {
    const browser = createECDH('prime256v1');
    browser.generateKeys();
    const input = { uaPublic: browser.getPublicKey(), authSecret: Buffer.alloc(16, 1) };
    expect(encryptPayload({ ...input, plaintext: Buffer.alloc(MAX_PLAINTEXT_BYTES) })).toHaveLength(
      4096,
    );
    expect(() =>
      encryptPayload({ ...input, plaintext: Buffer.alloc(MAX_PLAINTEXT_BYTES + 1) }),
    ).toThrow(RangeError);
  });
});

describe('the VAPID keys and signature (RFC 8292)', () => {
  test('a new pair is a pair; a pair that does not match or has the wrong shape is named, never its value', () => {
    const keys = generateVapidKeys();
    expect(vapidKeysProblem(keys)).toBeUndefined();
    const other = generateVapidKeys();
    const mixed = vapidKeysProblem({ publicKey: keys.publicKey, privateKey: other.privateKey });
    expect(mixed).toBe('is not the pair of the public key');
    expect(vapidKeysProblem({ ...keys, publicKey: 'fake-vapid-public' })).toMatch(/public key/);
    expect(vapidKeysProblem({ ...keys, privateKey: 'short' })).toMatch(/private key/);
    for (const problem of [mixed, vapidKeysProblem({ ...keys, privateKey: 'short' })]) {
      expect(problem).not.toContain(keys.privateKey);
      expect(problem).not.toContain(other.privateKey);
    }
  });

  test("the token is for the push service's origin, for 12 hours, signed ES256 with the public key's pair", () => {
    const keys = generateVapidKeys();
    const now = new Date('2026-12-03T06:00:00.000Z');
    const header = vapidAuthorization({
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc:def',
      keys,
      signingKey: vapidSigningKey(keys),
      subject: 'https://master.beautinique.test',
      now,
    });
    const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
    expect(match).not.toBeNull();
    const [, head = '', claims = '', signature = '', publicKey = ''] = match ?? [];
    expect(publicKey).toBe(keys.publicKey);
    expect(JSON.parse(b64(head).toString())).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(JSON.parse(b64(claims).toString())).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: now.getTime() / 1000 + 12 * 3600,
      sub: 'https://master.beautinique.test',
    });
    const point = b64(keys.publicKey);
    const verifier = createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: point.subarray(1, 33).toString('base64url'),
        y: point.subarray(33, 65).toString('base64url'),
      },
      format: 'jwk',
    });
    expect(b64(signature)).toHaveLength(64);
    expect(
      verify(
        'sha256',
        Buffer.from(`${head}.${claims}`),
        { key: verifier, dsaEncoding: 'ieee-p1363' },
        b64(signature),
      ),
    ).toBe(true);
  });
});
