import { describe, expect, it } from 'vitest';

import {
  digitsOf,
  fieldBounds,
  fieldHint,
  fieldText,
  groupsOf,
  rangeWords,
  scaleOf,
  valueWords,
} from '../src/setting-values.ts';

const MB = 1024 * 1024;

describe("a setting's value in words (D-522)", () => {
  it('each unit, the en-IN way', () => {
    expect(valueWords('count', 10)).toBe('10');
    expect(valueWords('count', 100_000)).toBe('1,00,000');
    expect(valueWords('other', 7)).toBe('7');
    expect(valueWords('minutes', 1)).toBe('1 minute');
    expect(valueWords('minutes', 15)).toBe('15 minutes');
    expect(valueWords('days', 1)).toBe('1 day');
    expect(valueWords('days', 90)).toBe('90 days');
    expect(valueWords('percent', 80)).toBe('80%');
    expect(valueWords('bytes', 100 * MB)).toBe('100 MB');
    expect(valueWords('bytes', 1536 * 1024)).toBe('1.5 MB');
    expect(valueWords('bytes', 1024 * MB)).toBe('1 GB');
    expect(valueWords('bytes', 2048 * MB)).toBe('2 GB');
  });

  it('the field of bytes takes MB; the rest their own number', () => {
    expect(scaleOf('bytes')).toBe(MB);
    expect(scaleOf('minutes')).toBe(1);
    expect(fieldText('bytes', 500 * MB)).toBe('500');
    expect(fieldText('count', 10)).toBe('10');
    expect(fieldBounds({ unit: 'bytes', min: MB, max: 1024 * MB })).toEqual({ min: 1, max: 1024 });
    // A bound between two MB stays inside the setting's own.
    expect(fieldBounds({ unit: 'bytes', min: MB + 1, max: 3 * MB - 1 })).toEqual({
      min: 2,
      max: 2,
    });
    expect(fieldBounds({ unit: 'count', min: 1, max: 1000 })).toEqual({ min: 1, max: 1000 });
  });

  it('the field keeps only digits, whatever is typed or pasted', () => {
    expect(digitsOf('60')).toBe('60');
    expect(digitsOf('6a0')).toBe('60');
    expect(digitsOf('-5')).toBe('5');
    expect(digitsOf('1.5')).toBe('15');
    expect(digitsOf('1,000')).toBe('1000');
    expect(digitsOf(' 2 0 ')).toBe('20');
    expect(digitsOf('abc')).toBe('');
  });

  it('the bounds in words are en-IN, the same in the hint and in the error', () => {
    expect(rangeWords({ unit: 'count', min: 1, max: 10_000 })).toBe('from 1 to 10,000');
    expect(rangeWords({ unit: 'count', min: 1_000, max: 1_00_000 })).toBe('from 1,000 to 1,00,000');
    expect(rangeWords({ unit: 'bytes', min: MB, max: 1024 * MB })).toBe('from 1 to 1,024');
  });

  it('the hint says the unit and the bounds', () => {
    expect(fieldHint({ unit: 'minutes', min: 1, max: 1440 })).toBe(
      'A whole number of minutes, from 1 to 1,440.',
    );
    expect(fieldHint({ unit: 'days', min: 1, max: 365 })).toBe(
      'A whole number of days, from 1 to 365.',
    );
    expect(fieldHint({ unit: 'percent', min: 1, max: 100 })).toBe(
      'A whole percent, from 1 to 100.',
    );
    expect(fieldHint({ unit: 'bytes', min: MB, max: 1024 * MB })).toBe(
      'A whole number of MB, from 1 to 1,024.',
    );
    expect(fieldHint({ unit: 'count', min: 1, max: 10_000 })).toBe(
      'A whole number, from 1 to 10,000.',
    );
    expect(fieldHint({ unit: 'other', min: 0, max: 5 })).toBe('A whole number, from 0 to 5.');
  });

  it('groups keep the order they first come in', () => {
    const items = [
      { group: 'B', key: 1 },
      { group: 'A', key: 2 },
      { group: 'B', key: 3 },
    ];
    expect(groupsOf(items)).toEqual([
      ['B', [items[0], items[2]]],
      ['A', [items[1]]],
    ]);
    expect(groupsOf([])).toEqual([]);
  });
});
