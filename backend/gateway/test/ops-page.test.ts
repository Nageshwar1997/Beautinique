import type { Server } from 'node:http';

import { opsFacadeOf, type ServiceOps } from '@beautinique/backend-events';
import {
  createFacadeClient,
  inProcessTransport,
  serviceUnavailable,
  type Actor,
  type FacadeResolver,
  type Grant,
} from '@beautinique/backend-server-kit';
import { auditFacade } from '@beautinique/service-audit/facade';
import { logsFacade } from '@beautinique/service-logs/facade';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  APP_HEADER,
  APP_VERSION_HEADER,
  gatewayPermissions,
  gatewayRoutes,
  opsStatusSchema,
  SESSION_COOKIES,
  type Service,
} from '@beautinique/shared-contracts';
import { afterEach, describe, expect, test } from 'vitest';

import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { opsRegistrations, opsServicesOf } from '../src/ops-page.ts';
import { CONTRACT_ROUTES } from '../src/routes.ts';
import { originOf, testGate } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const SECRET = 'm'.repeat(40);
const NOW = new Date('2026-12-14T06:30:00.000Z');
const HOUR = 3_600_000;
const EVENT_ID = 'a'.repeat(24);

const grantOf = (permission: string): Grant => ({
  role: 'master',
  permission,
  scope: { type: 'global' },
  validFrom: NOW.getTime() - HOUR,
  validUntil: NOW.getTime() + HOUR,
});

const OWNER: Actor = {
  accountId: '64b000000000000000000001',
  personId: 'per-1',
  app: 'master',
  sessionId: '64b000000000000000000002',
  deviceId: 'dev-1',
  authenticator: true,
  grants: Object.values(gatewayPermissions).map((permission) => grantOf(permission.name)),
};
// The Head of Operations later (ST-5): the page and the retries, never the backup.
const NO_BACKUP: Actor = {
  ...OWNER,
  grants: OWNER.grants.filter((grant) => grant.permission !== 'gateway.backup.record'),
};

const ops: ServiceOps = {
  lastSweepAt: '2026-12-14T06:29:00.000Z',
  dailyJobs: [{ kind: 'audit.day.close', lastDoneDay: '2026-12-13', state: 'running' }],
  deadLetters: { open: 0, items: [] },
  failedTimers: [],
};

interface Fakes {
  audit: Record<string, unknown>[];
  backups: Record<string, unknown>[];
  retried: { service: Service; method: string; input: unknown }[];
  /** What each service's ops facade does; a missing one never answers. */
  state: Partial<Record<Service, () => Promise<ServiceOps>>>;
  tried: boolean;
  auditDown: boolean;
}

function resolverOf(fakes: Fakes): FacadeResolver {
  const implementations = new Map<object, object>([
    [
      auditFacade,
      {
        recordAction: (input: Record<string, unknown>) => {
          if (fakes.auditDown) return Promise.reject(serviceUnavailable(5));
          fakes.audit.push(input);
          return Promise.resolve(null);
        },
        recordDenied: () => Promise.resolve(null),
      },
    ],
    [
      logsFacade,
      {
        opsRecords: () =>
          Promise.resolve({
            wakes: [{ bootedAt: '2026-12-14T06:00:00.000Z', sweptAt: null, version: 'laptop' }],
            backup: null,
          }),
        recordBackup: (input: Record<string, unknown>) => {
          fakes.backups.push(input);
          return Promise.resolve(null);
        },
      },
    ],
  ]);
  for (const service of ['audit', 'identity', 'media', 'notify'] as const) {
    implementations.set(opsFacadeOf(service), {
      opsState: () => fakes.state[service]?.() ?? new Promise(() => undefined),
      opsRetryDelivery: (input: unknown) => {
        fakes.retried.push({ service, method: 'delivery', input });
        return Promise.resolve(fakes.tried);
      },
      opsRetryTimer: (input: unknown) => {
        fakes.retried.push({ service, method: 'timer', input });
        return Promise.resolve(fakes.tried);
      },
    });
  }
  return ((facade: Parameters<FacadeResolver>[0]) =>
    createFacadeClient(
      facade,
      inProcessTransport(facade, implementations.get(facade) as never),
    )) as FacadeResolver;
}

