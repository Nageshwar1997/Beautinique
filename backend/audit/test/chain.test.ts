import { createHash } from 'node:crypto';

import { ObjectId } from 'mongodb';
import { describe, expect, test } from 'vitest';

import { dayHashOf, entryOfLine, GENESIS_HASH, lineOf } from '../src/chain.ts';
import { addDays, dayNumber, dayOf, dayStart } from '../src/days.ts';
import { entryOfDenied, withHash } from '../src/entries.ts';
import { deniedCall } from './utils/fixtures.ts';

describe('the IST days of the chain', () => {
  test('a day begins at 00:00 IST, which is 18:30 UTC the day before', () => {
    expect(dayStart('2026-12-03')).toEqual(new Date('2026-12-02T18:30:00.000Z'));
    expect(dayOf(new Date('2026-12-02T18:29:59.999Z'))).toBe('2026-12-02');
    expect(dayOf(new Date('2026-12-02T18:30:00.000Z'))).toBe('2026-12-03');
  });

  test('days are counted across months and years, both ways', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(dayNumber('1970-01-02')).toBe(1);
    expect(dayNumber('2026-12-03') - dayNumber('2026-11-03')).toBe(30);
  });

  test.each(['2026-02-30', '2026-12-3', '26-12-03', '2026-12-03T00:00', ''])(
    '%j is not a day',
    (day) => {
      expect(() => dayNumber(day)).toThrow(RangeError);
    },
  );
});

describe("a day's hash (D-486 rule 6)", () => {
  test('is SHA-256 of the day before, the day, the count and each hash, one to a line', () => {
    const hashes = ['a'.repeat(64), 'b'.repeat(64)];
    const expected = createHash('sha256')
      .update([GENESIS_HASH, '2026-12-02', '2', ...hashes].join('\n'))
      .digest('hex');
    expect(dayHashOf(GENESIS_HASH, '2026-12-02', hashes)).toBe(expected);
    expect(GENESIS_HASH).toBe('0'.repeat(64));
  });

  test('changes with the order, the day before, the day, and an empty day has its own', () => {
    const [a, b] = ['a'.repeat(64), 'b'.repeat(64)];
    const base = dayHashOf(GENESIS_HASH, '2026-12-02', [a, b]);
    expect(dayHashOf(GENESIS_HASH, '2026-12-02', [b, a])).not.toBe(base);
    expect(dayHashOf('1'.repeat(64), '2026-12-02', [a, b])).not.toBe(base);
    expect(dayHashOf(GENESIS_HASH, '2026-12-03', [a, b])).not.toBe(base);
    expect(dayHashOf(GENESIS_HASH, '2026-12-02', [])).toBe(
      createHash('sha256').update(`${GENESIS_HASH}\n2026-12-02\n0`).digest('hex'),
    );
  });
});

describe('an entry as a line of a chunk', () => {
  const stored = () => ({
    ...withHash(entryOfDenied(deniedCall(), new Date('2026-12-03T09:01:00.500Z'))),
    _id: new ObjectId('6750a1b2c3d4e5f6a7b8c9d0'),
  });

  test('comes back the same: its id, its hash, its dates, and it still gives its hash', () => {
    const entry = stored();
    const line = lineOf(entry);
    expect(line.startsWith('{"_id":"6750a1b2c3d4e5f6a7b8c9d0",')).toBe(true);
    expect(line).not.toContain('\n');

    const back = entryOfLine(line);
    const { _id, contentHash, ...content } = entry;
    expect(back).toEqual({ id: _id.toHexString(), contentHash, entry: content, valid: true });
    expect(back.entry.recordedAt).toBeInstanceOf(Date);
  });

  test('a line whose content was changed no longer gives its hash', () => {
    const line = lineOf(stored()).replace('"203.0.113.9"', '"198.51.100.1"');
    expect(entryOfLine(line).valid).toBe(false);
  });
});
