import type { Server } from 'node:http';

import { rateLimited, serviceUnavailable, type Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  ACTIVITY_HEADER,
  APP_HEADER,
  APP_VERSION_HEADER,
  BACKGROUND_ACTIVITY,
  SESSION_COOKIES,
  type App,
} from '@beautinique/shared-contracts';
import { ACCESS_TOKEN_MAX } from '@beautinique/service-identity/facade';
import express from 'express';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { bundleActors } from '../src/actor.ts';
import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { createApiGate, SESSION_RETRY_AFTER_SECONDS, type Authenticate } from '../src/gate.ts';
import type { RequestLimits } from '../src/rate-limits.ts';
import { CONTRACT_ROUTES } from '../src/routes.ts';
import { originOf, testGate, testRoute } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const MASTER = 'm'.repeat(40);
const SELLER = 'e'.repeat(40);
const clock = createFakeClock(new Date('2026-12-09T10:00:00.000Z'));

const ACTOR: Actor = {
  accountId: '64b000000000000000000001',
  personId: 'per-1',
  app: 'master',
  sessionId: '64b000000000000000000002',
  deviceId: 'dev-1',
  authenticator: true,
  grants: [],
};

// Every route of these tests: one open to every app, one of the seller app only, one that needs a session.
const ROUTES = [
  testRoute('GET', '/api/v1/logs/open'),
  testRoute('POST', '/api/v1/logs/open'),
  testRoute('GET', '/api/v1/logs/sellers', { apps: ['seller'] }),
  testRoute('GET', '/api/v1/logs/mine', { session: true }),
  testRoute('POST', '/api/v1/logs/mine', { session: true }),
];

// The headers of a request of an app that passes every check before the session's.
const as = (app: App, secret: string, extra: Record<string, string> = {}) => ({
  [EDGE_SECRET_HEADER]: secret,
  [APP_HEADER]: app,
  [APP_VERSION_HEADER]: '1.0.0',
  ...extra,
});
const cookie = (token: string) => ({ cookie: `${SESSION_COOKIES.access}=${token}` });