describe("the owner's ops page on the gateway (D-508)", () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  async function gateway(actor: Actor = OWNER, change: Partial<Fakes> = {}) {
    const fakes: Fakes = {
      audit: [],
      backups: [],
      retried: [],
      state: {
        audit: () => Promise.resolve(ops),
        identity: () => Promise.resolve({ ...ops, dailyJobs: [] }),
        media: () => Promise.reject(new Error('media is down')),
      },
      tried: true,
      auditDown: false,
      ...change,
    };
    const logger = memoryLogger();
    const clock = createFakeClock(NOW);
    const denied: string[] = [];
    const facades = resolverOf(fakes);
    const served = await serve(
      createGatewayApp({
        checks: () => [],
        secrets: [['master', SECRET]],
        proxyHops: 0,
        origins: [],
        gate: testGate(CONTRACT_ROUTES, {
          authenticate: () => Promise.resolve({ actor }),
        }),
        own: (kit) =>
          opsRegistrations(kit, {
            facades,
            // Notify never answers here: it is left out after the wait.
            services: ['audit', 'identity', 'media', 'notify'],
            clock,
            logger,
            answerMs: 50,
          }),
        onDenied: (call) => {
          denied.push(call.routeId);
          return Promise.resolve();
        },
        clock,
        logger,
      }),
    );
    server = served.server;
    const call = async (method: string, path: string, body?: unknown) => {
      const answer = await fetch(`${served.base}${path}`, {
        method,
        headers: {
          [EDGE_SECRET_HEADER]: SECRET,
          [APP_HEADER]: 'master',
          [APP_VERSION_HEADER]: '1.0.0',
          cookie: `${SESSION_COOKIES.access}=${'t'.repeat(40)}`,
          origin: originOf('master'),
          'user-agent': `Mozilla/5.0 ${'x'.repeat(600)}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await answer.text();
      return {
        status: answer.status,
        json: (text === '' ? undefined : JSON.parse(text)) as Record<string, never>,
      };
    };
    return { fakes, logger, denied, call };
  }

  test("gives each service's part, or that it did not answer, with the wakes and the backup", async () => {
    const { call, logger } = await gateway();

    const { status, json } = await call('GET', gatewayRoutes.opsStatus.path);

    expect(status).toBe(200);
    expect(opsStatusSchema.parse(json)).toEqual({
      at: NOW.toISOString(),
      records: {
        state: 'answered',
        wakes: [{ bootedAt: '2026-12-14T06:00:00.000Z', sweptAt: null, version: 'laptop' }],
        backup: null,
      },
      services: [
        { service: 'audit', state: 'answered', ops },
        { service: 'identity', state: 'answered', ops: { ...ops, dailyJobs: [] } },
        { service: 'media', state: 'not_answering' },
        { service: 'notify', state: 'not_answering' },
      ],
    });
    expect(logger.warnings.map((warning) => warning.fields['service'])).toEqual([
      'media',
      'notify',
    ]);
  });

  test('a dead letter: audited first with who and from where, then its producer tries it', async () => {
    const { call, fakes } = await gateway();
    const body = { producer: 'identity', eventId: EVENT_ID, subscriber: 'audit' };

    expect((await call('POST', gatewayRoutes.retryDeadLetter.path, body)).status).toBe(204);

    expect(fakes.audit).toEqual([
      {
        action: 'gateway.deadLetter.retried',
        actor: {
          accountId: OWNER.accountId,
          personId: OWNER.personId,
          role: 'master',
          app: 'master',
          sessionId: OWNER.sessionId,
        },
        target: { type: 'deadLetter', id: EVENT_ID },
        scope: { type: 'global' },
        changes: [
          { field: 'subscriber', shown: true, before: 'audit', after: 'audit' },
          { field: 'status', shown: true, before: 'dead', after: 'pending' },
        ],
        requestId: expect.any(String) as string,
        ip: expect.any(String) as string,
        browser: `Mozilla/5.0 ${'x'.repeat(600)}`.slice(0, 512),
        at: NOW.toISOString(),
      },
    ]);
    expect(fakes.retried).toEqual([
      {
        service: 'identity',
        method: 'delivery',
        input: { eventId: EVENT_ID, subscriber: 'audit' },
      },
    ]);
  });

  test('nothing to try is a 409; a producer that is not joined is not asked, nor audited', async () => {
    const { call, fakes } = await gateway(OWNER, { tried: false });
    const body = { producer: 'identity', eventId: EVENT_ID, subscriber: 'audit' };

    expect(await call('POST', gatewayRoutes.retryDeadLetter.path, body)).toMatchObject({
      status: 409,
      json: { error: { code: 'GATEWAY_NOTHING_TO_RETRY' } },
    });
    // The try was audited: the entry is of the try, before its answer.
    expect(fakes.audit).toHaveLength(1);

    const { call: other, fakes: none } = await gateway();
    expect(
      (await other('POST', gatewayRoutes.retryDeadLetter.path, { ...body, producer: 'commerce' }))
        .status,
    ).toBe(409);
    expect(none.audit).toEqual([]);
    expect(none.retried).toEqual([]);
  });

  test("a failed timer: audited, then tried by its own service, which keeps its chain's order", async () => {
    const { call, fakes } = await gateway();
    const body = { service: 'audit', kind: 'audit.day.close', ref: '2026-12-12' };

    expect((await call('POST', gatewayRoutes.retryFailedTimer.path, body)).status).toBe(204);

    expect(fakes.audit[0]).toMatchObject({
      action: 'gateway.failedTimer.retried',
      target: { type: 'timer', id: 'audit.day.close' },
      changes: [
        { field: 'ref', shown: true, before: '2026-12-12', after: '2026-12-12' },
        { field: 'status', shown: true, before: 'failed', after: 'pending' },
      ],
    });
    expect(fakes.retried).toEqual([
      { service: 'audit', method: 'timer', input: { kind: 'audit.day.close', ref: '2026-12-12' } },
    ]);
    expect(
      (await call('POST', gatewayRoutes.retryFailedTimer.path, { ...body, service: 'logs' }))
        .status,
    ).toBe(409);
  });

  test("the backup's day: today or before, audited with its day and not its note, then kept", async () => {
    const { call, fakes } = await gateway();

    expect(
      await call('PUT', gatewayRoutes.recordBackup.path, { day: '2026-12-15', note: '' }),
    ).toMatchObject({ status: 422, json: { error: { code: 'GATEWAY_BACKUP_DAY_AHEAD' } } });
    expect(
      (await call('PUT', gatewayRoutes.recordBackup.path, { day: '2026-12-14', note: ' Atlas ' }))
        .status,
    ).toBe(204);

    expect(fakes.audit).toEqual([
      expect.objectContaining({
        action: 'gateway.backup.recorded',
        target: { type: 'backup', id: '2026-12-14' },
        changes: [
          { field: 'day', shown: true, before: null, after: '2026-12-14' },
          { field: 'note', shown: false },
        ],
      }),
    ]);
    expect(fakes.backups).toEqual([{ day: '2026-12-14', note: 'Atlas' }]);
  });

  test('audit down: a 503 and the work is not done', async () => {
    const { call, fakes } = await gateway(OWNER, { auditDown: true });

    expect(
      (await call('PUT', gatewayRoutes.recordBackup.path, { day: '2026-12-13', note: '' })).status,
    ).toBe(503);
    expect(fakes.backups).toEqual([]);
  });

  test('a person without the permission is refused, and the refusal goes to audit', async () => {
    const { call, fakes, denied } = await gateway(NO_BACKUP);

    expect(
      (await call('PUT', gatewayRoutes.recordBackup.path, { day: '2026-12-13', note: '' })).status,
    ).toBe(403);
    expect(denied).toEqual(['gateway.backup.record']);
    expect(fakes.backups).toEqual([]);
    expect((await call('GET', gatewayRoutes.opsStatus.path)).status).toBe(200);
  });
});

describe('the services of the page', () => {
  test('are the joined ones that say they give their part, in their order', () => {
    expect(
      opsServicesOf([
        { service: 'logs' },
        { service: 'notify', ops: true },
        { service: 'audit', ops: true },
      ]),
    ).toEqual(['notify', 'audit']);
  });
});
