import { string } from 'zod';

import { PAN_FORMAT } from './pan.ts';

// Digits, then capital letters: the value of a character is its place in this string.
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const BODY = /^[0-9A-Z]{14}$/;
// State (2 digits), the holder's PAN (10), the number of the registration under that PAN (1 to 9,
// then A to Z), the letter Z, and the check character.
const GSTIN_FORMAT = /^\d{2}[0-9A-Z]{10}[1-9A-Z]Z[0-9A-Z]$/;

// 01 to 38 are the states and union territories, 97 is "other territory" and 99 is the centre.
function isStateCode(code: string): boolean {
  const number = Number(code);
  return (number >= 1 && number <= 38) || number === 97 || number === 99;
}

/**
 * The check character of a GSTIN: the 14 characters before it, run through the Luhn mod 36
 * algorithm that the GST network uses. Useful to make a valid GSTIN for seed data and tests.
 */
export function gstinCheckCharacter(body: string): string {
  if (!BODY.test(body)) {
    throw new RangeError('The first 14 characters of a GSTIN are digits and capital letters.');
  }
  let sum = 0;
  for (let index = 0; index < body.length; index += 1) {
    const product = ALPHABET.indexOf(body.charAt(index)) * (index % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return ALPHABET.charAt((36 - (sum % 36)) % 36);
}

function hasGstinFormat(value: string): boolean {
  return (
    GSTIN_FORMAT.test(value) &&
    isStateCode(value.slice(0, 2)) &&
    PAN_FORMAT.test(value.slice(2, 12))
  );
}

function hasRightCheckCharacter(value: string): boolean {
  return gstinCheckCharacter(value.slice(0, 14)) === value.slice(14);
}

/**
 * A GSTIN, trimmed and in capitals: the format, a real state code, the holder's PAN and the check
 * character. A wrong check character gets its own message, because it is usually one typo.
 */
export const gstinSchema = string('GSTIN is required.')
  .trim()
  .min(1, { error: 'GSTIN is required.', abort: true })
  .toUpperCase()
  .refine(hasGstinFormat, {
    error: 'GSTIN must be a valid 15-character GSTIN, like 27ABCPE1234F1ZB.',
    abort: true,
  })
  .refine(hasRightCheckCharacter, 'GSTIN check character is wrong, check it for a typo.');

// A dummy GSTIN, for a demo: the state of a real one, then DUMMY where a PAN begins (its 4th letter,
// M, is no holder's, so no PAN is like it), and a check character that is wrong on purpose.
const DUMMY_FORMAT = /^\d{2}DUMMY[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/**
 * A dummy GSTIN, trimmed and in capitals: one that no business can have, whoever makes it up. It is
 * for a demo that must never hold a real company's number; `makeDummyGstin` makes them.
 */
export const dummyGstinSchema = string('GSTIN is required.')
  .trim()
  .min(1, { error: 'GSTIN is required.', abort: true })
  .toUpperCase()
  // Whether its check character is right or not: a typo in a real one is still someone's.
  .refine((value) => !hasGstinFormat(value), {
    error: 'This looks like a real GSTIN. Use a dummy one.',
    abort: true,
  })
  .refine((value) => DUMMY_FORMAT.test(value) && isStateCode(value.slice(0, 2)), {
    error: 'GSTIN must be a dummy one, like 27DUMMY1234Z1ZA.',
    abort: true,
  })
  .refine(
    (value) => !hasRightCheckCharacter(value),
    'The last character of a dummy GSTIN is wrong on purpose. Change it.',
  );

/** A new dummy GSTIN of a state, by the state's two digits: what `dummyGstinSchema` takes. */
export function makeDummyGstin(stateCode: string): string {
  if (!/^\d{2}$/.test(stateCode) || !isStateCode(stateCode)) {
    throw new RangeError('The state of a GSTIN is two digits: 01 to 38, 97 or 99.');
  }
  const random = globalThis.crypto.getRandomValues(new Uint32Array(4));
  const [digits = 0, letter = 0, registration = 0, wrong = 0] = random;
  const body = [
    stateCode,
    'DUMMY',
    String(digits % 10_000).padStart(4, '0'),
    ALPHABET.charAt(10 + (letter % 26)),
    String(1 + (registration % 9)),
    'Z',
  ].join('');
  // Any of the 35 characters that are not the right one.
  const right = ALPHABET.indexOf(gstinCheckCharacter(body));
  return `${body}${ALPHABET.charAt((right + 1 + (wrong % 35)) % 36)}`;
}
