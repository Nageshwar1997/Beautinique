import { createServerKit, type Actor } from '@beautinique/backend-server-kit';
import type { RequestLinesQuery } from '@beautinique/service-logs/facade';
import { createFakeClock } from '@beautinique/shared-clock';
import { logsPermissions } from '@beautinique/shared-contracts';
import { describe, expect, it } from 'vitest';

import type { AuditEntry } from '../src/entries.ts';
import type { Reader } from '../src/read.ts';
import { auditRegistrations, type RequestLogsPage } from '../src/routes.ts';
import { memoryLogger } from './utils/fixtures.ts';

const clock = createFakeClock(new Date('2026-12-10T06:00:00.000Z'));

const OWNER: Actor = {
  accountId: 'owner-1',
  personId: 'per-owner',
  app: 'master',
  sessionId: 'ses-owner',
  deviceId: 'dev-owner',
  authenticator: true,
  stepUpUntil: clock.now().getTime() + 10 * 60_000,
  grants: [
    {
      role: 'master',
      permission: logsPermissions.requestsRead.name,
      scope: { type: 'global' as const },
    },
  ],
};

const PAGE: RequestLogsPage = {
  items: [
    {
      kind: 'request',
      at: '2026-12-10T05:00:00.000Z',
      requestId: 'req-1',
      method: 'GET',
      route: '/api/v1/audit/entries',
      status: 200,
      durationMs: 5,
      ip: '203.0.113.7',
    },
  ],
  next: null,
};

const WINDOW = { from: '2026-12-10T04:00:00.000Z', to: '2026-12-10T06:00:00.000Z' };
const reason = 'a failed order of a customer';

function setup(options: { failWrites?: boolean } = {}) {
  const written: AuditEntry[] = [];
  const asked: { query: RequestLinesQuery; requestId: string }[] = [];
  const kit = createServerKit({ clock, logger: memoryLogger(), actorOf: () => undefined });
  const registrations = auditRegistrations({
    kit,
    reader: {} as Reader,
    clock,
    writeEntry: (entry) => {
      if (options.failWrites === true) return Promise.reject(new Error('audit is down'));
      written.push(entry);
      return Promise.resolve();
    },
    requestLines: (query, requestId) => {
      asked.push({ query, requestId });
      return Promise.resolve(PAGE);
    },
  });
  const route = registrations.find((one) => one.route.id === 'audit.request_logs.list');
  const call = async (query: Readonly<Record<string, string>>, actor: Actor | 'none' = OWNER) =>
    (await route?.run({
      params: {},
      query,
      body: undefined,
      headers: { 'x-beautinique-client-ip': '198.51.100.4', 'user-agent': 'Mozilla/5.0' },
      requestId: 'req-read',
      actor: actor === 'none' ? undefined : actor,
    })) as { status: number; body: unknown };
  return { call, written, asked };
}

describe('the read of the request logs (SR-100, D-402, D-493)', () => {
  it("writes the read's entry first, with why and the filters by name, then asks logs", async () => {
    const { call, written, asked } = setup();
    const answer = await call({ reason, ...WINDOW, requestId: 'req-1' });

    expect(answer).toMatchObject({ status: 200, body: PAGE });
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({
      service: 'audit',
      action: 'audit.requestLogs.read',
      reason,
      actor: { accountId: 'owner-1', role: 'master', app: 'master' },
      changes: [
        { field: 'from', shown: false },
        { field: 'requestId', shown: false },
        { field: 'to', shown: false },
      ],
      ip: '198.51.100.4',
      requestId: 'req-read',
    });
    expect(asked).toEqual([{ query: { ...WINDOW, requestId: 'req-1' }, requestId: 'req-read' }]);
  });

  it('passes the cursor on, and leaves out what was not given', async () => {
    const { call, asked } = setup();
    const cursor = '1765328400000.6750a1b2c3d4e5f6a7b8c9d0.12';
    await call({ reason, ...WINDOW, cursor });
    expect(asked[0]?.query).toEqual({ ...WINDOW, cursor });
  });

  it.each([
    [{ from: WINDOW.to, to: WINDOW.from }, 'to is after from.'],
    [{ from: WINDOW.from, to: WINDOW.from }, 'to is after from.'],
    [
      { from: '2026-12-09T05:59:59.999Z', to: '2026-12-10T06:00:00.000Z' },
      'The window is 24 hours or less.',
    ],
  ])(
    'a window of more than 24 hours, or backwards, is a 400 and reads nothing: %j',
    async (window, message) => {
      const { call, written, asked } = setup();
      const answer = await call({ reason, ...window });
      expect(answer.status).toBe(400);
      expect(answer.body).toMatchObject({
        error: { code: 'VALIDATION_FAILED', details: { issues: [{ path: 'query.to', message }] } },
      });
      expect(written).toEqual([]);
      expect(asked).toEqual([]);
    },
  );

  it('a window of exactly 24 hours is fine', async () => {
    const { call } = setup();
    const answer = await call({
      reason,
      from: '2026-12-09T06:00:00.000Z',
      to: '2026-12-10T06:00:00.000Z',
    });
    expect(answer.status).toBe(200);
  });

  it('no actor is a 401, no fresh step-up a 403, and no permission a 403: nothing is read', async () => {
    const { call, asked } = setup();
    expect((await call({ reason, ...WINDOW }, 'none')).status).toBe(401);
    const stale = { ...OWNER, stepUpUntil: clock.now().getTime() };
    expect((await call({ reason, ...WINDOW }, stale)).status).toBe(403);
    expect((await call({ reason, ...WINDOW }, { ...OWNER, grants: [] })).status).toBe(403);
    expect(asked).toEqual([]);
  });

  it('an entry that cannot be written is an error, and nothing is read (SR-100 rule 4)', async () => {
    const { call, asked } = setup({ failWrites: true });
    const answer = await call({ reason, ...WINDOW });
    expect(answer.status).toBe(500);
    expect(asked).toEqual([]);
  });
});
