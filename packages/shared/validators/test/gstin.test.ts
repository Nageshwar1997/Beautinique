import { describe, expect, it, vi } from 'vitest';

import {
  dummyGstinSchema,
  gstinCheckCharacter,
  gstinSchema,
  makeDummyGstin,
} from '../src/gstin.ts';
import { refusals } from './utils/refusals.ts';
import { itAnswersRequired } from './utils/text-field-cases.ts';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const FORMAT_MESSAGE = 'gstin: GSTIN must be a valid 15-character GSTIN, like 27ABCPE1234F1ZB.';
const CHECK_MESSAGE = 'gstin: GSTIN check character is wrong, check it for a typo.';

// The PAN is made up. The check character of each was worked out by hand with the Luhn mod 36
// rule; the first one below is a GSTIN that is widely published as an example, so the rule is
// checked against a number that did not come from this code.
const PUBLISHED_EXAMPLE = '27AAPFU0939F1ZV';
const VALID = [
  PUBLISHED_EXAMPLE,
  '27ABCPE1234F1ZB',
  '29ABCPE1234F1Z7',
  '07ABCPE1234F2ZC',
  '33ABCPE1234FAZ9',
];

describe('gstinSchema', () => {
  it('AC-PLATFORM-13: accepts a right GSTIN', () => {
    for (const gstin of VALID) {
      expect(refusals(gstinSchema, 'gstin', gstin)).toEqual([]);
      expect(gstinSchema.parse(gstin)).toBe(gstin);
    }
  });

  it('AC-PLATFORM-13: accepts every state code, the centre and "other territory"', () => {
    expect(refusals(gstinSchema, 'gstin', '01ABCPE1234F1ZP')).toEqual([]);
    expect(refusals(gstinSchema, 'gstin', '38ABCPE1234F1Z8')).toEqual([]);
    expect(refusals(gstinSchema, 'gstin', '97ABCPE1234F1Z4')).toEqual([]);
    expect(refusals(gstinSchema, 'gstin', '99ABCPE1234F1Z0')).toEqual([]);
  });

  it('AC-PLATFORM-13: trims and capitalises what a person types', () => {
    expect(gstinSchema.parse('  27abcpe1234f1zb ')).toBe('27ABCPE1234F1ZB');
  });

  it('AC-PLATFORM-13: a wrong check character fails with the field name and its own message', () => {
    expect(refusals(gstinSchema, 'gstin', '27ABCPE1234F1ZA')).toEqual([CHECK_MESSAGE]);
    expect(refusals(gstinSchema, 'sellerGstin', '27ABCPE1234F1Z0')).toEqual([
      CHECK_MESSAGE.replace('gstin:', 'sellerGstin:'),
    ]);
  });

  it('AC-PLATFORM-13: every other check character is wrong, and so is any single typo', () => {
    for (const valid of VALID) {
      const rightCharacter = valid.slice(14);
      for (const character of ALPHABET) {
        if (character === rightCharacter) continue;
        expect(refusals(gstinSchema, 'gstin', `${valid.slice(0, 14)}${character}`)).not.toEqual([]);
      }
      // A different character in any of the first 14 places, with the same check character.
      for (let place = 0; place < 14; place += 1) {
        for (const character of ALPHABET) {
          if (character === valid.charAt(place)) continue;
          const typo = `${valid.slice(0, place)}${character}${valid.slice(place + 1)}`;
          expect(refusals(gstinSchema, 'gstin', typo), typo).not.toEqual([]);
        }
      }
    }
  });

  it('AC-PLATFORM-13: a wrong shape fails with the field name and says nothing about the check', () => {
    const wrong = [
      '27ABCPE1234F1Z', // 14 characters
      '27ABCPE1234F1ZBB', // 16 characters
      'ABABCPE1234F1ZB', // the state is letters
      '00ABCPE1234F1ZR', // no state 00
      '39ABCPE1234F1Z6', // no state 39
      '98ABCPE1234F1Z2', // no state 98
      '27ABCPE1234F0ZC', // the registration number is never 0
      '27ABCPE1234F1XB', // the 14th character is always Z
      '27ABCXE1234F1ZV', // not a PAN: X is no holder type
      '27ABCPE123XF1ZB', // not a PAN: a letter where a digit goes
      '27ABCPE1234F1Z-', // a sign
    ];
    for (const gstin of wrong) {
      expect(refusals(gstinSchema, 'gstin', gstin), gstin).toEqual([FORMAT_MESSAGE]);
    }
  });

  itAnswersRequired(gstinSchema, 'gstin', 'GSTIN');

  it('CR-22: never repeats the value it refused', () => {
    const issues = gstinSchema.safeParse('27ABCPE1234F1ZA').error?.issues;
    expect(JSON.stringify(issues)).not.toContain('27ABCPE1234F1ZA');
  });
});

