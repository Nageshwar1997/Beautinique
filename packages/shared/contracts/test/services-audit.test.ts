import { describe, expect, it } from 'vitest';

import {
  AUDIT_CURSOR,
  AUDIT_PAGE_SIZE,
  AUDIT_READ_WINDOW_DAYS,
  AUDIT_REASON_MAX,
  AUDIT_ROUTES,
  auditEntriesPageSchema,
  auditEntryItemSchema,
  auditPermissions,
  auditRoutes,
  buildOpenApi,
  buildRouteManifest,
  securityEventItemSchema,
  securityEventsPageSchema,
} from '../src/index.ts';

const messages = (
  schema: { safeParse(value: unknown): { error?: { issues: { message: string }[] } } },
  value: unknown,
) => schema.safeParse(value).error?.issues.map((issue) => issue.message);

const entry = {
  id: '6750a1b2c3d4e5f6a7b8c9d0',
  service: 'commerce',
  action: 'commerce.order.list',
  permission: 'commerce.order.read',
  actor: { accountId: 'acc-1', personId: 'per-1', role: null, app: 'customer', sessionId: 's-1' },
  target: null,
  scope: null,
  changes: [],
  reason: null,
  result: 'denied',
  ip: '203.0.113.9',
  browser: null,
  requestId: 'req-1',
  occurredAt: '2026-12-03T09:00:00.000Z',
  recordedAt: '2026-12-03T09:00:00.100Z',
  contentHash: 'a'.repeat(64),
};

const securityEvent = {
  id: '6750a1b2c3d4e5f6a7b8c9d0',
  kind: 'identity.signIn.failed',
  counted: true,
  count: 3,
  accountId: null,
  personId: null,
  app: null,
  sessionId: null,
  ip: '2001:db8::/64',
  browser: null,
  requestId: null,
  firstAt: '2026-12-03T09:00:00.000Z',
  lastAt: '2026-12-03T09:00:40.000Z',
  recordedAt: '2026-12-03T09:01:10.000Z',
};

const CURSOR = '1764752400000.6750a1b2c3d4e5f6a7b8c9d0';
const REASON = 'a security check';

