import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readdirSync, readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { Socket } from 'node:net';

import { createMongoClient } from '@beautinique/backend-mongo';
import {
  createMemoryCounter,
  createServerKit,
  createValkeyCounter,
  type Grant,
} from '@beautinique/backend-server-kit';
import {
  createIdentityService,
  leakCheckOf,
  loadIdentityConfig,
  SESSION_CACHE_PREFIX,
  type IdentityService,
} from '@beautinique/service-identity';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  APP_HEADER,
  APP_VERSION_HEADER,
  SESSION_COOKIES,
  type AnyRoute,
} from '@beautinique/shared-contracts';
import { Redis } from 'ioredis';
import { ObjectId } from 'mongodb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, test, vi } from 'vitest';

import { bundleActors } from '../src/actor.ts';
import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { closeKeyValue, createKeyValue, KEY_VALUE_ANSWER_MS } from '../src/key-value.ts';
import { createRequestLimits, RATE_LIMIT_PREFIX } from '../src/rate-limits.ts';
import { originOf, testGate, testRoute } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';
import { openValkeyDoor, type ValkeyDoor } from './utils/valkey-door.ts';

// The tests' real MongoDB and Valkey (`npm run infra:up -- backend`); always up in the CI.
const MONGO_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
const VALKEY_PORT = Number(process.env['BQ_VALKEY_PORT'] ?? 6379);
const MONGO_URI = `mongodb://127.0.0.1:${String(MONGO_PORT)}/?directConnection=true`;

function reachable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new Socket();
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(1_000);
    socket.once('connect', () => {
      done(true);
    });
    socket.once('timeout', () => {
      done(false);
    });
    socket.once('error', () => {
      done(false);
    });
    socket.connect(port, '127.0.0.1');
  });
}

const runs =
  process.env['CI'] !== undefined ||
  ((await reachable(MONGO_PORT)) && (await reachable(VALKEY_PORT)));
if (!runs) console.warn('MongoDB or Valkey does not answer: key-value.int.test.ts is skipped.');

const SECRET = 'm'.repeat(40);
const START = new Date('2026-12-09T10:00:00.000Z');
const PAGE = testRoute('GET', '/api/v1/logs/products');
const MINE = testRoute('GET', '/api/v1/logs/mine', { session: true });
// A route of a class that stops while Valkey is out of reach (SR-008).
const SIGN_IN: AnyRoute = { ...testRoute('POST', '/api/v1/logs/sign-in'), rateLimit: 'sign-in' };

describe("the processes' Valkey client of the requests (RT-47)", () => {
  it('is made in one place: no other client of the gateway goes without its limits of time', () => {
    const src = new URL('../src/', import.meta.url);
    const makers = readdirSync(src).filter((file) =>
      readFileSync(new URL(file, src), 'utf8').includes('new Redis('),
    );
    expect(makers).toEqual(['key-value.ts']);
  });
});

