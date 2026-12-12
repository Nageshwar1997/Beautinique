import { describe, expect, test } from 'vitest';

import { DEFAULT_CAPS, LINE_RANK, roomFilter } from '../src/email/caps.ts';

// The IST day itself (it turns at IST midnight, D-482) is shared-clock's, tested there.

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
