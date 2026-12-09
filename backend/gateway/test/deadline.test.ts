import type { Server } from 'node:http';

import { createFakeClock } from '@beautinique/shared-clock';
import express from 'express';
import { afterEach, describe, expect, test } from 'vitest';

import { createGatewayApp } from '../src/app.ts';
import { DEADLINE_RETRY_AFTER_SECONDS, REQUEST_TIMEOUT_MS } from '../src/deadline.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { createForwarder } from '../src/forward.ts';
import { AS_MASTER, testGate, testRoutes } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const SECRET = 's'.repeat(40);
const withSecret = { [EDGE_SECRET_HEADER]: SECRET, ...AS_MASTER };
const clock = createFakeClock(new Date('2026-12-02T10:00:00.000Z'));
const later = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

describe('the 30 s deadline (SR-007, D-480, AC-GATEWAY-7)', () => {
  const servers: Server[] = [];

  afterEach(async () => {
    for (const server of servers.splice(0)) await close(server);
  });

  async function start(options: Partial<Parameters<typeof createGatewayApp>[0]>) {
    const served = await serve(
      createGatewayApp({
        checks: () => [],
        secrets: [['master', SECRET]] as const,
        proxyHops: 0,
        origins: [],
        gate: testGate(
          testRoutes(['/api/v1/logs/slow', '/api/v1/logs/quick', '/api/v1/logs/stream'], ['GET']),
        ),
        clock,
        logger: memoryLogger(),
        ...options,
      }),
    );
    servers.push(served.server);
    return served.base;
  }

  test('a request ends at 30 s', () => {
    expect(REQUEST_TIMEOUT_MS).toBe(30_000);
    expect(DEADLINE_RETRY_AFTER_SECONDS).toBe(5);
  });

  test('no answer by the deadline is a 503 in the one shape, with the request id and Retry-After', async () => {
    let lateDone: () => void = () => undefined;
    const late = new Promise<void>((resolve) => {
      lateDone = resolve;
    });
    const router = express.Router();
    router.get('/api/v1/logs/slow', (_request, response) => {
      setTimeout(() => {
        if (!response.headersSent) response.json({ late: true });
        lateDone();
      }, 150);
    });
    const base = await start({ routers: [router], timeoutMs: 50 });

    const answer = await fetch(`${base}/api/v1/logs/slow`, {
      headers: { ...withSecret, 'x-request-id': 'req-slow' },
    });
    expect(answer.status).toBe(503);
    expect(answer.headers.get('retry-after')).toBe('5');
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    expect(answer.headers.get('x-request-id')).toBe('req-slow');
    expect(await answer.json()).toMatchObject({
      error: { code: 'SERVICE_UNAVAILABLE', requestId: 'req-slow' },
    });
    await late;
  });

  test('an answer in time is not touched, and its timer does not fire after it', async () => {
    const router = express.Router();
    router.get('/api/v1/logs/quick', (_request, response) => {
      response.json({ quick: true });
    });
    const base = await start({ routers: [router], timeoutMs: 50 });
    const answer = await fetch(`${base}/api/v1/logs/quick`, { headers: withSecret });
    expect(await answer.json()).toEqual({ quick: true });
    await later(100);
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });

  test('an answer already on its way is let be', async () => {
    const router = express.Router();
    router.get('/api/v1/logs/stream', (_request, response) => {
      response.status(200).type('text/plain');
      response.write('a');
      setTimeout(() => response.end('b'), 150);
    });
    const base = await start({ routers: [router], timeoutMs: 50 });
    const answer = await fetch(`${base}/api/v1/logs/stream`, { headers: withSecret });
    expect([answer.status, await answer.text()]).toEqual([200, 'ab']);
  });

  test('split mode: a service process that answers after the deadline is dropped, and the gateway goes on', async () => {
    const upstream = express();
    upstream.get('/api/v1/logs/slow', (_request, response) => {
      setTimeout(() => response.json({ late: true }), 150);
    });
    const service = await serve(upstream);
    servers.push(service.server);
    const port = Number(new URL(service.base).port);
    const base = await start({
      forward: createForwarder({ portOf: () => port, timeoutMs: 1_000 }),
      timeoutMs: 50,
    });

    const answer = await fetch(`${base}/api/v1/logs/slow`, { headers: withSecret });
    expect(answer.status).toBe(503);
    await later(250);
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });
});
