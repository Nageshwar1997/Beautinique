import { describe, expect, test } from 'vitest';

import { requestLineSchema } from '../src/line.ts';
import { lineOf } from './utils/lines.ts';

const accepts = (line: unknown) => requestLineSchema.safeParse(line).success;

describe('a request line has the fields of SR-077 and no more (AC-LOGS-1)', () => {
  test('a full line, with the fields that may be left out', () => {
    expect(accepts(lineOf())).toBe(true);
    expect(
      accepts(
        lineOf({
          app: 'customer',
          accountId: 'acc_01J',
          agent: 'Chrome 142 / Android',
          errorCode: 'NOT_FOUND',
          background: true,
          ip: '2001:db8::1',
        }),
      ),
    ).toBe(true);
  });

  test('a field SR-077 does not name is turned away: a raw URL, a header, an email', () => {
    for (const extra of [
      { url: '/api/v1/catalog/products?q=lipstick' },
      { authorization: 'Bearer abc' },
      { email: 'someone@example.com' },
      { body: { password: 'x' } },
    ]) {
      expect(accepts({ ...lineOf(), ...extra }), JSON.stringify(extra)).toBe(false);
    }
  });

  test('the route is a template with no query; the time is UTC; the IP is an address', () => {
    expect(accepts(lineOf({ route: '/api/v1/catalog/search?q=lipstick' }))).toBe(false);
    expect(accepts(lineOf({ route: 'api/v1/catalog' }))).toBe(false);
    expect(accepts(lineOf({ at: '2026-12-01T15:30:00+05:30' }))).toBe(false);
    expect(accepts(lineOf({ ip: 'example.com' }))).toBe(false);
    expect(accepts(lineOf({ status: 99 }))).toBe(false);
    expect(accepts(lineOf({ durationMs: -1 }))).toBe(false);
    expect(accepts(lineOf({ method: 'get' }))).toBe(false);
    expect(accepts(lineOf({ errorCode: 'not found' }))).toBe(false);
  });
});
