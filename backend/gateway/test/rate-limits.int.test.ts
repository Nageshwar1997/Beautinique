import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Socket } from 'node:net';

import { createMemoryCounter, createValkeyCounter } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { APP_HEADER, APP_VERSION_HEADER, type AnyRoute } from '@beautinique/shared-contracts';
import express from 'express';
import { Redis } from 'ioredis';
import { afterAll, afterEach, describe, expect, test } from 'vitest';

import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import {
  createRequestLimits,
  DEFAULT_RATE_LIMITS,
  RATE_LIMIT_PREFIX,
  type RateLimitValues,
} from '../src/rate-limits.ts';
import { originOf, testGate, testRoute } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

// The tests' real Valkey (`npm run infra:up -- backend`); always up in the CI.
const VALKEY_PORT = Number(process.env['BQ_VALKEY_PORT'] ?? 6379);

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

const runs = process.env['CI'] !== undefined || (await reachable(VALKEY_PORT));
if (!runs) console.warn('Valkey does not answer: rate-limits.int.test.ts is skipped.');

const SECRET = 'm'.repeat(40);
const READ = testRoute('GET', '/api/v1/logs/products');
// A route of a class that stops while Valkey is out of reach (SR-008).
const SIGN_IN: AnyRoute = { ...testRoute('POST', '/api/v1/logs/sign-in'), rateLimit: 'sign-in' };

const headersOf = (method: string) => ({
  [EDGE_SECRET_HEADER]: SECRET,
  [APP_HEADER]: 'master',
  [APP_VERSION_HEADER]: '1.0.0',
  ...(method === 'GET' ? {} : { origin: originOf('master') }),
});

describe.skipIf(!runs)(
  "the gateway's rate limits on Valkey, for real (AC-GATEWAY-3, SR-008)",
  () => {
    // Each run its own keys under the gateway's prefix, gone at the end.
    const prefix = `${RATE_LIMIT_PREFIX}test:${randomUUID().slice(0, 8)}:`;
    const valkey = new Redis(`redis://127.0.0.1:${String(VALKEY_PORT)}`, {
      maxRetriesPerRequest: 1,
    });
    let server: Server | undefined;

    afterEach(async () => {
      await close(server);
      server = undefined;
    });

    afterAll(async () => {
      const keys = await valkey.keys(`${prefix}*`);
      if (keys.length > 0) await valkey.del(...keys);
      await valkey.quit();
    });

    async function gateway(client: Redis, limits: RateLimitValues) {
      const clock = createFakeClock(new Date('2026-12-09T10:00:00.000Z'));
      const router = express.Router();
      router.get('/api/v1/logs/products', (_request, response) => {
        response.json({ ok: true });
      });
      router.post('/api/v1/logs/sign-in', (_request, response) => {
        response.json({ ok: true });
      });
      const served = await serve(
        createGatewayApp({
          checks: () => [],
          secrets: [['master', SECRET]],
          proxyHops: 0,
          origins: [],
          gate: testGate([READ, SIGN_IN], {
            limits: createRequestLimits({
              counter: createValkeyCounter(client, { prefix }),
              local: createMemoryCounter(clock),
              limits,
            }),
          }),
          routers: [router],
          clock,
          logger: memoryLogger(),
        }),
      );
      server = served.server;
      return served.base;
    }

    test('one over each limit is a 429 with Retry-After; the count is in Valkey under the prefix', async () => {
      const base = await gateway(valkey, {
        ...DEFAULT_RATE_LIMITS,
        network: { ...DEFAULT_RATE_LIMITS.network, read: { limit: 3, windowMs: 60_000 } },
      });
      const statuses: number[] = [];
      for (let at = 0; at < 4; at += 1) {
        const answer = await fetch(`${base}/api/v1/logs/products`, { headers: headersOf('GET') });
        statuses.push(answer.status);
        if (answer.status === 429) {
          expect(Number(answer.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
          expect(Number(answer.headers.get('retry-after'))).toBeLessThanOrEqual(60);
          expect(await answer.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } });
        }
      }
      expect(statuses).toEqual([200, 200, 200, 429]);
      expect(await valkey.get(`${prefix}read:ip:127.0.0.1`)).toBe('4');
      expect(await valkey.get(`${prefix}read:api:127.0.0.1`)).toBe('4');
    });

    test('Valkey out of reach: sign-in is a 503, a product page is a 200', async () => {
      // A client of a port where nothing answers: every count fails at once.
      const down = new Redis('redis://127.0.0.1:1', {
        lazyConnect: true,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 0,
      });
      down.on('error', () => undefined);
      try {
        const base = await gateway(down, DEFAULT_RATE_LIMITS);
        const signIn = await fetch(`${base}/api/v1/logs/sign-in`, {
          method: 'POST',
          headers: headersOf('POST'),
        });
        expect([signIn.status, signIn.headers.get('retry-after')]).toEqual([503, '5']);
        expect(await signIn.json()).toMatchObject({ error: { code: 'SERVICE_UNAVAILABLE' } });
        const page = await fetch(`${base}/api/v1/logs/products`, { headers: headersOf('GET') });
        expect(page.status).toBe(200);
      } finally {
        down.disconnect();
      }
    });
  },
);