describe("the gateway's checks of /api (D-492, SR-029 to SR-035, AC-GATEWAY-3)", () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  async function gateway(
    options: {
      authenticate?: Authenticate;
      versionOk?: (app: App, header: string | undefined) => boolean;
      appOrigins?: ReadonlyMap<App, string>;
      carry?: (request: express.Request, actor: Actor) => void;
      limits?: RequestLimits;
      timeoutMs?: number;
    } = {},
  ) {
    const actors = bundleActors();
    const asked: { input: Parameters<Authenticate>[0]; requestId: string }[] = [];
    const reached: { path: string; actor: Actor | undefined }[] = [];
    const logger = memoryLogger();
    const router = express.Router();
    router.all('/api/v1/logs/:name', (request, response) => {
      reached.push({ path: request.path, actor: actors.actorOf(request) });
      response.json({ ok: true });
    });
    // A path outside /api, past the gate.
    router.get('/elsewhere', (_request, response) => {
      response.json({ elsewhere: true });
    });
    const authenticate: Authenticate = (input, requestId) => {
      asked.push({ input, requestId });
      return options.authenticate?.(input, requestId) ?? Promise.resolve({ actor: ACTOR });
    };
    const served = await serve(
      createGatewayApp({
        checks: () => [],
        secrets: [
          ['master', MASTER],
          ['seller', SELLER],
        ],
        proxyHops: 0,
        origins: [],
        gate: testGate(ROUTES, {
          authenticate,
          carry: options.carry ?? actors.carry,
          ...(options.versionOk === undefined ? {} : { versionOk: options.versionOk }),
          ...(options.appOrigins === undefined ? {} : { appOrigins: options.appOrigins }),
          ...(options.limits === undefined ? {} : { limits: options.limits }),
        }),
        routers: [router],
        ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
        clock,
        logger,
      }),
    );
    server = served.server;
    return { base: served.base, asked, reached, logger };
  }

  const expectRefused = async (answer: Response, status: number, code: string) => {
    expect(answer.status).toBe(status);
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    const requestId = answer.headers.get('x-request-id');
    expect(requestId).toMatch(/\S/);
    // Only a 429 or a 503 says when to come back.
    if (status !== 429 && status !== 503) expect(answer.headers.get('retry-after')).toBeNull();
    expect(await answer.json()).toMatchObject({ error: { code, requestId } });
  };

  test('SR-032: a path or a method that is not in the manifest is the 404, before any other check', async () => {
    const { base, reached } = await gateway();
    // No app header and no version: the 404 comes first all the same.
    for (const [method, path] of [
      ['GET', '/api/v1/logs/nowhere'],
      ['DELETE', '/api/v1/logs/open'],
      ['GET', '/api/v1/logs/open/more'],
      ['GET', '/api/v2/logs/open'],
      // No route is a HEAD: one never reaches the CSRF check.
      ['HEAD', '/api/v1/logs/open'],
    ] as const) {
      const answer = await fetch(`${base}${path}`, {
        method,
        headers: { [EDGE_SECRET_HEADER]: MASTER },
      });
      if (method === 'HEAD') expect(answer.status).toBe(404);
      else await expectRefused(answer, 404, 'NOT_FOUND');
    }
    expect(reached).toEqual([]);
  });

  test('SR-035: the app of the secret sends X-Beautinique-App as itself, and the route is one of its apps’', async () => {
    const { base, reached } = await gateway();
    const open = `${base}/api/v1/logs/open`;
    const noApp = { [EDGE_SECRET_HEADER]: MASTER, [APP_VERSION_HEADER]: '1.0.0' };
    for (const headers of [
      noApp,
      as('seller', MASTER),
      { ...as('master', MASTER), [APP_HEADER]: 'Master' },
    ]) {
      await expectRefused(await fetch(open, { headers }), 403, 'FORBIDDEN');
    }
    // The seller app's route, asked by the master app's secret.
    await expectRefused(
      await fetch(`${base}/api/v1/logs/sellers`, { headers: as('master', MASTER) }),
      403,
      'FORBIDDEN',
    );
    expect(reached).toEqual([]);

    expect((await fetch(open, { headers: as('master', MASTER) })).status).toBe(200);
    expect(
      (await fetch(`${base}/api/v1/logs/sellers`, { headers: as('seller', SELLER) })).status,
    ).toBe(200);
  });

  test("SR-030: a method that changes something comes from the app's exact origin; a GET needs none", async () => {
    const { base, reached } = await gateway();
    const open = `${base}/api/v1/logs/open`;
    for (const origin of [undefined, originOf('seller'), `${originOf('master')}/`, 'null']) {
      const answer = await fetch(open, {
        method: 'POST',
        headers: as('master', MASTER, origin === undefined ? {} : { origin }),
      });
      await expectRefused(answer, 403, 'FORBIDDEN');
    }
    expect(reached).toEqual([]);

    const good = await fetch(open, {
      method: 'POST',
      headers: as('master', MASTER, { origin: originOf('master') }),
    });
    expect(good.status).toBe(200);
    expect((await fetch(open, { headers: as('master', MASTER) })).status).toBe(200);
  });

  test('an app older than its oldest version, or with no version, is told to reload (426)', async () => {
    const seen: [App, string | undefined][] = [];
    const { base, reached } = await gateway({
      versionOk: (app, header) => {
        seen.push([app, header]);
        return header === '2.0.0';
      },
    });
    const open = `${base}/api/v1/logs/open`;
    await expectRefused(
      await fetch(open, { headers: as('master', MASTER) }),
      426,
      'APP_VERSION_TOO_OLD',
    );
    const noVersion = { [EDGE_SECRET_HEADER]: MASTER, [APP_HEADER]: 'master' };
    await expectRefused(await fetch(open, { headers: noVersion }), 426, 'APP_VERSION_TOO_OLD');
    expect(reached).toEqual([]);
    expect(
      (await fetch(open, { headers: as('master', MASTER, { [APP_VERSION_HEADER]: '2.0.0' }) }))
        .status,
    ).toBe(200);
    expect(seen).toEqual([
      ['master', '1.0.0'],
      ['master', undefined],
      ['master', '2.0.0'],
    ]);
  });

  test('SR-032: a public route asks identity nothing, and goes on with no actor', async () => {
    const { base, asked, reached } = await gateway();
    const answer = await fetch(`${base}/api/v1/logs/open`, {
      headers: as('master', MASTER, cookie('some-token')),
    });
    expect(answer.status).toBe(200);
    expect(asked).toEqual([]);
    expect(reached).toEqual([{ path: '/api/v1/logs/open', actor: undefined }]);
  });

  test('SR-029: no access cookie, an empty one or one too long to be a token is 401, and identity is not asked', async () => {
    const { base, asked, reached } = await gateway();
    const mine = `${base}/api/v1/logs/mine`;
    for (const extra of [
      {},
      cookie(''),
      cookie('x'.repeat(ACCESS_TOKEN_MAX + 1)),
      { cookie: 'other=token' },
    ]) {
      await expectRefused(
        await fetch(mine, { headers: as('master', MASTER, extra) }),
        401,
        'UNAUTHENTICATED',
      );
    }
    expect(asked).toEqual([]);
    expect(reached).toEqual([]);
  });

  test("SR-029, SR-031: identity checks the token for the secret's app; a token it turns away is 401", async () => {
    let problem: 'invalid' | 'ended' = 'invalid';
    const { base, asked, reached } = await gateway({
      authenticate: () => Promise.resolve({ problem }),
    });
    const mine = `${base}/api/v1/logs/mine`;
    await expectRefused(
      await fetch(mine, {
        headers: as('master', MASTER, { ...cookie('tok-1'), 'x-request-id': 'req-a' }),
      }),
      401,
      'UNAUTHENTICATED',
    );
    problem = 'ended';
    await expectRefused(
      await fetch(mine, {
        headers: as('master', MASTER, {
          ...cookie('tok-2'),
          [ACTIVITY_HEADER]: BACKGROUND_ACTIVITY,
        }),
      }),
      401,
      'UNAUTHENTICATED',
    );
    expect(asked[0]).toEqual({
      input: { token: 'tok-1', app: 'master', background: false },
      requestId: 'req-a',
    });
    expect(asked[1]?.input).toEqual({ token: 'tok-2', app: 'master', background: true });
    expect(reached).toEqual([]);
  });

  test('D-489: identity out of reach is 503 with Retry-After, logged; nothing goes on', async () => {
    const { base, reached, logger } = await gateway({
      authenticate: () => Promise.reject(new Error('identity is down')),
    });
    const answer = await fetch(`${base}/api/v1/logs/mine`, {
      headers: as('master', MASTER, { ...cookie('tok-1'), 'x-request-id': 'req-down' }),
    });
    await expectRefused(answer, 503, 'SERVICE_UNAVAILABLE');
    expect(answer.headers.get('retry-after')).toBe(String(SESSION_RETRY_AFTER_SECONDS));
    expect(reached).toEqual([]);
    expect(logger.errors).toEqual([
      {
        fields: { err: new Error('identity is down'), requestId: 'req-down' },
        message: 'The session could not be checked.',
      },
    ]);
  });

  test('the actor that identity gives goes on to the service with its request', async () => {
    const { base, reached } = await gateway();
    const answer = await fetch(`${base}/api/v1/logs/mine`, {
      method: 'POST',
      headers: as('master', MASTER, { ...cookie('tok-1'), origin: originOf('master') }),
    });
    expect(answer.status).toBe(200);
    expect(reached).toEqual([{ path: '/api/v1/logs/mine', actor: ACTOR }]);
  });

  test('D-480: when the deadline answers while identity is asked, the request goes no further', async () => {
    let answered: (value: { actor: Actor }) => void = () => undefined;
    const { base, reached } = await gateway({
      timeoutMs: 50,
      authenticate: () =>
        new Promise((resolve) => {
          answered = resolve;
        }),
    });
    const answer = await fetch(`${base}/api/v1/logs/mine`, {
      headers: as('master', MASTER, cookie('tok-1')),
    });
    expect(answer.status).toBe(503);
    answered({ actor: ACTOR });
    // What the gate does after identity's answer is promises only, so one turn of the event loop
    // runs all of it: no guess at a time.
    await new Promise((resolve) => setImmediate(resolve));
    expect(reached).toEqual([]);
  });

  test('only /api is checked: a path outside it goes on as it came', async () => {
    const { base } = await gateway();
    expect((await fetch(`${base}/health`)).status).toBe(200);
    const elsewhere = await fetch(`${base}/elsewhere`, {
      headers: { [EDGE_SECRET_HEADER]: MASTER },
    });
    expect([elsewhere.status, await elsewhere.json()]).toEqual([200, { elsewhere: true }]);
  });

  test('SR-030: an app with no origin of its own can change nothing', async () => {
    const { base, reached } = await gateway({
      appOrigins: new Map([['master', originOf('master')]]),
    });
    await expectRefused(
      await fetch(`${base}/api/v1/logs/open`, { method: 'POST', headers: as('seller', SELLER) }),
      403,
      'FORBIDDEN',
    );
    expect(reached).toEqual([]);
  });

  test('a token as long as an access token can be goes to identity; one longer does not', async () => {
    const { base, asked } = await gateway();
    const longest = 'x'.repeat(ACCESS_TOKEN_MAX);
    expect(
      (await fetch(`${base}/api/v1/logs/mine`, { headers: as('master', MASTER, cookie(longest)) }))
        .status,
    ).toBe(200);
    expect(asked.map(({ input }) => input.token)).toEqual([longest]);
  });

  test('a check that fails for any other reason is a 500 in the one shape, logged', async () => {
    const { base, reached, logger } = await gateway({
      carry: () => {
        throw new Error('the actor could not be carried');
      },
    });
    const answer = await fetch(`${base}/api/v1/logs/mine`, {
      headers: as('master', MASTER, { ...cookie('tok-1'), 'x-request-id': 'req-broken' }),
    });
    await expectRefused(answer, 500, 'INTERNAL');
    expect(reached).toEqual([]);
    expect(logger.errors).toEqual([
      {
        fields: { err: new Error('the actor could not be carried'), requestId: 'req-broken' },
        message: 'The checks of a request failed.',
      },
    ]);
  });

  test('D-480: identity that fails after the deadline has answered changes nothing more', async () => {
    let failed: (error: Error) => void = () => undefined;
    const { base, reached, logger } = await gateway({
      timeoutMs: 50,
      authenticate: () =>
        new Promise((_resolve, reject) => {
          failed = reject;
        }),
    });
    const answer = await fetch(`${base}/api/v1/logs/mine`, {
      headers: as('master', MASTER, { ...cookie('tok-1'), 'x-request-id': 'req-late' }),
    });
    expect(answer.status).toBe(503);
    failed(new Error('identity is down'));
    // The failure's line is the end of the gate's work for this request.
    await vi.waitUntil(() => logger.errors.length > 0, { timeout: 1_000, interval: 2 });
    expect(reached).toEqual([]);
    expect(logger.errors.map(({ message }) => message)).toEqual([
      'The session could not be checked.',
    ]);
  });
});

