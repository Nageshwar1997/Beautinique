import type { Server } from 'node:http';

import { killSwitchesFacadeOf, type KillSwitchState } from '@beautinique/backend-events';
import {
  createFacadeClient,
  inProcessTransport,
  type Actor,
  type FacadeResolver,
  type Grant,
} from '@beautinique/backend-server-kit';
import { notifyFacade } from '@beautinique/service-notify/facade';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  APP_HEADER,
  APP_VERSION_HEADER,
  gatewayPermissions,
  gatewayRoutes,
  killSwitchesSchema,
  SESSION_COOKIES,
  type Service,
} from '@beautinique/shared-contracts';
import { afterEach, describe, expect, test } from 'vitest';

import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { killSwitchRegistrations } from '../src/kill-switches.ts';
import { CONTRACT_ROUTES } from '../src/routes.ts';
import { originOf, testGate } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const SECRET = 'm'.repeat(40);
const NOW = new Date('2026-12-18T04:30:00.000Z');
const HOUR = 3_600_000;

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
  stepUpUntil: NOW.getTime() + 10 * 60_000,
  grants: Object.values(gatewayPermissions).map((permission) => grantOf(permission.name)),
};

const off: KillSwitchState = { key: 'media.uploads', on: false, changedAt: null, changedBy: null };
const uploads = {
  key: 'media.uploads',
  service: 'media',
  title: 'Uploads',
  message: 'Uploads are paused right now.',
  description:
    'No new upload starts in any app: photos, documents and videos. Files already up stay.',
};

const signUps = {
  key: 'identity.signUps',
  service: 'identity',
  title: 'Sign-ups',
  message: 'New sign-ups are paused.',
  description:
    'Nobody makes a new account at a sign-up page, and no store invites its staff. Sign-ins, password resets and our own staff’s invites go on.',
};
/** Identity's switch as the page has it, when media's are what a test looks at. */
const signUpsOff = {
  ...signUps,
  state: 'answered',
  on: false,
  changedAt: null,
  changedBy: null,
};

interface Fakes {
  /** Media's switches; none: it never answers. */
  states: (() => Promise<KillSwitchState[]>) | undefined;
  set: Record<string, unknown>[];
  changed: boolean;
  alerts: Record<string, unknown>[];
  resolved: Record<string, unknown>[];
  notifyDown: boolean;
}

function resolverOf(fakes: Fakes): FacadeResolver {
  const implementations = new Map<object, object>([
    [
      notifyFacade,
      {
        raiseAlert: (input: Record<string, unknown>) => {
          if (fakes.notifyDown) return Promise.reject(new Error('notify is down'));
          fakes.alerts.push(input);
          return Promise.resolve(null);
        },
        resolveAlert: (input: Record<string, unknown>) => {
          if (fakes.notifyDown) return Promise.reject(new Error('notify is down'));
          fakes.resolved.push(input);
          return Promise.resolve(null);
        },
      },
    ],
    [
      killSwitchesFacadeOf('identity'),
      {
        killSwitchStates: () => Promise.resolve({ switches: [{ ...off, key: signUps.key }] }),
      },
    ],
    [
      killSwitchesFacadeOf('media'),
      {
        killSwitchStates: async () => {
          if (fakes.states === undefined) return new Promise(() => undefined);
          return { switches: await fakes.states() };
        },
        setKillSwitch: (input: { key: string; on: boolean; actor: { accountId: string } }) => {
          fakes.set.push(input);
          return Promise.resolve({
            changed: fakes.changed,
            state: {
              key: input.key,
              on: input.on,
              changedAt: NOW.toISOString(),
              changedBy: input.actor.accountId,
            },
          });
        },
      },
    ],
  ]);
  return ((facade: Parameters<FacadeResolver>[0]) =>
    createFacadeClient(
      facade,
      inProcessTransport(facade, implementations.get(facade) as never),
    )) as FacadeResolver;
}

