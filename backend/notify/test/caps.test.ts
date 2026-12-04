import { describe, expect, test } from 'vitest';

import {
  DEFAULT_CAPS,
  LINE_RANK,
  istDayOf,
  istDayStart,
  nextIstDay,
  roomFilter,
} from '../src/email/caps.ts';

describe('the IST day of the cap (D-482)', () => {
  test('the day turns at IST midnight, which is 18:30 UTC', () => {
    expect(istDayOf(new Date('2026-12-02T18:29:59.999Z'))).toBe('2026-12-02');
    expect(istDayOf(new Date('2026-12-02T18:30:00.000Z'))).toBe('2026-12-03');
    expect(istDayStart('2026-12-03').toISOString()).toBe('2026-12-02T18:30:00.000Z');
  });

  test('the next day crosses a month and a year', () => {
    expect(nextIstDay('2026-12-31')).toBe('2027-01-01');
    expect(nextIstDay('2028-02-28')).toBe('2028-02-29');
  });
});

describe("each line's room (D-142, SR-078)", () => {
  test('codes take any room of the day; the owner’s alert too, up to its own most', () => {
    expect(roomFilter('2026-12-02', 'otp', DEFAULT_CAPS)).toEqual({
      _id: '2026-12-02',
      total: { $lt: 300 },
    });
    expect(roomFilter('2026-12-02', 'alert', DEFAULT_CAPS)).toEqual({
      _id: '2026-12-02',
      total: { $lt: 300 },
      alert: { $lt: 5 },
    });
  });

  test('recall and money share the 240 outside the codes’ room; "other" also stops at 120', () => {
    for (const line of ['recall', 'money'] as const) {
      expect(roomFilter('2026-12-02', line, DEFAULT_CAPS)).toEqual({
        _id: '2026-12-02',
        total: { $lt: 300 },
        nonOtp: { $lt: 240 },
      });
    }
    expect(roomFilter('2026-12-02', 'other', DEFAULT_CAPS)).toEqual({
      _id: '2026-12-02',
      total: { $lt: 300 },
      nonOtp: { $lt: 240 },
      other: { $lt: 120 },
    });
  });

  test('the next day’s line lets out codes, then the alert, recall, money and the rest', () => {
    expect(
      Object.entries(LINE_RANK)
        .sort(([, a], [, b]) => a - b)
        .map(([line]) => line),
    ).toEqual(['otp', 'alert', 'recall', 'money', 'other']);
  });
});