describe("the gate's rate limits (SR-008, D-492, ST-4)", () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  // The limits that say what they were asked, and no to what a test names.
  function limitsOf(refuse: { network?: string; account?: boolean; outage?: boolean } = {}) {
    const asked: { by: string; route: string | undefined; subject: string }[] = [];
    const no = () => (refuse.outage === true ? serviceUnavailable(5) : rateLimited(7));
    const limits: RequestLimits = {
      byNetwork: (entry, ip) => {
        asked.push({ by: 'network', route: entry?.path, subject: ip });
        return Promise.resolve(
          refuse.network === entry?.path || refuse.network === '*' ? no() : undefined,
        );
      },
      byAccount: (entry, accountId) => {
        asked.push({ by: 'account', route: entry.path, subject: accountId });
        return Promise.resolve(refuse.account === true ? no() : undefined);
      },
    };
    return { limits, asked };
  }

  async function gatewayWith(limits: RequestLimits) {
    const reached: string[] = [];
    const asked: string[] = [];
    const router = express.Router();
    router.all('/api/v1/logs/:name', (request, response) => {
      reached.push(request.path);
      response.json({ ok: true });
    });
    const served = await serve(
      createGatewayApp({
        checks: () => [],
        secrets: [['master', MASTER]],
        proxyHops: 0,
        origins: [],
        gate: testGate(ROUTES, {
          authenticate: (input) => {
            asked.push(input.token);
            return Promise.resolve({ actor: ACTOR });
          },
          limits,
        }),
        routers: [router],
        clock,
        logger: memoryLogger(),
      }),
    );
    server = served.server;
    return { base: served.base, reached, asked };
  }

  test('the network is counted first, before the manifest, the app and the session: a 429 stops it there', async () => {
    const { limits, asked } = limitsOf({ network: '*' });
    const { base, reached, asked: sessions } = await gatewayWith(limits);
    for (const [path, headers] of [
      ['/api/v1/logs/nowhere', as('master', MASTER)],
      ['/api/v1/logs/open', { [EDGE_SECRET_HEADER]: MASTER }],
      ['/api/v1/logs/mine', as('master', MASTER, cookie('tok-1'))],
    ] as const) {
      const answer = await fetch(`${base}${path}`, { headers });
      expect(answer.status).toBe(429);
      expect(answer.headers.get('retry-after')).toBe('7');
      expect(answer.headers.get('cache-control')).toBe('private, no-store');
      expect(await answer.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    }
    expect(asked).toEqual([
      { by: 'network', route: undefined, subject: '127.0.0.1' },
      { by: 'network', route: '/api/v1/logs/open', subject: '127.0.0.1' },
      { by: 'network', route: '/api/v1/logs/mine', subject: '127.0.0.1' },
    ]);
    expect([reached, sessions]).toEqual([[], []]);
  });

  test('a public route is counted by the network alone; a signed-in one by the account after its session', async () => {
    const { limits, asked } = limitsOf();
    const { base, reached } = await gatewayWith(limits);
    expect(
      (await fetch(`${base}/api/v1/logs/open`, { headers: as('master', MASTER) })).status,
    ).toBe(200);
    expect(
      (await fetch(`${base}/api/v1/logs/mine`, { headers: as('master', MASTER, cookie('tok-1')) }))
        .status,
    ).toBe(200);
    // No session: no count by an account.
    expect(
      (await fetch(`${base}/api/v1/logs/mine`, { headers: as('master', MASTER) })).status,
    ).toBe(401);
    expect(asked).toEqual([
      { by: 'network', route: '/api/v1/logs/open', subject: '127.0.0.1' },
      { by: 'network', route: '/api/v1/logs/mine', subject: '127.0.0.1' },
      { by: 'account', route: '/api/v1/logs/mine', subject: ACTOR.accountId },
      { by: 'network', route: '/api/v1/logs/mine', subject: '127.0.0.1' },
    ]);
    expect(reached).toEqual(['/api/v1/logs/open', '/api/v1/logs/mine']);
  });

  test('an account over its limit is a 429 after its session; a class that stops in an outage is a 503', async () => {
    for (const [refuse, status, code, retryAfter] of [
      [{ account: true }, 429, 'RATE_LIMITED', '7'],
      [{ account: true, outage: true }, 503, 'SERVICE_UNAVAILABLE', '5'],
    ] as const) {
      const { limits } = limitsOf(refuse);
      const { base, reached, asked } = await gatewayWith(limits);
      const answer = await fetch(`${base}/api/v1/logs/mine`, {
        headers: as('master', MASTER, cookie('tok-1')),
      });
      expect([answer.status, answer.headers.get('retry-after')]).toEqual([status, retryAfter]);
      expect(await answer.json()).toMatchObject({ error: { code } });
      expect(reached).toEqual([]);
      expect(asked).toEqual(['tok-1']);
      await close(server);
    }
  });
});

