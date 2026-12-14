import type * as NodeCrypto from 'node:crypto';
import { createPublicKey, verify } from 'node:crypto';

import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  generateVapidKeys,
  vapidAuthorization,
  vapidKeysProblem,
  vapidSigningKey,
} from '../src/push/webpush.ts';

// `node:crypto` for this file only: the next private key an ECDH makes is the one queued here, and
// its `getPrivateKey()` gives the key without its leading zero bytes, as Node does. A key whose
// first byte is 0 (about 1 in 256) then comes back 31 bytes long: here it comes every time.
const ecdh = vi.hoisted(() => ({ next: [] as Buffer[], given: [] as Buffer[] }));
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof NodeCrypto>();
  return {
    ...actual,
    createECDH: (curve: string) => {
      const made = actual.createECDH(curve);
      const key = ecdh.next.shift();
      if (key === undefined) return made;
      return Object.assign(made, {
        generateKeys: () => {
          made.setPrivateKey(key);
          return made.getPublicKey();
        },
        getPrivateKey: () => {
          const given = key.subarray(key.findIndex((byte) => byte !== 0));
          ecdh.given.push(given);
          return given;
        },
      });
    },
  };
});

const withZeros = (zeros: number): Buffer =>
  Buffer.concat([Buffer.alloc(zeros), Buffer.alloc(32 - zeros, 0x5a)]);

describe('a VAPID private key with leading zero bytes keeps its 32 bytes (RFC 8292)', () => {
  afterEach(() => {
    ecdh.next.length = 0;
    ecdh.given.length = 0;
  });

  test.each([1, 2])(
    'with %i zero byte(s) first, the pair is 43 characters, a pair, and signs',
    (zeros) => {
      const key = withZeros(zeros);
      ecdh.next.push(key);
      const keys = generateVapidKeys();

      expect(ecdh.given).toHaveLength(1);
      expect(ecdh.given[0]).toHaveLength(32 - zeros);
      expect(keys.privateKey).toHaveLength(43);
      expect(Buffer.from(keys.privateKey, 'base64url')).toEqual(key);
      expect(vapidKeysProblem(keys)).toBeUndefined();

      const signingKey = vapidSigningKey(keys);
      expect(signingKey.export({ format: 'jwk' }).d).toBe(keys.privateKey);
      const header = vapidAuthorization({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc:def',
        keys,
        signingKey,
        subject: 'https://master.beautinique.test',
        now: new Date('2026-12-14T06:00:00.000Z'),
      });
      const [, signed = '', signature = ''] =
        /^vapid t=([^.]+\.[^.]+)\.([^,]+), k=/.exec(header) ?? [];
      const point = Buffer.from(keys.publicKey, 'base64url');
      const verifier = createPublicKey({
        key: {
          kty: 'EC',
          crv: 'P-256',
          x: point.subarray(1, 33).toString('base64url'),
          y: point.subarray(33, 65).toString('base64url'),
        },
        format: 'jwk',
      });
      expect(
        verify(
          'sha256',
          Buffer.from(signed),
          { key: verifier, dsaEncoding: 'ieee-p1363' },
          Buffer.from(signature, 'base64url'),
        ),
      ).toBe(true);
    },
  );

  test("a short key's pair mixed with another pair is named as not a pair, not by its shape", () => {
    ecdh.next.push(withZeros(1));
    const short = generateVapidKeys();
    const other = generateVapidKeys();
    expect(vapidKeysProblem({ publicKey: other.publicKey, privateKey: short.privateKey })).toBe(
      'is not the pair of the public key',
    );
  });
});
