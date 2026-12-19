import type { Server } from 'node:http';

import { settingsFacadeOf, type SettingState } from '@beautinique/backend-events';
import {
  AppError,
  createFacadeClient,
  inProcessTransport,
  type Actor,
  type FacadeResolver,
  type Grant,
} from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  APP_HEADER,
  APP_VERSION_HEADER,
  APPS,
  gatewayPermissions,
  gatewayRoutes,
  RATE_LIMIT_CLASSES,
  SESSION_COOKIES,
  settingsPageSchema,
  type Service,
} from '@beautinique/shared-contracts';
import { afterEach, describe, expect, test } from 'vitest';

import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { CONTRACT_ROUTES } from '../src/routes.ts';
import {
  limitWords,
  nameWords,
  pingWords,
  releaseSettings,
  settingsRegistrations,
} from '../src/settings.ts';
import { originOf, testGate } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const SECRET = 'm'.repeat(40);
const NOW = new Date('2026-12-18T04:30:00.000Z');
const HOUR = 3_600_000;
const MINUTE = 60_000;

const grantOf = (permission: string): Grant => ({
  role: 'master',
  permission,
  scope: { type: 'global' },
  validFrom: NOW.getTime() - HOUR,
  validUntil: NOW.getTime() + HOUR,
});

const OWNER: Actor = {
  accountId: '64b000000000000000000001',
  personId: '64b000000000000000000003',
  app: 'master',
  sessionId: '64b000000000000000000002',
  deviceId: 'dev-1',
  authenticator: true,
  stepUpUntil: NOW.getTime() + 10 * MINUTE,
  grants: [
    ...Object.values(gatewayPermissions).map((permission) => grantOf(permission.name)),
    grantOf('identity.settings.change'),
  ],
};

const lockState: SettingState = {
  key: 'identity.signIn.lock.networkFailures',
  group: 'Sign-in lock',
  title: 'Wrong passwords from one network',
  description: 'Wrong passwords from one network on one account that lock it there.',
  unit: 'count',
  min: 1,
  max: 1000,
  value: 10,
  defaultValue: 10,
  source: 'default',
  changedAt: null,
  changedBy: null,
};

interface Asked {
  input: Record<string, unknown>;
  actor: Actor | undefined;
  requestId: string;
}

interface Fakes {
  /** Each service's settings; a service without an entry never answers. */
  states: Partial<Record<Service, SettingState[]>>;
  /** Who asked for the states, with which actor. */
  read: { service: Service; actor: Actor | undefined }[];
  set: Asked[];
  /** What a change answers, or throws. */
  change: (input: { key: string; value: number | null }) => SettingState;
}

function resolverOf(fakes: Fakes): FacadeResolver {
  const implementations = new Map<object, object>(
    (['identity', 'notify', 'media'] as const).map((service) => [
      settingsFacadeOf(service),
      {
        settingStates: (_input: unknown, call: { actor: Actor | undefined }) => {
          fakes.read.push({ service, actor: call.actor });
          const states = fakes.states[service];
          if (states === undefined) return new Promise(() => undefined);
          return Promise.resolve({ settings: states });
        },
        setSetting: (
          input: { key: string; value: number | null } & Record<string, unknown>,
          call: { actor: Actor | undefined; requestId: string },
        ) => {
          fakes.set.push({ input, actor: call.actor, requestId: call.requestId });
          return Promise.resolve(fakes.change(input));
        },
      },
    ]),
  );
  return ((facade: Parameters<FacadeResolver>[0]) =>
    createFacadeClient(
      facade,
      inProcessTransport(facade, implementations.get(facade) as never),
    )) as FacadeResolver;
}