describe('the gate without the edge (D-492)', () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  test('SR-035: a request that the edge did not mark with an app is refused, whatever it names', async () => {
    const reached: string[] = [];
    const app = express();
    app.use(
      createApiGate({
        ...testGate(ROUTES),
        trusted: new WeakMap(),
        logger: memoryLogger(),
      }),
    );
    app.use((request, response) => {
      reached.push(request.path);
      response.json({ ok: true });
    });
    const served = await serve(app);
    server = served.server;
    for (const headers of [{}, { [APP_HEADER]: 'master', [APP_VERSION_HEADER]: '1.0.0' }]) {
      const answer = await fetch(`${served.base}/api/v1/logs/open`, { headers });
      expect([
        answer.status,
        ((await answer.json()) as { error: { code: string } }).error.code,
      ]).toEqual([403, 'FORBIDDEN']);
    }
    expect(reached).toEqual([]);
  });
});

describe("the gateway's manifest (SR-032, D-492)", () => {
  test('it is every route of the contracts, each once', () => {
    const ids = CONTRACT_ROUTES.map((route) => route.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('identity.allowlist.list');
    expect(ids).toContain('logs.client_errors.create');
    expect(ids).toContain('audit.request_logs.list');
    expect(CONTRACT_ROUTES.every((route) => route.path.startsWith('/api/v1/'))).toBe(true);
    expect(Object.isFrozen(CONTRACT_ROUTES)).toBe(true);
  });
});
