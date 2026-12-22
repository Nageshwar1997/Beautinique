import { randomUUID } from 'node:crypto';
import { Socket } from 'node:net';
import type { Server } from 'node:http';

import { createMongoClient } from '@beautinique/backend-mongo';
import { createServerKit, type Grant } from '@beautinique/backend-server-kit';
import {
  createIdentityService,
  leakCheckOf,
  loadIdentityConfig,
  SESSION_CACHE_PREFIX,
  type IdentityService,
} from '@beautinique/service-identity';
import { createFakeClock } from '@beautinique/shared-clock';
import { APP_HEADER, APP_VERSION_HEADER, SESSION_COOKIES } from '@beautinique/shared-contracts';
import { Redis } from 'ioredis';
import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { bundleActors } from '../src/actor.ts';
import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { testGate, testRoute } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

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
if (!runs) console.warn('MongoDB or Valkey does not answer: session.int.test.ts is skipped.');

const SECRET = 'm'.repeat(40);
const START = new Date('2026-12-09T10:00:00.000Z');
const ROUTE = testRoute('GET', '/api/v1/logs/mine', { session: true });

describe.skipIf(!runs)(
  "the gateway's session check with identity's cache, for real (D-492, AC-GATEWAY-4, SR-029)",
  () => {
    const clock = createFakeClock(START);
    const dbName = `bq_test_gate_${randomUUID().slice(0, 8)}`;
    const grantsOf = new Map<string, Grant[]>();
    const valkey = new Redis(`redis://127.0.0.1:${String(VALKEY_PORT)}`, {
      maxRetriesPerRequest: 1,
    });
    let identity: IdentityService | undefined;
    let server: Server | undefined;
    let base = '';

    beforeAll(async () => {
      const config = loadIdentityConfig({
        NODE_ENV: 'test',
        IDENTITY_MONGO_URI: MONGO_URI,
        IDENTITY_RELEASE_MONGO_URI: MONGO_URI,
        IDENTITY_MONGO_DB: dbName,
        IDENTITY_BLIND_KEYS: `t1:${Buffer.alloc(32, 7).toString('base64url')}`,
        IDENTITY_FIELD_KEYS: `t1:${Buffer.alloc(32, 9).toString('base64url')}`,
        IDENTITY_LEAK_CHECK: 'fake',
      });
      const service = createIdentityService({
        client: createMongoClient({
          uri: MONGO_URI,
          appName: 'bq-test-gate-identity',
          maxPoolSize: 3,
        }),
        releaseClient: createMongoClient({
          uri: MONGO_URI,
          appName: 'bq-test-gate-release',
          maxPoolSize: 1,
        }),
        dbName,
        blindKeys: config.IDENTITY_BLIND_KEYS,
        fieldKeys: config.IDENTITY_FIELD_KEYS,
        leakCheck: leakCheckOf(config),
        // The grants as each test sets them; the roles' own collection is ST-5's.
        grants: (accountId) => Promise.resolve(grantsOf.get(accountId) ?? []),
        tickMs: 3_600_000,
        bootDelayMs: 3_600_000,
        clock,
        logger: { error: () => undefined, warn: () => undefined, info: () => undefined },
        actorOf: () => undefined,
        facades: (() => ({})) as never,
        delivery: { subscribers: new Set(['audit']), deliver: () => Promise.resolve('delivered') },
        alert: () => Promise.resolve(),
        cacheClient: valkey,
      });
      identity = service;
      await service.start();

      const actors = bundleActors();
      const kit = createServerKit({ clock, logger: memoryLogger(), actorOf: actors.actorOf });
      const served = await serve(
        createGatewayApp({
          checks: () => [],
          secrets: [['master', SECRET]],
          proxyHops: 0,
          origins: [],
          gate: testGate([ROUTE], {
            authenticate: (input) => service.sessions.authenticate(input),
            carry: actors.carry,
          }),
          routers: [
            kit.router('logs', [
              kit.route(ROUTE, (ctx) => Promise.resolve({ accountId: ctx.actor?.accountId })),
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
      await identity?.stop();
      const admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-gate', maxPoolSize: 1 });
      await admin.db(dbName).dropDatabase();
      await admin.close();
      valkey.disconnect();
    });

    // The service that beforeAll started.
    const started = (): IdentityService => {
      if (identity === undefined) throw new Error('identity did not start');
      return identity;
    };

    async function signedIn() {
      const identity = started();
      const accountId = new ObjectId().toHexString();
      const device = await identity.devices.ensure(undefined, 'master');
      const tokens = await identity.sessions.open({
        owner: { accountId, personId: new ObjectId().toHexString(), family: 'staff' },
        app: 'master',
        deviceId: device.deviceId,
        browser: 'Chrome on Windows',
        network: '203.0.113.20',
        authenticator: true,
      });
      return { accountId, sessionId: tokens.sessionId, token: tokens.access.token };
    }

    const ask = (token: string) =>
      fetch(`${base}/api/v1/logs/mine`, {
        headers: {
          [EDGE_SECRET_HEADER]: SECRET,
          [APP_HEADER]: 'master',
          [APP_VERSION_HEADER]: '1.0.0',
          cookie: `${SESSION_COOKIES.access}=${token}`,
        },
      });

    const reads = (accountId: string, validUntil = START.getTime() + 3_600_000): Grant[] => [
      {
        role: 'tester',
        permission: ROUTE.permission === 'public' ? '' : ROUTE.permission.name,
        scope: { type: 'global' },
        validUntil,
      },
    ];

    const cached = async (sessionId: string) =>
      (await valkey.get(`${SESSION_CACHE_PREFIX}session:${sessionId}`)) !== null;

    test('a session that ends is 401 at the next request, though its actor was in the cache', async () => {
      const { accountId, sessionId, token } = await signedIn();
      grantsOf.set(accountId, reads(accountId));
      const first = await ask(token);
      expect([first.status, await first.json()]).toEqual([200, { accountId }]);
      expect(await cached(sessionId)).toBe(true);
      expect((await ask(token)).status).toBe(200);

      await started().sessions.end(sessionId, 'signOut');
      const after = await ask(token);
      expect(after.status).toBe(401);
    });

    test('Valkey with nothing in it: the truth comes from the database', async () => {
      const { accountId, sessionId, token } = await signedIn();
      grantsOf.set(accountId, reads(accountId));
      expect((await ask(token)).status).toBe(200);
      await valkey.del(
        `${SESSION_CACHE_PREFIX}session:${sessionId}`,
        `${SESSION_CACHE_PREFIX}session-mark:${sessionId}`,
      );
      expect(await cached(sessionId)).toBe(false);
      await started().sessions.end(sessionId, 'signOut');
      expect((await ask(token)).status).toBe(401);
    });

    test('a role that has ended is 403 at the next call, the cached actor too', async () => {
      const { accountId, sessionId, token } = await signedIn();
      grantsOf.set(accountId, reads(accountId, clock.now().getTime() + 10_000));
      expect((await ask(token)).status).toBe(200);
      expect(await cached(sessionId)).toBe(true);
      clock.advance(10_000);
      expect((await ask(token)).status).toBe(403);
    });
  },
);
