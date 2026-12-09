import { describe, expect, it } from 'vitest';

import {
  decodeBase32,
  encodeBase32,
  newTotpSecret,
  TOTP_DIGITS,
  TOTP_PERIOD_SECONDS,
  TOTP_SECRET_BYTES,
  totpCode,
  totpStep,
  totpUri,
  verifyTotp,
} from '../src/totp.ts';

// The secret of the RFCs' own test vectors: the ASCII text "12345678901234567890".
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const ASCII = (text: string) => new Uint8Array(Buffer.from(text, 'ascii'));
const STEP_MS = 30_000;
// A moment in the middle of a step, far from 1970.
const NOW = 1_765_000_000_000 + 15_000;

describe('base32 (RFC 4648 §6, D-491)', () => {
  it('encodes the RFC 4648 §10 vectors, without padding', () => {
    expect(encodeBase32(ASCII(''))).toBe('');
    expect(encodeBase32(ASCII('f'))).toBe('MY');
    expect(encodeBase32(ASCII('fo'))).toBe('MZXQ');
    expect(encodeBase32(ASCII('foo'))).toBe('MZXW6');
    expect(encodeBase32(ASCII('foob'))).toBe('MZXW6YQ');
    expect(encodeBase32(ASCII('fooba'))).toBe('MZXW6YTB');
    expect(encodeBase32(ASCII('foobar'))).toBe('MZXW6YTBOI');
    expect(encodeBase32(ASCII('12345678901234567890'))).toBe(RFC_SECRET);
    expect(encodeBase32(new Uint8Array([255, 255, 255, 255, 255, 255]))).toBe('7777777774');
    const bytes = new Uint8Array(Array.from({ length: 37 }, (_, at) => (at * 89 + 7) % 256));
    expect([...decodeBase32(encodeBase32(bytes))]).toEqual([...bytes]);
  });

  it('decodes them back, the last bits of a short group left out', () => {
    expect([...decodeBase32('MY')]).toEqual([...ASCII('f')]);
    expect([...decodeBase32('MZXQ')]).toEqual([...ASCII('fo')]);
    expect([...decodeBase32('MZXW6')]).toEqual([...ASCII('foo')]);
    expect([...decodeBase32('MZXW6YQ')]).toEqual([...ASCII('foob')]);
    expect([...decodeBase32('MZXW6YTB')]).toEqual([...ASCII('fooba')]);
    expect([...decodeBase32('MZXW6YTBOI')]).toEqual([...ASCII('foobar')]);
    expect(Buffer.from(decodeBase32(RFC_SECRET)).toString('ascii')).toBe('12345678901234567890');
  });

  it('every byte value goes there and back', () => {
    const all = new Uint8Array(256).map((_, index) => index);
    expect([...decodeBase32(encodeBase32(all))]).toEqual([...all]);
    expect(encodeBase32(new Uint8Array([255, 255, 255, 255, 255]))).toBe('77777777');
    expect(encodeBase32(new Uint8Array([0, 0, 0, 0, 0]))).toBe('AAAAAAAA');
  });

  it('takes only capital letters and 2 to 7, with no padding: anything else is a RangeError', () => {
    for (const text of ['', 'my', 'MY=', 'MY1', 'M Y', 'MY8', 'MY-']) {
      expect(() => decodeBase32(text)).toThrow(RangeError);
    }
    expect(() => decodeBase32('mzxw6')).toThrow(
      'A base32 text is capital letters and the digits 2 to 7, no padding.',
    );
  });
});

describe('authenticator codes (RFC 6238, D-199, D-491)', () => {
  it('the settings are the ones every authenticator app reads', () => {
    expect(TOTP_DIGITS).toBe(6);
    expect(TOTP_PERIOD_SECONDS).toBe(30);
    expect(TOTP_SECRET_BYTES).toBe(20);
  });

  it('a step is the Unix seconds over 30, rounded down', () => {
    expect(totpStep(0)).toBe(0);
    expect(totpStep(29_999)).toBe(0);
    expect(totpStep(30_000)).toBe(1);
    expect(totpStep(59_000)).toBe(1);
    expect(totpStep(1_111_111_109_000)).toBe(37_037_036);
  });

  it('makes the codes of RFC 4226 appendix D, by counter', () => {
    const expected = [
      '755224',
      '287082',
      '359152',
      '969429',
      '338314',
      '254676',
      '287922',
      '162583',
      '399871',
      '520489',
    ];
    expect(expected.map((_, counter) => totpCode(RFC_SECRET, counter))).toEqual(expected);
  });

  it('makes the SHA1 codes of RFC 6238 appendix B, in their last six digits', () => {
    const vectors: [number, string][] = [
      [59, '287082'],
      [1_111_111_109, '081804'],
      [1_111_111_111, '050471'],
      [1_234_567_890, '005924'],
      [2_000_000_000, '279037'],
      [20_000_000_000, '353130'],
    ];
    for (const [seconds, code] of vectors) {
      expect(totpCode(RFC_SECRET, totpStep(seconds * 1_000))).toBe(code);
    }
  });

  it('reads the four bytes at the last offset too (RFC 4226 §5.3, offset 15)', () => {
    expect(totpCode(RFC_SECRET, 34)).toBe('749439');
  });

  it('a new secret is 20 random bytes, 32 base32 characters, a new one every time', () => {
    const one = newTotpSecret();
    const two = newTotpSecret();
    expect(one).toMatch(/^[A-Z2-7]{32}$/);
    expect(decodeBase32(one)).toHaveLength(20);
    expect(one).not.toBe(two);
  });
});

