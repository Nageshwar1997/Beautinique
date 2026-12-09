import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Authenticator app codes (D-199, D-491): TOTP of RFC 6238 over HOTP of RFC 4226, with the
// settings every authenticator app reads from its QR code: HMAC-SHA1, 6 digits, a 30-second step.
// The phone makes the same codes offline from the shared secret, so nothing is ever sent to it.

/** The digits of a code. */
export const TOTP_DIGITS = 6;
/** The seconds of one step: a code changes every 30 seconds. */
export const TOTP_PERIOD_SECONDS = 30;
/** 160 bits, the size RFC 4226 §4 asks of an HMAC-SHA1 secret. */
export const TOTP_SECRET_BYTES = 20;

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BASE32_TEXT = /^[A-Z2-7]+$/;
const CODE = /^\d{6}$/;
const PERIOD_MS = TOTP_PERIOD_SECONDS * 1_000;
const MODULO = 10 ** TOTP_DIGITS;

/** Bytes as RFC 4648 base32, capital letters, without padding: what authenticator apps take. */
export function encodeBase32(bytes: Uint8Array): string {
  let text = '';
  // The bits not written yet: 0 to 4 before a byte, so 8 to 12 with it. They are all the value
  // keeps, and each byte gives one character or two: no loop that could run on.
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xfff;
    bits += 8 - 5;
    text += BASE32.charAt((value >>> bits) & 31);
    if (bits >= 5) {
      bits -= 5;
      text += BASE32.charAt((value >>> bits) & 31);
    }
  }
  if (bits > 0) text += BASE32.charAt((value << (5 - bits)) & 31);
  return text;
}

/**
 * The bytes of a base32 text of this package: capital letters and the digits 2 to 7, without
 * padding. Anything else is a `RangeError`: a secret is only ever the service's own.
 */
export function decodeBase32(text: string): Uint8Array {
  if (!BASE32_TEXT.test(text)) {
    throw new RangeError('A base32 text is capital letters and the digits 2 to 7, no padding.');
  }
  const bytes = new Uint8Array(Math.floor((text.length * 5) / 8));
  let bits = 0;
  let value = 0;
  let at = 0;
  for (const char of text) {
    value = (value << 5) | BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      // A Uint8Array keeps the low 8 bits: the byte that just filled.
      bytes[at] = value >>> bits;
      at += 1;
    }
  }
  return bytes;
}

/** A new random secret for one account's authenticator: 20 bytes, 32 base32 characters. */
export const newTotpSecret = (): string => encodeBase32(randomBytes(TOTP_SECRET_BYTES));

/** The step a moment is in (RFC 6238 §4: the Unix seconds over 30, rounded down). */
export const totpStep = (timeMs: number): number => Math.floor(timeMs / PERIOD_MS);

/** The code of a step (RFC 4226 §5.3: HMAC-SHA1 of the counter, dynamic truncation). */
export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', decodeBase32(secret)).update(counter).digest();
  const offset = (mac.at(-1) as number) & 15;
  return String((mac.readUInt32BE(offset) & 0x7f_ff_ff_ff) % MODULO).padStart(TOTP_DIGITS, '0');
}

/**
 * The step of a typed code, or `undefined`: it fits now or one step before or after (a phone's
 * clock a little off), and the step
 * is after `after`, the account's last used step (SR-011: a code works once; -1 before the first).
 * Each step of the window is compared in constant time, so the answer's time tells nothing of
 * which one fitted. Anything that is not six digits is `undefined`, never an error. The caller
 * keeps the step it gets, with a conditional write, so two requests with one code never both pass.
 */
export function verifyTotp(
  secret: string,
  code: unknown,
  { now, after }: { now: number; after: number },
): number | undefined {
  if (typeof code !== 'string' || !CODE.test(code)) return undefined;
  const typed = Buffer.from(code);
  const current = totpStep(now);
  let found: number | undefined;
  // Before the first step of 1970 there is none.
  for (const step of [current - 1, current, current + 1].filter((one) => one >= 0)) {
    if (timingSafeEqual(Buffer.from(totpCode(secret, step)), typed) && step > after) found = step;
  }
  return found;
}

export interface TotpUriInput {
  secret: string;
  /** Who gives it, as the app shows it: `Beautinique`. */
  issuer: string;
  /** Whose it is, as the app shows it: the email. */
  account: string;
}

/** The `otpauth://totp/...` link a QR code holds (the Key Uri Format the apps read). */
export function totpUri({ secret, issuer, account }: TotpUriInput): string {
  const query = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?${query.toString()}`;
}
