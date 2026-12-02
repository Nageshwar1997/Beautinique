import { describe, expect, test } from 'vitest';

import { codeEmailSchema } from '../src/facade.ts';

const valid = {
  to: 'asha.verma@example.com',
  app: 'customer',
  purpose: 'signIn',
  code: '482913',
  validMinutes: 10,
  requestedAt: '2026-12-02T16:45:00.000Z',
  browser: 'Safari on iPhone',
};

const issuesOf = (input: unknown) => {
  const parsed = codeEmailSchema.safeParse(input);
  return parsed.success ? [] : parsed.error.issues;
};

describe("identity's code email call (SR-015)", () => {
  test('a well-formed call passes, and an invite takes its longer code', () => {
    expect(issuesOf(valid)).toEqual([]);
    expect(issuesOf({ ...valid, purpose: 'invite', code: 'Qk3_xZ8-pL2mN7vR' })).toEqual([]);
  });

  test('a code that is not 6 digits, or an invite code that is short, is refused, and no message holds the code', () => {
    for (const code of ['48291', '4829134', 'abcdef']) {
      const issues = issuesOf({ ...valid, code });
      expect(issues.map((issue) => issue.path.join('.'))).toEqual(['code']);
      expect(JSON.stringify(issues)).not.toContain(code);
    }
    expect(issuesOf({ ...valid, purpose: 'invite', code: '482913' })).toHaveLength(1);
  });

  test('D-419: a browser name that a mail app could make a link of is refused', () => {
    for (const browser of ['evil.example.com', 'Chrome on Windows.', 'a/b', 'x'.repeat(41), '']) {
      expect(issuesOf({ ...valid, browser }).map((issue) => issue.path.join('.'))).toContain(
        'browser',
      );
    }
  });

  test('an extra field, an app of no list, a bad time or a long code life is refused', () => {
    expect(issuesOf({ ...valid, link: 'x' })).not.toEqual([]);
    expect(issuesOf({ ...valid, app: 'partner' })).not.toEqual([]);
    expect(issuesOf({ ...valid, requestedAt: '2 Dec 2026' })).not.toEqual([]);
    expect(issuesOf({ ...valid, validMinutes: 61 })).not.toEqual([]);
    expect(issuesOf({ ...valid, to: 'not-an-email' })).not.toEqual([]);
  });
});