describe('a typed code (SR-011, D-491)', () => {
  // The RFC's T: whole 30-second steps since 1970 (no code of the package runs outside a test, RT-22).
  const step = Math.floor(NOW / STEP_MS);
  const codeAt = (at: number) => totpCode(RFC_SECRET, at);

  it('the code of now, of the step before and of the step after fit, and give their step', () => {
    expect(totpStep(NOW)).toBe(step);
    expect(verifyTotp(RFC_SECRET, codeAt(step), { now: NOW, after: -1 })).toBe(step);
    expect(verifyTotp(RFC_SECRET, codeAt(step - 1), { now: NOW, after: -1 })).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, codeAt(step + 1), { now: NOW, after: -1 })).toBe(step + 1);
  });

  it('two steps away is too far, before or after', () => {
    expect(verifyTotp(RFC_SECRET, codeAt(step - 2), { now: NOW, after: -1 })).toBeUndefined();
    expect(verifyTotp(RFC_SECRET, codeAt(step + 2), { now: NOW, after: -1 })).toBeUndefined();
  });

  it('a step already used, or one before it, never fits again: a code works once', () => {
    expect(verifyTotp(RFC_SECRET, codeAt(step), { now: NOW, after: step })).toBeUndefined();
    expect(verifyTotp(RFC_SECRET, codeAt(step - 1), { now: NOW, after: step })).toBeUndefined();
    expect(verifyTotp(RFC_SECRET, codeAt(step + 1), { now: NOW, after: step })).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, codeAt(step), { now: NOW, after: step - 1 })).toBe(step);
  });

  it('the step is counted from the moment given, not the clock', () => {
    const later = NOW + 10 * STEP_MS;
    expect(verifyTotp(RFC_SECRET, codeAt(step), { now: later, after: -1 })).toBeUndefined();
    expect(verifyTotp(RFC_SECRET, codeAt(step + 10), { now: later, after: -1 })).toBe(step + 10);
  });

  it('in the first step of 1970 there is no step before it', () => {
    expect(verifyTotp(RFC_SECRET, codeAt(0), { now: 0, after: -1 })).toBe(0);
    expect(verifyTotp(RFC_SECRET, codeAt(1), { now: 0, after: -1 })).toBe(1);
    expect(verifyTotp(RFC_SECRET, codeAt(1), { now: STEP_MS, after: -1 })).toBe(1);
    expect(verifyTotp(RFC_SECRET, codeAt(0), { now: STEP_MS, after: -1 })).toBe(0);
  });

  it('a wrong code, or anything that is not six digits, is undefined, never an error', () => {
    const right = codeAt(step);
    const wrong = String((Number(right) + 1) % 1_000_000).padStart(6, '0');
    for (const typed of [
      wrong,
      right.slice(1),
      `${right}0`,
      ` ${right.slice(1)}`,
      `${right.slice(0, 5)}a`,
      '',
      Number(right),
      null,
      undefined,
    ]) {
      expect(verifyTotp(RFC_SECRET, typed, { now: NOW, after: -1 })).toBeUndefined();
    }
  });

  it('a secret that is not base32 is a RangeError: it is the service’s own data', () => {
    expect(() => verifyTotp('not base32', '123456', { now: NOW, after: -1 })).toThrow(RangeError);
  });
});

describe('the QR code’s link (Key Uri Format, D-491)', () => {
  it('names the issuer and the account, and carries the secret and the settings', () => {
    expect(
      totpUri({ secret: RFC_SECRET, issuer: 'Beautinique', account: 'owner+master@example.com' }),
    ).toBe(
      'otpauth://totp/Beautinique:owner%2Bmaster%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Beautinique&algorithm=SHA1&digits=6&period=30',
    );
  });

  it('escapes an issuer with a space or a colon in the label and in the query', () => {
    expect(totpUri({ secret: 'MY', issuer: 'A B:C', account: 'x' })).toBe(
      'otpauth://totp/A%20B%3AC:x?secret=MY&issuer=A+B%3AC&algorithm=SHA1&digits=6&period=30',
    );
  });
});
