import { describe, expect, it } from 'vitest';

import {
  APPS,
  auditRoutes,
  buildRouteManifest,
  defineRoute,
  CLIENT_ERROR_MAX_BYTES,
  clientErrorBody,
  LOGS_CURSOR,
  LOGS_PAGE_SIZE,
  LOGS_ROUTES,
  logsPermissions,
  logsRoutes,
  RATE_LIMIT_CLASSES,
  requestLogLineSchema,
  requestLogsPageSchema,
  requestLogSummarySchema,
} from '../src/index.ts';

const messages = (
  schema: { safeParse(value: unknown): { error?: { issues: { message: string }[] } } },
  value: unknown,
) => schema.safeParse(value).error?.issues.map((issue) => issue.message);

const report = {
  kind: 'error',
  pageLoadId: 'pl_12345678',
  route: '/orders/:id',
  type: 'TypeError',
  message: 'x is undefined',
  appVersion: '1.2.3',
  deviceAt: '2026-12-10T01:00:00.000Z',
};

const line = {
  kind: 'request',
  at: '2026-12-10T01:00:00.000Z',
  requestId: 'req-1',
  method: 'GET',
  route: '/api/v1/audit/entries',
  status: 200,
  durationMs: 12,
  ip: '203.0.113.9',
  app: 'master',
};

const summary = {
  kind: 'summary',
  of: 'rejected',
  network: '203.0.113.9',
  route: '/*',
  count: 140,
  firstAt: '2026-12-10T01:00:00.000Z',
  lastAt: '2026-12-10T01:00:59.000Z',
};

describe("logs' routes (SR-099, D-402, D-493)", () => {
  it('take the errors of every app, public, in their own class of rate limit', () => {
    expect(buildRouteManifest(LOGS_ROUTES)).toHaveLength(1);
    const route = logsRoutes.clientErrors;
    expect(route).toMatchObject({
      method: 'POST',
      path: '/api/v1/logs/client-errors',
      permission: 'public',
      rateLimit: 'client-error',
      status: 204,
    });
    expect(route.apps).toEqual(APPS);
    expect(RATE_LIMIT_CLASSES['client-error']).toEqual({ failClosed: false });
    expect(CLIENT_ERROR_MAX_BYTES).toBe(4096);
    expect(route.bodyLimitBytes).toBe(CLIENT_ERROR_MAX_BYTES);
  });

  it('a limit of the body is a whole number of bytes, on a route with a body only', () => {
    const base = {
      id: 'logs.client_errors.create',
      method: 'POST',
      path: '/api/v1/logs/client-errors',
      summary: 'An error.',
      apps: ['customer'],
      permission: 'public',
      rateLimit: 'client-error',
      response: logsRoutes.clientErrors.response,
      status: 204,
    } as const;
    expect(() => defineRoute({ ...base, bodyLimitBytes: 10 })).toThrow(
      'has a limit of the body but no body',
    );
    for (const bodyLimitBytes of [0, 1.5])
      expect(() => defineRoute({ ...base, body: clientErrorBody, bodyLimitBytes })).toThrow(
        'not a whole number of bytes from 1',
      );
    expect(defineRoute({ ...base, body: clientErrorBody, bodyLimitBytes: 1 }).bodyLimitBytes).toBe(
      1,
    );
    expect(defineRoute({ ...base, body: clientErrorBody }).bodyLimitBytes).toBeUndefined();
  });

  it('take an error only in its strict shape', () => {
    const body = logsRoutes.clientErrors.body;
    expect(messages(body, report)).toBeUndefined();
    expect(messages(body, { ...report, kind: 'csp', stack: 'at a (b.js:1:2)' })).toBeUndefined();
    expect(messages(body, { ...report, route: '/orders?id=1' })).toEqual([
      'route is the template of the path, with no query.',
    ]);
    expect(messages(body, { ...report, message: 'x'.repeat(301) })).toEqual([
      'message is 300 characters or less.',
    ]);
    expect(messages(body, { ...report, stack: 'x'.repeat(2001) })).toEqual([
      'stack is 2000 characters or less.',
    ]);
    expect(messages(body, { ...report, pageLoadId: 'short' })).toEqual([
      'pageLoadId is 8 to 64 letters, digits, _ and -.',
    ]);
    expect(messages(body, { ...report, appVersion: '1.2' })).toEqual([
      'appVersion is MAJOR.MINOR.PATCH.',
    ]);
    expect(messages(body, { ...report, kind: 'warning' })).toEqual(['kind is error or csp.']);
    expect(messages(body, { ...report, type: '' })).toEqual(['type must not be empty.']);
    expect(messages(body, { ...report, url: 'https://x.test' })).toHaveLength(1);
  });

  it('are read by the owner only, with the authenticator and a fresh step-up, through audit', () => {
    expect(logsPermissions.requestsRead).toMatchObject({
      name: 'logs.requests.read',
      scope: 'global',
      authenticator: true,
      stepUp: true,
      subRoleAllowed: false,
    });
    const route = auditRoutes.requestLogs;
    expect(route.permission).toBe(logsPermissions.requestsRead);
    expect(route.apps).toEqual(['master']);
    expect(route.stepUp).toBe(true);
    const query = {
      reason: 'a failed order of a customer',
      from: '2026-12-10T00:00:00.000Z',
      to: '2026-12-10T02:00:00.000Z',
    };
    expect(messages(route.query, query)).toBeUndefined();
    expect(messages(route.query, { ...query, from: undefined })).toEqual([
      'from is an ISO date and time in UTC.',
    ]);
    expect(messages(route.query, { ...query, cursor: '1.6750a1b2c3d4e5f6a7b8c9d0.7' })).toBe(
      undefined,
    );
    expect(messages(route.query, { ...query, cursor: '1.6750a1b2c3d4e5f6a7b8c9d0' })).toEqual([
      'cursor is the next of the page before.',
    ]);
  });

  it('take a cursor of a chunk and a line only', () => {
    expect(LOGS_CURSOR.test('1765328400000.6750a1b2c3d4e5f6a7b8c9d0.999')).toBe(true);
    for (const cursor of ['1.6750a1b2c3d4e5f6a7b8c9d0.', 'x.6750a1b2c3d4e5f6a7b8c9d0.1', '1.x.1'])
      expect(LOGS_CURSOR.test(cursor), cursor).toBe(false);
  });

  it('answer pages of lines and summaries, of at most 100', () => {
    expect(messages(requestLogsPageSchema, { items: [line, summary], next: null })).toBe(undefined);
    expect(
      requestLogsPageSchema.safeParse({
        items: Array.from({ length: LOGS_PAGE_SIZE + 1 }, () => line),
        next: null,
      }).success,
    ).toBe(false);
    expect(
      requestLogsPageSchema.safeParse({ items: [{ ...line, query: 'x' }], next: null }).success,
    ).toBe(false);
  });
});

