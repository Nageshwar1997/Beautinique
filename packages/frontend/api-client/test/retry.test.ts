import { describe, expect, it } from 'vitest';

import { mayRetry, parseRetryAfter, retryDelayMs } from '../src/retry.ts';

const NOW = new Date('2026-12-01T10:00:00Z');

describe('parseRetryAfter', () => {
  it('reads whole seconds', () => {
    expect(parseRetryAfter('0', NOW)).toBe(0);
    expect(parseRetryAfter(' 12 ', NOW)).toBe(12);
  });

  it('reads an HTTP date from now, rounded up, never below 0', () => {
    expect(parseRetryAfter('Tue, 01 Dec 2026 10:00:05 GMT', NOW)).toBe(5);
    expect(parseRetryAfter('Tue, 01 Dec 2026 09:59:00 GMT', NOW)).toBe(0);
    expect(
      parseRetryAfter('Tue, 01 Dec 2026 10:00:00 GMT', new Date('2026-12-01T09:59:59.500Z')),
    ).toBe(1);
  });

  it('gives nothing for a missing, broken or loose value', () => {
    for (const value of [
      undefined,
      null,
      3,
      '',
      'soon',
      '1.5',
      '-2',
      '5.5',
      'Tue, 99 Dec 2026 10:00:05 GMT',
    ]) {
      expect(parseRetryAfter(value, NOW)).toBeUndefined();
    }
  });
});

describe('retryDelayMs', () => {
  it('waits as the server says, up to 10 s; past that it does not wait', () => {
    expect(retryDelayMs(0, 0, () => 0.5)).toBe(0);
    expect(retryDelayMs(1, 10, () => 0.5)).toBe(10_000);
    expect(retryDelayMs(0, 11, () => 0.5)).toBeUndefined();
  });

  it('backs off about 0.5 s and then 1.5 s, with a jitter of a fifth', () => {
    expect([0, 1].map((attempt) => retryDelayMs(attempt, undefined, () => 0.5))).toEqual([
      500, 1500,
    ]);
    expect(retryDelayMs(0, undefined, () => 0)).toBe(400);
    expect(retryDelayMs(1, undefined, () => 1)).toBe(1800);
  });
});

describe('mayRetry', () => {
  it('only a GET or a call with an idempotency key', () => {
    expect(mayRetry({ method: 'GET', url: '/', headers: {} })).toBe(true);
    expect(mayRetry({ method: 'POST', url: '/', headers: { 'Idempotency-Key': 'k' } })).toBe(true);
    expect(mayRetry({ method: 'POST', url: '/', headers: {} })).toBe(false);
    expect(mayRetry({ method: 'DELETE', url: '/', headers: {} })).toBe(false);
  });
});
