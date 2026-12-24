import { describe, expect, it } from 'vitest';

import { maskSensitiveText } from '../src/index.ts';
import { maskEmails } from '../src/utils/mask-emails.ts';
import { BIG_INPUT_MS, cpuBudget } from './utils/budget.ts';

const mask = (text: string) => maskSensitiveText(text, 1000);

describe('maskEmails', () => {
  it('SR-077: takes out an email address, and keeps the words around it', () => {
    expect(maskEmails('mail asha.k+tag@example.co.in now')).toBe('mail <email> now');
    expect(maskEmails('a@b.com, c@d.org')).toBe('<email>, <email>');
    expect(maskEmails('(asha@example.com)')).toBe('(<email>)');
    expect(maskEmails('to=asha@example.com;')).toBe('to=<email>;');
  });

  it('SR-077: the dot that ends a sentence is not a part of the address', () => {
    expect(maskEmails('Write to asha@example.com.')).toBe('Write to <email>.');
    expect(maskEmails('asha@example.com..')).toBe('<email>..');
  });

  it('SR-077: leaves what is not an address: an @ with nothing on one side, or no dot in the domain', () => {
    for (const text of ['@mention', 'name@', '@', 'a@b', 'price @ 5', 'a@.com', '', 'no at sign']) {
      expect(maskEmails(text), text).toBe(text);
    }
  });

  it('SR-077: many addresses are all read, and two @ in a row make no address', () => {
    expect(maskEmails('a@@b.com')).toBe('a@@b.com');
    expect(maskEmails('x@a.com y@b.com z@c.com')).toBe('<email> <email> <email>');
  });
});

describe('maskSensitiveText', () => {
  it('SR-077: takes out emails, phone numbers, PAN and GSTIN', () => {
    expect(mask('asha@example.com 9876543210 ABCPE1234F 27ABCPE1234F1ZB')).toBe(
      '<email> <phone> <pan> <gstin>',
    );
  });

  it('SR-077: reads the ways a phone number is written', () => {
    expect(mask('call +91 98765 43210')).toBe('call <phone>');
    expect(mask('+91-98765-43210, 98765-43210 and 98765 43210')).toBe(
      '<phone>, <phone> and <phone>',
    );
    expect(mask('+919876543210 and 6123456789')).toBe('<phone> and <phone>');
  });

  it('SR-077: leaves other numbers alone: too short, too long, from 1 to 5, an order number, a port', () => {
    for (const text of [
      '987654321',
      '98765432101',
      '5876543210',
      '1700000000000',
      '4827-1930-56',
      'port 4010',
      '12 34567 89012',
    ]) {
      expect(mask(text), text).toBe(text);
    }
  });

  it('SR-077: takes out a bearer token and a JWT', () => {
    expect(mask('Authorization: Bearer abc.DEF-123_456~+/=')).toBe('Authorization: Bearer <token>');
    expect(mask('bearer abc123')).toBe('Bearer <token>');
    expect(mask('jwt eyJhbGciOi.eyJzdWIiOiIx.SflKxwRJSMeKKF2QT4 end')).toBe('jwt <token> end');
  });

  it('SR-098: the value of a duplicate key is taken out, and the index stays', () => {
    const message =
      'E11000 duplicate key error collection: shop.accounts index: email_1 dup key: { email: "x@y.com" }';

    expect(mask(message)).toBe(
      'E11000 duplicate key error collection: shop.accounts index: email_1 dup key: { <value> }',
    );
  });

  it('SR-077: a value that the cut goes through is taken out whole, wherever the cut is', () => {
    const before = 'The call of ';
    const after = ' was refused, and a few more words.';
    for (const [value, masked] of [
      ['asha.rao+tag@example.co.in', '<email>'],
      ['+91 98765 43210', '<phone>'],
      ['9876543210', '<phone>'],
      ['ABCPE1234F', '<pan>'],
      ['27ABCPE1234F1ZB', '<gstin>'],
      ['Bearer abc.DEF-123_456~+/=', 'Bearer <token>'],
      ['eyJhbGciOi.eyJzdWIiOiIx.SflKxwRJSMeKKF2QT4', '<token>'],
      ['dup key: { email: "asha@example.com" }', 'dup key: { <value> }'],
    ] as const) {
      const text = before + value + after;
      const end = before.length + value.length;
      for (let length = 0; length <= text.length; length += 1) {
        // What is shown after the value is what stands before the cut in the text, and no more.
        const whole =
          length > before.length
            ? before + masked + after.slice(0, Math.max(0, length - end))
            : before;
        expect(maskSensitiveText(text, length), `${value} at ${String(length)}`).toBe(
          whole.slice(0, length),
        );
      }
    }
  });

  it('SR-077: the masks make the text shorter, and still nothing from after the cut comes in', () => {
    const text = `${'asha.rao@example.com '.repeat(10)}then ravi@example.com wrote`;

    expect(maskSensitiveText(text, 212)).toBe(`${'<email> '.repeat(10)}th`);
    expect(maskSensitiveText(text, 215)).toBe(`${'<email> '.repeat(10)}then `);
    expect(maskSensitiveText(text, 216)).toBe(`${'<email> '.repeat(10)}then <email>`);
  });

  it('SR-077: a value longer than what is read after the cut is still taken out', () => {
    const long = 'a1B2'.repeat(500);

    expect(maskSensitiveText(`x Bearer ${long}`, 20)).toBe('x Bearer <token>');
    expect(maskSensitiveText(`x eyJhbGciOi.${long}.${long}`, 20)).toBe('x <token>');
    expect(maskSensitiveText(`x dup key: { email: "${long}" } y`, 25)).toBe(
      'x dup key: { <value> }',
    );
  });

  it('SR-077: the longest email address, with one character before the cut', () => {
    const domain = `${'d'.repeat(63)}.`.repeat(3);
    const longest = `${'l'.repeat(64)}@${domain}${'d'.repeat(59)}.in`;

    expect(longest.length).toBeGreaterThanOrEqual(319);
    expect(maskSensitiveText(`x ${longest} y`, 3)).toBe('x <');
    expect(maskSensitiveText(`x ${longest} y`, 70)).toBe('x <email>');
  });

  it('SR-077: a text that ends inside a token or a duplicate key is masked to its end', () => {
    expect(mask('jwt eyJhbGciOi.eyJzdWIiOiIx')).toBe('jwt <token>');
    expect(mask('dup key: { email: "asha')).toBe('dup key: { <value> }');
    expect(mask('eyJhbGciOi.eyJz and more')).toBe('eyJhbGciOi.eyJz and more');
  });

  it('SR-077: the head of a longer number that the cut leaves is masked when it reads as a phone', () => {
    expect(maskSensitiveText('id 98765432101', 14)).toBe('id 98765432101');
    expect(maskSensitiveText('id 98765432101', 13)).toBe('id <phone>');
    expect(maskSensitiveText('id 98765432101', 12)).toBe('id 987654321');
  });

  it('SR-098: the masked text is never longer than the length, though a mask is longer than its value', () => {
    // 42 times 7 characters: the 300 that an app's error may have.
    const text = 'x@y.zz '.repeat(42);

    expect(text).toHaveLength(294);
    expect(maskSensitiveText(text, 300)).toBe('<email> '.repeat(42).slice(0, 300));
    expect(maskSensitiveText(text, 294)).toHaveLength(294);
  });

  it('CR-40: cuts the text to the length first, so the work is bounded', () => {
    expect(maskSensitiveText('abcdefghij', 4)).toBe('abcd');
    expect(maskSensitiveText('abcd', 4)).toBe('abcd');
    expect(maskSensitiveText('', 4)).toBe('');
  });
});