describe("audit's routes (D-486 rule 9, D-487)", () => {
  it('make one manifest and one OpenAPI document, of the Master app only', () => {
    expect(buildRouteManifest(AUDIT_ROUTES)).toHaveLength(3);
    expect(Object.keys(buildOpenApi(AUDIT_ROUTES, { title: 't', version: '1' }).paths)).toEqual([
      '/api/v1/audit/entries',
      '/api/v1/audit/request-logs',
      '/api/v1/audit/security-events',
    ]);
    for (const route of AUDIT_ROUTES) {
      expect(route.method).toBe('GET');
      expect(route.apps).toEqual(['master']);
      expect(route.summary, route.id).toMatch(/^[A-Z].+\.$/);
    }
  });

  it('are read with the authenticator and a fresh step-up, never by a sub-role', () => {
    expect(Object.values(auditPermissions)).toEqual([
      expect.objectContaining({
        name: 'audit.entries.read',
        scope: 'global',
        authenticator: true,
        stepUp: true,
        subRoleAllowed: false,
      }),
      expect.objectContaining({
        name: 'audit.security_events.read',
        scope: 'global',
        authenticator: true,
        stepUp: true,
        subRoleAllowed: false,
      }),
    ]);
    expect(auditRoutes.entries.permission).toBe(auditPermissions.entriesRead);
    expect(auditRoutes.securityEvents.permission).toBe(auditPermissions.securityEventsRead);
  });

  it('take a reason of 10 to 500 characters, trimmed', () => {
    const query = auditRoutes.entries.query;
    const reasonOf = (reason: string) => messages(query, { reason });
    expect(reasonOf('  too short ')).toEqual(['reason is 10 characters or more.']);
    expect(reasonOf('x'.repeat(AUDIT_REASON_MAX + 1))).toEqual([
      'reason is 500 characters or less.',
    ]);
    expect(reasonOf('checking a refund')).toBeUndefined();
    expect(messages(query, {})).toEqual(['reason is required.']);
  });

  it('take a cursor only as the next of a page, and times only in UTC', () => {
    expect(AUDIT_CURSOR.test(CURSOR)).toBe(true);
    for (const cursor of [
      '1764752400000',
      'x.6750a1b2c3d4e5f6a7b8c9d0',
      '1.6750A1B2C3D4E5F6A7B8C9D0',
      `x${CURSOR}`,
      `${CURSOR}0`,
    ])
      expect(AUDIT_CURSOR.test(cursor), cursor).toBe(false);
    const query = auditRoutes.entries.query;
    expect(messages(query, { reason: REASON, cursor: CURSOR })).toBeUndefined();
    expect(messages(query, { reason: REASON, cursor: 'next' })).toEqual([
      'cursor is the next of the page before.',
    ]);
    expect(messages(query, { reason: REASON, cursor: 1 })).toEqual(['cursor is text.']);
    for (const key of ['from', 'to'])
      expect(
        messages(auditRoutes.securityEvents.query, {
          reason: REASON,
          [key]: '2026-12-03T09:00:00+05:30',
        }),
      ).toEqual([`${key} is an ISO date and time in UTC.`]);
    expect(messages(query, { reason: REASON, nothing: 'x' })).toHaveLength(1);
  });

  it.each([
    ['entries', 'accountId', 64],
    ['entries', 'requestId', 64],
    ['entries', 'action', 128],
    ['entries', 'targetType', 64],
    ['entries', 'targetId', 64],
    ['securityEvents', 'accountId', 64],
    ['securityEvents', 'kind', 128],
  ] as const)('the %s filter %s is text of 1 to %i characters', (route, key, max) => {
    const query = auditRoutes[route].query;
    const filterOf = (value: unknown) => messages(query, { reason: REASON, [key]: value });
    expect(filterOf('x')).toBeUndefined();
    expect(filterOf('x'.repeat(max))).toBeUndefined();
    expect(filterOf('')).toEqual([`${key} must not be empty.`]);
    expect(filterOf('x'.repeat(max + 1))).toEqual([`${key} is ${String(max)} characters or less.`]);
    expect(filterOf(7)).toEqual([`${key} is text.`]);
  });

  it('read an entry with its target and scope, and its times only in UTC', () => {
    expect(
      auditEntryItemSchema.safeParse({
        ...entry,
        target: { type: 'order', id: 'ord-1' },
        scope: { type: 'seller', id: 'sel-1' },
      }).success,
    ).toBe(true);
    for (const key of ['occurredAt', 'recordedAt'])
      expect(messages(auditEntryItemSchema, { ...entry, [key]: '2026-12-03' })).toEqual([
        `${key} is an ISO date and time in UTC.`,
      ]);
    for (const key of ['firstAt', 'lastAt', 'recordedAt'])
      expect(messages(securityEventItemSchema, { ...securityEvent, [key]: '2026-12-03' })).toEqual([
        `${key} is an ISO date and time in UTC.`,
      ]);
  });

  it('answer pages of at most 50, the next cursor or null', () => {
    expect(
      auditEntriesPageSchema.safeParse({ items: [entry], next: null, lostDays: [] }).success,
    ).toBe(true);
    expect(
      auditEntriesPageSchema.safeParse({
        items: Array.from({ length: AUDIT_PAGE_SIZE + 1 }, () => entry),
        next: null,
        lostDays: [],
      }).success,
    ).toBe(false);
    expect(
      securityEventsPageSchema.safeParse({ items: [securityEvent], next: CURSOR }).success,
    ).toBe(true);
  });

  it('D-487 rule 3: an entries page names its lost days, as dates, 32 at most', () => {
    const page = (lostDays: unknown) =>
      auditEntriesPageSchema.safeParse({ items: [], next: null, lostDays }).success;
    expect(page(['2026-11-05', '2026-11-04'])).toBe(true);
    expect(page(Array.from({ length: AUDIT_READ_WINDOW_DAYS + 1 }, () => '2026-11-05'))).toBe(true);
    expect(page(Array.from({ length: AUDIT_READ_WINDOW_DAYS + 2 }, () => '2026-11-05'))).toBe(
      false,
    );
    for (const wrong of [['5 Nov'], ['2026-11-05T00:00:00.000Z'], ['2026-13-01'], undefined]) {
      expect(page(wrong), String(wrong)).toBe(false);
    }
    // A wrong day says what a day is.
    expect(
      messages(auditEntriesPageSchema, { items: [], next: null, lostDays: ['5 Nov'] }),
    ).toEqual(['A lost day is a date like 2026-12-01.']);
  });
});