describe.skipIf(!runs)('Valkey that is open but silent, for real (RT-47, SR-008, D-492)', () => {
  const clock = createFakeClock(START);
  const dbName = `bq_test_silent_${randomUUID().slice(0, 8)}`;
  const prefix = `${RATE_LIMIT_PREFIX}test:${randomUUID().slice(0, 8)}:`;
  const accountId = new ObjectId().toHexString();
  let door: ValkeyDoor;
  let client: Redis;
  let identity: IdentityService;
  let server: Server | undefined;
  let base = '';
  const sessions: string[] = [];

  beforeAll(async () => {
    door = await openValkeyDoor(VALKEY_PORT);
    client = createKeyValue(door.url);
    client.on('error', () => undefined);
    await once(client, 'ready');
    const config = loadIdentityConfig({
      NODE_ENV: 'test',
      IDENTITY_MONGO_URI: MONGO_URI,
      IDENTITY_RELEASE_MONGO_URI: MONGO_URI,
      IDENTITY_MONGO_DB: dbName,
      IDENTITY_BLIND_KEYS: `t1:${Buffer.alloc(32, 7).toString('base64url')}`,
      IDENTITY_FIELD_KEYS: `t1:${Buffer.alloc(32, 9).toString('base64url')}`,
      IDENTITY_LEAK_CHECK: 'fake',
    });
    const mine: Grant = {
      role: 'tester',
      permission: MINE.permission === 'public' ? '' : MINE.permission.name,
      scope: { type: 'global' },
    };
    identity = createIdentityService({
      client: createMongoClient({
        uri: MONGO_URI,
        appName: 'bq-test-silent-identity',
        maxPoolSize: 3,
      }),
      releaseClient: createMongoClient({
        uri: MONGO_URI,
        appName: 'bq-test-silent-release',
        maxPoolSize: 1,
      }),
      dbName,
      blindKeys: config.IDENTITY_BLIND_KEYS,
      fieldKeys: config.IDENTITY_FIELD_KEYS,
      leakCheck: leakCheckOf(config),
      grants: () => Promise.resolve([mine]),
      tickMs: 3_600_000,
      bootDelayMs: 3_600_000,
      clock,
      logger: { error: () => undefined, warn: () => undefined, info: () => undefined },
      actorOf: () => undefined,
      facades: (() => ({})) as never,
      delivery: { subscribers: new Set(['audit']), deliver: () => Promise.resolve('delivered') },
      alert: () => Promise.resolve(),
      cacheClient: client,
    });
    await identity.start();
    const actors = bundleActors();
    const kit = createServerKit({ clock, logger: memoryLogger(), actorOf: actors.actorOf });
    const served = await serve(
      createGatewayApp({
        checks: () => [],
        secrets: [['master', SECRET]],
        proxyHops: 0,
        origins: [],
        gate: testGate([PAGE, MINE, SIGN_IN], {
          authenticate: (input) => identity.sessions.authenticate(input),
          carry: actors.carry,
          limits: createRequestLimits({
            counter: createValkeyCounter(client, { prefix }),
            local: createMemoryCounter(clock),
          }),
        }),
        routers: [
          kit.router('logs', [
            kit.route(PAGE, () => Promise.resolve({ ok: true })),
            kit.route(SIGN_IN, () => Promise.resolve({ ok: true })),
            kit.route(MINE, (ctx) => Promise.resolve({ accountId: ctx.actor?.accountId })),
          ]),
        ],
        clock,
        logger: memoryLogger(),
      }),
    );
    server = served.server;
    base = served.base;
  });

  afterAll(async () => {
    await close(server);
    await identity.stop();
    client.disconnect();
    await door.close();
    const admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-silent', maxPoolSize: 1 });
    await admin.db(dbName).dropDatabase();
    await admin.close();
    const valkey = new Redis(`redis://127.0.0.1:${String(VALKEY_PORT)}`);
    const keys = await valkey.keys(`${prefix}*`);
    await valkey.del(
      `${SESSION_CACHE_PREFIX}account-mark:${accountId}`,
      ...sessions.flatMap((id) => [
        `${SESSION_CACHE_PREFIX}session:${id}`,
        `${SESSION_CACHE_PREFIX}session-mark:${id}`,
      ]),
      ...keys,
    );
    await valkey.quit();
  });

  async function signedIn() {
    const device = await identity.devices.ensure(undefined, 'master');
    const tokens = await identity.sessions.open({
      owner: { accountId, personId: new ObjectId().toHexString(), family: 'staff' },
      app: 'master',
      deviceId: device.deviceId,
      browser: 'Chrome on Windows',
      network: '203.0.113.20',
      authenticator: true,
    });
    sessions.push(tokens.sessionId);
    return { sessionId: tokens.sessionId, token: tokens.access.token };
  }

  async function ask(route: AnyRoute, token?: string) {
    const from = performance.now();
    const answer = await fetch(`${base}${route.path}`, {
      method: route.method,
      headers: {
        [EDGE_SECRET_HEADER]: SECRET,
        [APP_HEADER]: 'master',
        [APP_VERSION_HEADER]: '1.0.0',
        ...(route.method === 'GET' ? {} : { origin: originOf('master') }),
        ...(token === undefined ? {} : { cookie: `${SESSION_COOKIES.access}=${token}` }),
      },
    });
    await answer.text();
    return {
      status: answer.status,
      retryAfter: answer.headers.get('retry-after'),
      ms: performance.now() - from,
    };
  }

  test('every request answers soon: reading goes on, sign-in is a 503, and all is well once Valkey is back', async () => {
    const { sessionId, token } = await signedIn();
    const all = () => Promise.all([ask(PAGE), ask(MINE, token), ask(SIGN_IN)]);
    expect((await all()).map((answer) => answer.status)).toEqual([200, 200, 200]);

    door.silence(true);
    const first = await all();
    expect(first.map((answer) => answer.status)).toEqual([200, 200, 503]);
    expect(first[2].retryAfter).toBe('5');
    // One wait of KEY_VALUE_ANSWER_MS, far from the request's 30 seconds.
    for (const { ms } of first) expect(ms).toBeLessThan(3 * KEY_VALUE_ANSWER_MS);

    // The silent connection was left, so the next ones wait for nothing.
    const next = await all();
    expect(next.map((answer) => answer.status)).toEqual([200, 200, 503]);
    for (const { ms } of next) expect(ms).toBeLessThan(KEY_VALUE_ANSWER_MS);

    // A session that ends now is told apart at the next request, from the database (SR-029).
    await identity.sessions.end(sessionId, 'signOut');
    expect((await ask(MINE, token)).status).toBe(401);

    door.silence(false);
    await vi.waitFor(
      async () => {
        expect((await ask(SIGN_IN)).status).toBe(200);
      },
      { timeout: 10_000, interval: 200 },
    );
  }, 20_000);

  describe('at the stop', () => {
    let own: ValkeyDoor;
    beforeEach(async () => {
      own = await openValkeyDoor(VALKEY_PORT);
    });
    afterEach(async () => {
      vi.useRealTimers();
      await own.close();
    });

    test('a Valkey that answers: it closes at once, and no connection stays', async () => {
      const stopped = createKeyValue(own.url);
      await once(stopped, 'ready');
      await closeKeyValue(stopped);
      await vi.waitFor(() => {
        expect(own.open()).toBe(0);
      });
      expect(stopped.status).toBe('end');
    });

    test('a silent Valkey: it closes after 1 second, and no connection stays', async () => {
      const stopped = createKeyValue(own.url);
      stopped.on('error', () => undefined);
      await once(stopped, 'ready');
      own.silence(true);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      let closed = false;
      const closing = closeKeyValue(stopped).then(() => {
        closed = true;
      });
      await vi.advanceTimersByTimeAsync(KEY_VALUE_ANSWER_MS - 1);
      expect(closed).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await closing;
      vi.useRealTimers();
      await vi.waitFor(() => {
        expect(own.open()).toBe(0);
        expect(stopped.status).toBe('end');
      });
    });

    test('a Valkey out of reach, or a client that never connected: it closes at once', async () => {
      const gone = createKeyValue('redis://127.0.0.1:1');
      gone.on('error', () => undefined);
      await vi.waitFor(() => {
        expect(gone.status).toBe('reconnecting');
      });
      await closeKeyValue(gone);
      await vi.waitFor(() => {
        expect(gone.status).toBe('end');
      });
      const lazy = createKeyValue(own.url, { lazyConnect: true });
      expect(lazy.status).toBe('wait');
      await closeKeyValue(lazy);
      await vi.waitFor(() => {
        expect(lazy.status).toBe('end');
        expect(own.open()).toBe(0);
      });
    });
  });
});