describe('gstinCheckCharacter', () => {
  it('AC-PLATFORM-13: gives the check character of the first 14 characters', () => {
    expect(gstinCheckCharacter(PUBLISHED_EXAMPLE.slice(0, 14))).toBe('V');
    expect(gstinCheckCharacter('27ABCPE1234F1Z')).toBe('B');
    expect(gstinCheckCharacter('99ABCPE1234F1Z')).toBe('0');
    expect(gstinCheckCharacter('01ABCPE1234F1Z')).toBe('P');
  });

  it('AC-PLATFORM-13: refuses anything but 14 digits and capital letters', () => {
    for (const body of [
      '',
      '27ABCPE1234F1',
      '27ABCPE1234F1ZB',
      '27abcpe1234f1z',
      '27ABCPE1234F1-',
    ]) {
      expect(() => gstinCheckCharacter(body), body).toThrow(RangeError);
    }
  });
});

describe('a dummy GSTIN (CL-024)', () => {
  const REAL_MESSAGE = 'gstin: This looks like a real GSTIN. Use a dummy one.';
  const DUMMY_MESSAGE = 'gstin: GSTIN must be a dummy one, like 27DUMMY1234Z1ZA.';
  const LAST_MESSAGE = 'gstin: The last character of a dummy GSTIN is wrong on purpose. Change it.';

  it('takes a number that no business can have, trimmed and in capitals', () => {
    expect(dummyGstinSchema.parse(' 27dummy1234z1za ')).toBe('27DUMMY1234Z1ZA');
    // What it takes is never a right GSTIN.
    expect(refusals(gstinSchema, 'gstin', '27DUMMY1234Z1ZA')).toEqual([FORMAT_MESSAGE]);
  });

  it('refuses a real one, and one that a typo made of a real one', () => {
    for (const gstin of [...VALID, '27ABCPE1234F1ZA', '07ABCPE1234F2ZZ']) {
      expect(refusals(dummyGstinSchema, 'gstin', gstin), gstin).toEqual([REAL_MESSAGE]);
    }
  });

  it('refuses every other shape', () => {
    for (const gstin of [
      '27DUMMY1234Z1Z',
      '27DUMMY1234Z1ZAA',
      '39DUMMY1234Z1ZA',
      '00DUMMY1234Z1ZA',
      'ABDUMMY1234Z1ZA',
      '27DUMMX1234Z1ZA',
      '27DUMMY123XZ1ZA',
      '27DUMMY12341Z1A',
      '27DUMMY1234Z0ZA',
      '27DUMMY1234Z1XA',
      '27DUMMY1234Z1Z-',
    ]) {
      expect(refusals(dummyGstinSchema, 'gstin', gstin), gstin).toEqual([DUMMY_MESSAGE]);
    }
  });

  it('its check character is a wrong one: the right one is refused, every other is taken', () => {
    const body = '27DUMMY1234Z1Z';
    const right = gstinCheckCharacter(body);
    for (const character of ALPHABET) {
      expect(refusals(dummyGstinSchema, 'gstin', `${body}${character}`), character).toEqual(
        character === right ? [LAST_MESSAGE] : [],
      );
    }
  });

  itAnswersRequired(dummyGstinSchema, 'gstin', 'GSTIN');

  it('one is made for a state, and the schema takes each', () => {
    const made = Array.from({ length: 500 }, () => makeDummyGstin('27'));
    for (const gstin of made) {
      expect(gstin).toMatch(/^27DUMMY\d{4}[A-Z][1-9]Z[0-9A-Z]$/);
      expect(refusals(dummyGstinSchema, 'gstin', gstin), gstin).toEqual([]);
    }
    expect(new Set(made).size).toBeGreaterThan(490);
    // Short of four digits too, its number has its zeros.
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((array) => array);
    expect(makeDummyGstin('07')).toMatch(/^07DUMMY0000A1Z[0-9A-Z]$/);
    vi.restoreAllMocks();
    expect(makeDummyGstin('97').slice(0, 2)).toBe('97');
  });

  it('none is made for what is no state', () => {
    for (const state of ['', '2', '270', '00', '39', '98', 'AB', '2A']) {
      expect(() => makeDummyGstin(state), state).toThrow(
        'The state of a GSTIN is two digits: 01 to 38, 97 or 99.',
      );
    }
  });
});
