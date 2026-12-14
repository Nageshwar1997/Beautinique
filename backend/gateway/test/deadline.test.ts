import { EventEmitter } from 'node:events';
import type { Server } from 'node:http';

import { createFakeClock } from '@beautinique/shared-clock';
import express from 'express';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { createGatewayApp } from '../src/app.ts';
import {
  createDeadline,
  DEADLINE_RETRY_AFTER_SECONDS,
  REQUEST_TIMEOUT_MS,
} from '../src/deadline.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { createForwarder } from '../src/forward.ts';
import { AS_MASTER, testGate, testRoutes } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const SECRET = 's'.repeat(40);
const withSecret = { [EDGE_SECRET_HEADER]: SECRET, ...AS_MASTER };
const clock = createFakeClock(new Date('2026-12-02T10:00:00.000Z'));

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
    // The route answers only when the test says, after the deadline's 503.
    let answerLate: () => void = () => undefined;
    const router = express.Router();
    router.get('/api/v1/logs/slow', (_request, response) => {
      answerLate = () => {
        if (!response.headersSent) response.json({ late: true });
      };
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
    answerLate();
  });

  test('an answer in time is not touched', async () => {
    const router = express.Router();
    router.get('/api/v1/logs/quick', (_request, response) => {
      response.json({ quick: true });
    });
    const base = await start({ routers: [router], timeoutMs: 50 });
    const answer = await fetch(`${base}/api/v1/logs/quick`, { headers: withSecret });
    expect(await answer.json()).toEqual({ quick: true });
  });

  test("the deadline's timer goes with the answer, so it never fires after it", () => {
    vi.useFakeTimers();
    try {
      const response = Object.assign(new EventEmitter(), { headersSent: false, status: vi.fn() });
      const next = vi.fn();
      createDeadline(50)({ get: () => undefined } as never, response as never, next);
      expect(next).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(1);
      response.headersSent = true;
      response.emit('finish');
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(1_000);
      expect(response.status).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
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
    // The service answers only when the test says, after the deadline's 503.
    let answerLate: () => Promise<void> = () => Promise.resolve();
    const upstream = express();
    upstream.get('/api/v1/logs/slow', (_request, response) => {
      answerLate = () =>
        new Promise<void>((resolve) => {
          response.once('close', resolve);
          response.json({ late: true });
        });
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
    await answerLate();
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });
});