describe("Master's kill switches on the gateway (SR-009, D-521)", () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  async function gateway(
    options: { actor?: Actor; services?: Service[]; fakes?: Partial<Fakes> } = {},
  ) {
    const fakes: Fakes = {
      states: () => Promise.resolve([off]),
      set: [],
      changed: true,
      alerts: [],
      resolved: [],
      notifyDown: false,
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
          killSwitchRegistrations(kit, {
            facades: resolverOf(fakes),
            services: options.services ?? ['audit', 'identity', 'media', 'notify'],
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

  const pathOf = (key: string) => gatewayRoutes.setKillSwitch.path.replace(':key', key);

  test('gives each switch with its words and its state from its owner service', async () => {
    const { call } = await gateway();
    const { status, json } = await call('GET', gatewayRoutes.killSwitches.path);
    expect(status).toBe(200);
    expect(killSwitchesSchema.parse(json)).toEqual({
      at: NOW.toISOString(),
      switches: [
        signUpsOff,
        { ...uploads, state: 'answered', on: false, changedAt: null, changedBy: null },
      ],
    });
  });

  test('a service that does not answer: its switches say so, and the page still loads', async () => {
    const { call, logger } = await gateway({ fakes: { states: undefined } });
    const { json } = await call('GET', gatewayRoutes.killSwitches.path);
    expect(killSwitchesSchema.parse(json).switches).toEqual([
      signUpsOff,
      { ...uploads, state: 'not_answering' },
    ]);
    expect(logger.warnings.map((warning) => warning.fields['service'])).toEqual(['media']);
  });

  test('a switch its service does not give is not answering; a service not joined is left out', async () => {
    const { call } = await gateway({ fakes: { states: () => Promise.resolve([]) } });
    expect(
      killSwitchesSchema.parse((await call('GET', gatewayRoutes.killSwitches.path)).json),
    ).toMatchObject({
      switches: [signUpsOff, { key: 'media.uploads', state: 'not_answering' }],
    });
    const alone = await gateway({ services: ['audit'] });
    expect((await alone.call('GET', gatewayRoutes.killSwitches.path)).json).toEqual({
      at: NOW.toISOString(),
      switches: [],
    });
  });

  test('on: its service changes it with who and from where, and the owner gets an alert', async () => {
    const { call, fakes } = await gateway();
    const answer = await call('PUT', pathOf('media.uploads'), { on: true });
    expect(answer.status).toBe(200);
    expect(answer.json).toEqual({
      key: 'media.uploads',
      on: true,
      changedAt: NOW.toISOString(),
      changedBy: OWNER.accountId,
    });
    expect(fakes.set).toEqual([
      {
        key: 'media.uploads',
        on: true,
        actor: {
          accountId: OWNER.accountId,
          personId: OWNER.personId,
          role: 'master',
          app: 'master',
          sessionId: OWNER.sessionId,
        },
        requestId: expect.any(String) as string,
        ip: expect.any(String) as string,
        browser: `Mozilla/5.0 ${'x'.repeat(600)}`.slice(0, 512),
      },
    ]);
    expect(fakes.alerts).toEqual([
      {
        kind: 'gateway.killSwitch.on',
        service: 'gateway',
        key: 'media.uploads',
        details: { key: 'media.uploads' },
      },
    ]);
  });

  test('off: its alert is put right, by the same key; a switch already so tells nothing', async () => {
    const turnedOff = await gateway();
    expect((await turnedOff.call('PUT', pathOf('media.uploads'), { on: false })).status).toBe(200);
    expect(turnedOff.fakes.alerts).toEqual([]);
    expect(turnedOff.fakes.resolved).toEqual([
      { kind: 'gateway.killSwitch.on', service: 'gateway', key: 'media.uploads' },
    ]);
    const same = await gateway({ fakes: { changed: false } });
    for (const on of [true, false]) {
      expect((await same.call('PUT', pathOf('media.uploads'), { on })).status).toBe(200);
    }
    expect(same.fakes.alerts).toEqual([]);
    expect(same.fakes.resolved).toEqual([]);
  });

  test('an alert that notify does not take is a warning: the switch is changed already', async () => {
    const { call, logger } = await gateway({ fakes: { notifyDown: true } });
    for (const on of [true, false]) {
      expect((await call('PUT', pathOf('media.uploads'), { on })).status).toBe(200);
    }
    expect(logger.warnings.map((warning) => warning.message)).toEqual([
      'The kill switch alert was not raised.',
      'The kill switch alert was not put right.',
    ]);
  });

  test('an unknown switch, or one of a service not joined, is a 404; a key of no form a 400', async () => {
    const { call, fakes } = await gateway();
    expect((await call('PUT', pathOf('media.checkout'), { on: true })).status).toBe(404);
    expect((await call('PUT', pathOf('Media.uploads'), { on: true })).status).toBe(400);
    expect((await call('PUT', pathOf('media.uploads'), { on: 'yes' })).status).toBe(400);
    const alone = await gateway({ services: ['audit'] });
    expect((await alone.call('PUT', pathOf('media.uploads'), { on: true })).status).toBe(404);
    expect(fakes.set).toEqual([]);
  });

  test('a change needs its own permission and a fresh code; the page needs only its read', async () => {
    const readOnly: Actor = {
      ...OWNER,
      grants: OWNER.grants.filter((grant) => grant.permission !== 'gateway.kill_switch.change'),
    };
    const reader = await gateway({ actor: readOnly });
    expect((await reader.call('GET', gatewayRoutes.killSwitches.path)).status).toBe(200);
    expect((await reader.call('PUT', pathOf('media.uploads'), { on: true })).status).toBe(403);

    // A code given 10 minutes and a second ago is no longer fresh (D-185).
    const late = await gateway({ actor: { ...OWNER, stepUpUntil: NOW.getTime() - 1_000 } });
    expect((await late.call('GET', gatewayRoutes.killSwitches.path)).status).toBe(200);
    const refused = await late.call('PUT', pathOf('media.uploads'), { on: true });
    expect(refused.status).toBe(403);
    expect(refused.json).toMatchObject({ error: { code: 'STEP_UP_REQUIRED' } });
    expect(late.fakes.set).toEqual([]);
  });
});
