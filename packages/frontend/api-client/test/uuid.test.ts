import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, it } from 'vitest';

import { newIdempotencyKey } from '../src/index.ts';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newIdempotencyKey: a UUIDv7 (§10.1 rule 4)', () => {
  it('has the shape, the version 7 and the variant of RFC 9562', () => {
    for (let i = 0; i < 200; i += 1) expect(newIdempotencyKey()).toMatch(UUID_V7);
  });

  it('starts with the time in milliseconds, so a later key sorts after an earlier one', () => {
    const clock = createFakeClock(new Date('2026-12-01T10:00:00.000Z'));
    const first = newIdempotencyKey(clock);
    clock.advance(1);
    const second = newIdempotencyKey(clock);

    expect(first.slice(0, 13).replace('-', '')).toBe(
      new Date('2026-12-01T10:00:00.000Z').getTime().toString(16).padStart(12, '0'),
    );
    expect(second > first).toBe(true);
  });

  it('keeps the random bits, apart from the version and the variant', () => {
    const clock = createFakeClock(new Date(0));
    const ones = newIdempotencyKey(clock, (bytes) => bytes.fill(0xff));
    const zeros = newIdempotencyKey(clock, (bytes) => bytes.fill(0));

    expect(ones).toBe('00000000-0000-7fff-bfff-ffffffffffff');
    expect(zeros).toBe('00000000-0000-7000-8000-000000000000');
  });

  it('writes the high bits of the time too', () => {
    const clock = createFakeClock(new Date(2 ** 48 - 1));

    expect(newIdempotencyKey(clock, (bytes) => bytes.fill(0))).toBe(
      'ffffffff-ffff-7000-8000-000000000000',
    );
  });

  it('two keys of the same moment are not the same', () => {
    const clock = createFakeClock(new Date('2026-12-01T10:00:00.000Z'));
    const keys = new Set(Array.from({ length: 1000 }, () => newIdempotencyKey(clock)));

    expect(keys.size).toBe(1000);
  });

  it('refuses a time before 1970, past the year 10889, or not a time at all', () => {
    for (const date of [new Date(-1), new Date(2 ** 48), new Date(Number.NaN)]) {
      expect(() => newIdempotencyKey({ now: () => date })).toThrow(RangeError);
    }
  });
});