describe("logs' contracts at their edges (RULES RT-22)", () => {
  // Read in each test, so a contract that is not there fails the test and not the file.
  const body = () => logsRoutes.clientErrors.body;

  it('says what is missing, field by field', () => {
    for (const [key, message] of [
      ['pageLoadId', 'pageLoadId is required.'],
      ['route', 'route is required.'],
      ['type', 'type is required.'],
      ['message', 'message is required.'],
      ['appVersion', 'appVersion is required.'],
      ['deviceAt', 'deviceAt is an ISO date and time in UTC.'],
    ] as const) {
      expect(messages(body(), { ...report, [key]: undefined }), key).toEqual([message]);
    }
    expect(messages(body(), { ...report, stack: 7 })).toEqual(['stack is text.']);
    expect(messages(body(), { ...report, type: 'x'.repeat(65) })).toEqual([
      'type is 64 characters or less.',
    ]);
    expect(messages(body(), { ...report, deviceAt: '2026-12-10T06:30:00+05:30' })).toEqual([
      'deviceAt is an ISO date and time in UTC.',
    ]);
  });

  it('takes a route, a version and a page load only whole', () => {
    for (const route of ['orders/:id', 'x/orders'])
      expect(messages(body(), { ...report, route }), route).toEqual([
        'route is the template of the path, with no query.',
      ]);
    for (const appVersion of ['1.2.3.4', 'v1.2.3', '12345.1.1'])
      expect(messages(body(), { ...report, appVersion }), appVersion).toEqual([
        'appVersion is MAJOR.MINOR.PATCH.',
      ]);
    for (const appVersion of ['10.20.30', '1234.1.1', '1.1234.1', '1.1.1234'])
      expect(messages(body(), { ...report, appVersion }), appVersion).toBeUndefined();
    for (const pageLoadId of ['!page-load-1', 'page-load-1!', 'x'.repeat(65)])
      expect(messages(body(), { ...report, pageLoadId }), pageLoadId).toEqual([
        'pageLoadId is 8 to 64 letters, digits, _ and -.',
      ]);
    expect(messages(body(), { ...report, pageLoadId: 'x'.repeat(64) })).toBeUndefined();
  });

  it('takes a cursor with nothing before or after it', () => {
    const cursor = '1765328400000.6750a1b2c3d4e5f6a7b8c9d0.12';
    for (const wrong of [`x${cursor}`, `${cursor}x`])
      expect(LOGS_CURSOR.test(wrong), wrong).toBe(false);
  });

  it('reads every kind of line, and the short fields of a line at their limits', () => {
    for (const kind of ['request', 'rejected', 'wake', 'ping'])
      expect(messages(requestLogLineSchema, { ...line, kind }), kind).toBeUndefined();
    for (const of of ['rejected', 'wake', 'ping'])
      expect(messages(requestLogSummarySchema, { ...summary, of }), of).toBeUndefined();
    for (const [key, max] of [
      ['accountId', 64],
      ['agent', 80],
      ['errorCode', 64],
    ] as const) {
      expect(messages(requestLogLineSchema, { ...line, [key]: 'x'.repeat(max) }), key).toBe(
        undefined,
      );
      expect(
        requestLogLineSchema.safeParse({ ...line, [key]: 'x'.repeat(max + 1) }).success,
        key,
      ).toBe(false);
    }
  });

  it('says what each route is, in one line', () => {
    expect(logsRoutes.clientErrors.summary).toMatch(/^An error of the app.+.$/);
    expect(auditRoutes.requestLogs.summary).toMatch(/^A page of the request logs.+24 hours.+.$/);
  });

  it('a read of the request logs takes a window, a request id and a cursor, each checked', () => {
    const query = auditRoutes.requestLogs.query;
    const base = {
      reason: 'a failed order of a customer',
      from: '2026-12-10T00:00:00.000Z',
      to: '2026-12-10T02:00:00.000Z',
    };
    expect(messages(query, { ...base, to: undefined })).toEqual([
      'to is an ISO date and time in UTC.',
    ]);
    expect(messages(query, { ...base, requestId: '' })).toEqual(['requestId must not be empty.']);
    expect(messages(query, { ...base, requestId: 'x'.repeat(129) })).toEqual([
      'requestId is 128 characters or less.',
    ]);
    expect(messages(query, { ...base, requestId: 'x'.repeat(128) })).toBeUndefined();
    expect(messages(query, { ...base, cursor: 7 })).toEqual(['cursor is text.']);
  });
});