describe("Master's settings on the gateway (SR-043, D-522)", () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  async function gateway(
    options: { actor?: Actor; services?: Service[]; fakes?: Partial<Fakes> } = {},
  ) {
    const fakes: Fakes = {
      states: { identity: [lockState], notify: [], media: [] },
      read: [],
      set: [],
      change: ({ key, value }) => ({
        ...lockState,
        key,
        value: value ?? lockState.defaultValue,
        source: value === null ? 'default' : 'set',
        changedAt: NOW.toISOString(),
        changedBy: OWNER.accountId,
      }),
      ...options.fakes,
    };
    const actor = options.actor ?? OWNER;
    const logger = memoryLogger();
    const clock = createFakeClock(NOW);
    const served = await serve(
      createGatewayApp({
        checks: () => [],
        secrets: [['master', SECRET]],
        proxyHops: 0,
        origins: [],
        gate: testGate(CONTRACT_ROUTES, { authenticate: () => Promise.resolve({ actor }) }),
        own: (kit) =>
          settingsRegistrations(kit, {
            facades: resolverOf(fakes),
            services: options.services ?? ['logs', 'notify', 'audit', 'identity', 'media'],
            clock,
            logger,
            answerMs: 50,
          }),
        onDenied: () => Promise.resolve(),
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
    return { fakes, logger, call };
  }

  const pathOf = (key: string) => gatewayRoutes.setSetting.path.replace(':key', key);
  const REASON = 'The lock is too loose for the sale.';

  test('gives each owner service’s settings in the order of the list, with the reader as the actor, and the release ones', async () => {
    const { call, fakes } = await gateway();
    const { status, json } = await call('GET', gatewayRoutes.settings.path);
    expect(status).toBe(200);
    const page = settingsPageSchema.parse(json);
    expect(page.at).toBe(NOW.toISOString());
    expect(page.services).toEqual([
      { service: 'identity', state: 'answered', settings: [lockState] },
      { service: 'notify', state: 'answered', settings: [] },
      { service: 'media', state: 'answered', settings: [] },
    ]);
    expect(page.release).toEqual(releaseSettings());
    expect(fakes.read.map((read) => [read.service, read.actor?.accountId])).toEqual([
      ['identity', OWNER.accountId],
      ['notify', OWNER.accountId],
      ['media', OWNER.accountId],
    ]);
  });

  test('a service that does not answer says so, and the page still loads; a service not joined is left out', async () => {
    const { call, logger } = await gateway({ fakes: { states: { identity: [lockState] } } });
    const page = settingsPageSchema.parse((await call('GET', gatewayRoutes.settings.path)).json);
    expect(page.services).toEqual([
      { service: 'identity', state: 'answered', settings: [lockState] },
      { service: 'notify', state: 'not_answering' },
      { service: 'media', state: 'not_answering' },
    ]);
    expect(logger.warnings.map((warning) => warning.fields['service'])).toEqual([
      'notify',
      'media',
    ]);
    const alone = await gateway({ services: ['logs', 'notify'] });
    const only = settingsPageSchema.parse(
      (await alone.call('GET', gatewayRoutes.settings.path)).json,
    );
    expect(only.services.map((part) => part.service)).toEqual(['notify']);
  });

  test('a change goes to the service of its key, with the caller as the call’s actor, the reason and where from', async () => {
    const { call, fakes } = await gateway();
    const answer = await call('PUT', pathOf(lockState.key), { value: 5, reason: `  ${REASON} ` });
    expect(answer.status).toBe(200);
    expect(answer.json).toMatchObject({ key: lockState.key, value: 5, source: 'set' });
    expect(fakes.set).toEqual([
      {
        input: {
          key: lockState.key,
          value: 5,
          reason: REASON,
          ip: expect.any(String) as string,
          browser: `Mozilla/5.0 ${'x'.repeat(600)}`.slice(0, 512),
        },
        actor: OWNER,
        requestId: expect.any(String) as string,
      },
    ]);
    const reset = await call('PUT', pathOf(lockState.key), { value: null, reason: REASON });
    expect(reset.json).toMatchObject({ value: 10, source: 'default' });
    expect(fakes.set[1]?.input['value']).toBeNull();
  });

  test('the service’s refusal is the answer: its permission and its fresh code are its own (SR-071)', async () => {
    const { call } = await gateway({
      fakes: {
        change: () => {
          throw new AppError({
            status: 403,
            code: 'STEP_UP_REQUIRED',
            message: 'Enter your authenticator code to continue.',
          });
        },
      },
    });
    const refused = await call('PUT', pathOf(lockState.key), { value: 5, reason: REASON });
    expect(refused.status).toBe(403);
    expect(refused.json).toMatchObject({ error: { code: 'STEP_UP_REQUIRED' } });
  });

  test('a key of a service with no settings here, or not joined, is a 404; a bad key, value or reason a 400', async () => {
    const { call, fakes } = await gateway();
    for (const key of ['gateway.rateLimit.total', 'audit.day.close', 'logs.keepDays']) {
      expect((await call('PUT', pathOf(key), { value: 5, reason: REASON })).status, key).toBe(404);
    }
    expect((await call('PUT', pathOf('Identity.x'), { value: 5, reason: REASON })).status).toBe(
      400,
    );
    expect((await call('PUT', pathOf(lockState.key), { value: 1.5, reason: REASON })).status).toBe(
      400,
    );
    expect((await call('PUT', pathOf(lockState.key), { value: '5', reason: REASON })).status).toBe(
      400,
    );
    expect((await call('PUT', pathOf(lockState.key), { value: 5, reason: ' short ' })).status).toBe(
      400,
    );
    expect((await call('PUT', pathOf(lockState.key), { value: 5 })).status).toBe(400);
    const alone = await gateway({ services: ['logs', 'notify'] });
    expect(
      (await alone.call('PUT', pathOf(lockState.key), { value: 5, reason: REASON })).status,
    ).toBe(404);
    expect(fakes.set).toEqual([]);
    expect(alone.fakes.set).toEqual([]);
  });

  test('the page and a change need the page’s read permission', async () => {
    const none: Actor = {
      ...OWNER,
      grants: OWNER.grants.filter((grant) => grant.permission !== 'gateway.settings.read'),
    };
    const { call, fakes } = await gateway({ actor: none });
    expect((await call('GET', gatewayRoutes.settings.path)).status).toBe(403);
    expect((await call('PUT', pathOf(lockState.key), { value: 5, reason: REASON })).status).toBe(
      403,
    );
    expect(fakes.read).toEqual([]);
    expect(fakes.set).toEqual([]);
  });
});

describe('the gateway’s own settings, which change with a release (D-522)', () => {
  test('a limit and a name in words', () => {
    expect(limitWords({ limit: 300, windowMs: MINUTE })).toBe('300 a minute');
    expect(limitWords({ limit: 20, windowMs: 10 * MINUTE })).toBe('20 in 10 minutes');
    expect(limitWords({ limit: 10, windowMs: HOUR })).toBe('10 an hour');
    expect(limitWords({ limit: 5, windowMs: 24 * HOUR })).toBe('5 a day');
    expect(limitWords({ limit: 7, windowMs: 90 * MINUTE })).toBe('7 in 90 minutes');
    expect(limitWords({ limit: 7, windowMs: 1_500 })).toBe('7 in 1500 ms');
    expect(nameWords('sign-in')).toBe('Sign in');
    expect(nameWords('support-desk')).toBe('Support desk');
    expect(nameWords('read')).toBe('Read');
    expect(pingWords(10)).toBe('Every 10 minutes');
    expect(pingWords(1)).toBe('Every minute');
    expect(pingWords(0)).toBe('Off');
  });

  test('are the rate limits, line by line for each class, the oldest version of each app and the wake ping', () => {
    const release = releaseSettings();
    expect(release.map((setting) => [setting.key, setting.group])).toEqual([
      ['gateway.rateLimit.network', 'Request limits'],
      ['gateway.rateLimit.account', 'Request limits'],
      ['gateway.rateLimit.total', 'Request limits'],
      ['gateway.rateLimit.fallback', 'Request limits'],
      ['gateway.appVersion.minimum', 'App versions'],
      ['gateway.wake.pingMinutes', 'Wake'],
    ]);
    const classes = Object.keys(RATE_LIMIT_CLASSES).length;
    expect(release[0]?.lines).toHaveLength(classes);
    expect(release[0]?.lines[0]).toEqual({ label: 'Read', value: '300 a minute' });
    expect(release[1]?.lines.find((line) => line.label === 'Write')).toEqual({
      label: 'Write',
      value: '60 a minute',
    });
    expect(release[2]?.lines).toEqual([{ label: 'All routes', value: '600 a minute' }]);
    expect(release[4]?.lines).toEqual(
      APPS.map((app) => ({ label: nameWords(app), value: '0.0.0' })),
    );
    expect(release[5]?.lines).toEqual([{ label: 'An app in use', value: 'Every 10 minutes' }]);
    expect(settingsPageSchema.shape.release.safeParse(release).success).toBe(true);
  });
});