describe('masking: the edges (RULES RT-22)', () => {
  it('SR-077: a bearer token after more than one space is masked too', () => {
    expect(mask('Authorization: Bearer   abc.def')).toBe('Authorization: Bearer <token>');
  });

  it('SR-077: an @ right after an address starts no new local part from the masked one', () => {
    expect(maskEmails('a@b.cc@d.ee')).toBe('<email>@d.ee');
    expect(maskEmails('mail a@b.in.')).toBe('mail <email>.');
    expect(maskEmails('x@.')).toBe('x@.');
  });

  it('SR-077: a text of exactly the length is kept whole, a longer one is cut', () => {
    expect(maskSensitiveText('abcdef', 6)).toBe('abcdef');
    expect(maskSensitiveText('abcdefg', 6)).toBe('abcdef');
  });
});

const SIZES = [1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 64_000, 100_000];

/**
 * The text masked whole, within a budget of CPU time. A pass over 100,000 characters takes about
 * 12 ms; going over the text again for each `@` or token start takes some 400 ms at 32,000, so a
 * change that makes the masking quadratic fails at a small size, at once.
 */
function maskInBudget(text: string): string {
  const budget = cpuBudget(100 + text.length * 0.004);
  const masked = maskSensitiveText(text, text.length);
  budget.check();
  return masked;
}

// Last, so a change that makes it slow fails a small test first (RULES CR-40).
describe('masking: a big input (RULES CR-40)', () => {
  it(
    'CR-40: a very long text with nothing to mask is done in one pass',
    () => {
      const lots = 'a'.repeat(1_000_000);
      expect(maskInBudget(lots)).toBe(lots);
    },
    BIG_INPUT_MS,
  );

  it(
    'CR-40: a text far longer than the length is not read past the cut',
    () => {
      // The small ones first, so that a change that reads it all fails before the big one.
      for (const size of [...SIZES, 1_000_000]) {
        const text = 'eyJ-'.repeat(size);
        const budget = cpuBudget(200);
        expect(maskSensitiveText(text, 300)).toBe(text.slice(0, 300));
        budget.check();
      }
    },
    BIG_INPUT_MS,
  );

  it(
    'CR-40: a long run of @ is read once, not again from each @',
    () => {
      for (const size of SIZES) {
        const atSigns = '@'.repeat(size);
        expect(maskInBudget(atSigns)).toBe(atSigns);
      }
    },
    BIG_INPUT_MS,
  );

  it(
    'CR-40: a long run of token starts is read once',
    () => {
      for (const size of SIZES) {
        const tokens = 'eyJ'.repeat(size);
        expect(maskInBudget(tokens)).toHaveLength(tokens.length);
      }
    },
    BIG_INPUT_MS,
  );

  it(
    'CR-40: an address with a very long domain is read once',
    () => {
      for (const size of SIZES) {
        expect(maskInBudget(`a@${'b.'.repeat(size)}`)).toBe('<email>.');
      }
    },
    BIG_INPUT_MS,
  );
});
