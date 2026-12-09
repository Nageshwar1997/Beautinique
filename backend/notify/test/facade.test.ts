import { describe, expect, test } from 'vitest';

import {
  codeEmailSchema,
  raiseAlertSchema,
  resolveAlertSchema,
  SECURITY_KINDS,
  securityEmailSchema,
} from '../src/facade.ts';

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

describe('the alert calls of every service (D-482 rule 5, D-483)', () => {
  const alert = {
    kind: 'events.deadLetter',
    service: 'commerce',
    key: 'commerce.order.placed:stock.reserve',
    details: { eventId: '6750a1b2c3d4e5f6a7b8c9d0', tries: 5 },
  };
  const alertIssues = (input: unknown) => {
    const parsed = raiseAlertSchema.safeParse(input);
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join('.'));
  };

  test('a kind of the list, a service, a key and a few details pass; key and details may be left out', () => {
    expect(alertIssues(alert)).toEqual([]);
    expect(alertIssues({ kind: alert.kind, service: alert.service })).toEqual([]);
    expect(resolveAlertSchema.safeParse({ kind: alert.kind, service: 'commerce' }).success).toBe(
      true,
    );
  });

  test('no free kind, no severity or title of the caller, no service of no list', () => {
    expect(alertIssues({ ...alert, kind: 'orders.anything' })).toEqual(['kind']);
    expect(alertIssues({ ...alert, service: 'partner' })).toEqual(['service']);
    expect(alertIssues({ ...alert, severity: 1 })).not.toEqual([]);
    expect(alertIssues({ ...alert, title: 'Free text' })).not.toEqual([]);
  });

  test('SR-099: a detail is short text or a whole number, never a link, and there are 8 or less', () => {
    for (const value of ['https://evil.example.com', 'www.example.com', 'x'.repeat(201), 1.5]) {
      expect(alertIssues({ ...alert, details: { note: value } })).not.toEqual([]);
    }
    expect(alertIssues({ ...alert, details: { 'Not-camel': 'x' } })).not.toEqual([]);
    const nine = Object.fromEntries(
      Array.from({ length: 9 }, (_, index) => [`d${String(index)}`, 1]),
    );
    expect(alertIssues({ ...alert, details: nine })).toEqual(['details']);
    expect(alertIssues({ ...alert, key: 'has space' })).toEqual(['key']);
    expect(alertIssues({ ...alert, key: 'k'.repeat(121) })).toEqual(['key']);
  });
});

describe("identity's security email call (D-489 rule 6)", () => {
  const call = {
    accountId: 'a'.repeat(24),
    app: 'master',
    kind: 'sessionReused',
    at: '2026-12-04T05:15:00.000Z',
    browser: 'Chrome on Windows',
  };
  const pathsOf = (input: unknown) => {
    const parsed = securityEmailSchema.safeParse(input);
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join('.'));
  };

  test('the account, the app, the kind, a time and a browser name; nothing else', () => {
    expect(pathsOf(call)).toEqual([]);
    expect(pathsOf({ ...call, accountId: 'x' })).toEqual(['accountId']);
    expect(pathsOf({ ...call, kind: 'passwordChanged' })).toEqual(['kind']);
    expect(pathsOf({ ...call, app: 'partner' })).toEqual(['app']);
    expect(pathsOf({ ...call, at: 'today' })).toEqual(['at']);
    expect(pathsOf({ ...call, browser: 'evil.example.com' })).toEqual(['browser']);
    expect(pathsOf({ ...call, to: 'a@example.com' })).not.toEqual([]);
    expect(SECURITY_KINDS).toEqual([
      'sessionReused',
      'authenticatorAdded',
      'authenticatorReset',
      'recoveryCodesRenewed',
      'recoveryCodeUsed',
      'passwordReset',
    ]);
  });
});
