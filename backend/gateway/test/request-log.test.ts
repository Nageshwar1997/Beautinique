import type { Server } from 'node:http';

import type { RequestLine } from '@beautinique/service-logs/facade';
import { requestLineSchema } from '@beautinique/service-logs/facade';
import { createFakeClock } from '@beautinique/shared-clock';
import { ACTIVITY_HEADER, BACKGROUND_ACTIVITY } from '@beautinique/shared-contracts';
import express from 'express';
import { afterEach, describe, expect, test, vi } from 'vitest';

import type { Actor } from '@beautinique/backend-server-kit';

import { createGatewayApp } from '../src/app.ts';
import { createTraffic } from '../src/traffic.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { AGENT_MAX, agentOf } from '../src/request-log.ts';
import { AS_MASTER, AS_MASTER_WRITE, testGate, testRoute } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const MASTER = 'm'.repeat(40);
const START = new Date('2026-12-09T10:00:00.000Z');

const ACTOR: Actor = {
  accountId: '64b000000000000000000001',
  personId: 'per-1',
  app: 'master',
  sessionId: '64b000000000000000000002',
  deviceId: 'dev-1',
  authenticator: true,
  grants: [],
};

const ROUTES = [
  testRoute('GET', '/api/v1/logs/open'),
  testRoute('POST', '/api/v1/logs/open'),
  testRoute('GET', '/api/v1/logs/mine', { session: true }),
  testRoute('GET', '/api/v1/logs/broken'),
  testRoute('GET', '/api/v1/logs/slow'),
  testRoute('GET', '/api/v1/logs/huge'),
  testRoute('GET', '/api/v1/logs/odd'),
];

const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.39 Mobile Safari/537.36';

const secret = { [EDGE_SECRET_HEADER]: MASTER };

describe("the browser's short form (SR-077)", () => {
  test.each([
    [CHROME_ANDROID, 'Chrome 131 on Android'],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.51',
      'Edge 131 on Windows',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0',
      'Opera 115 on Windows',
    ],
    [
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
      'Samsung Internet 27 on Android',
    ],
    [
      'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
      'Firefox 133 on Linux',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
      'Firefox 133 on iOS',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
      'Chrome 131 on iOS',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      'Safari 18 on iOS',
    ],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
      'Safari 18 on macOS',
    ],
    [
      'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Chrome 131 on ChromeOS',
    ],
    ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Bot'],
    ['curl/8.9.1', 'Another browser on another system'],
  ])('%s', (userAgent, short) => {
    expect(agentOf(userAgent)).toBe(short);
  });

  test('none, or an empty one, is no short form; a long one is cut to 80', () => {
    expect(agentOf(undefined)).toBeUndefined();
    expect(agentOf('')).toBeUndefined();
    const long = agentOf(`Chrome/${'9'.repeat(200)} Windows`);
    expect(long).toHaveLength(AGENT_MAX);
    expect(long?.startsWith('Chrome 999')).toBe(true);
  });
});

describe("each request's line for the logs (SR-077, SR-094, SR-105, ST-5)", () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  async function gateway(options: { failAppend?: boolean } = {}) {
    const clock = createFakeClock(START);
    const lines: { line: RequestLine; requestId: string }[] = [];
    const logger = memoryLogger();
    const traffic = createTraffic(clock);
    const router = express.Router();
    router.get('/api/v1/logs/open', (_request, response) => {
      clock.advance(25);
      response.json({ ok: true });
    });
    router.post('/api/v1/logs/open', (_request, response) => {
      response.status(201).json({ ok: true });
    });
    router.get('/api/v1/logs/mine', (_request, response) => {
      response.json({ ok: true });
    });
    // A service's error answer in pieces, as the forwarder pipes it in split mode.
    router.get('/api/v1/logs/broken', (_request, response) => {
      response.status(409).type('application/json');
      response.write('{"error":{"code":"CON');
      response.end(Buffer.from('FLICT","message":"No."}}'));
    });
    // An answer that never comes: the client goes away.
    const slow = { asked: 0 };
    router.get('/api/v1/logs/slow', () => {
      slow.asked += 1;
    });
    // An answer that is not an error, whose body looks like one.
    router.get('/api/v1/logs/huge', (_request, response) => {
      response.json({ error: { code: 'NOPE' } });
    });
    // Error answers whose body has no code of the one shape.
    router.get('/api/v1/logs/odd', (request, response) => {
      const bodies: Record<string, string> = {
        text: 'not json',
        number: '{"error":{"code":42}}',
        lower: '{"error":{"code":"lower"}}',
        none: '{"error":null}',
        late: 'x{"error":{"code":"LATE"}}',
        dash: '{"error":{"code":"ABC-1"}}',
        long: `{"error":{"code":"${'A'.repeat(65)}"}}`,
        digit: '{"error":{"code":"1ABC"}}',
        longest: `{"error":{"code":"${'A'.repeat(64)}","message":"${'x'.repeat(200)}"}}`,
      };
      response
        .status(400)
        .type('application/json')
        .end(bodies[String(request.get('x-body'))]);
    });
    const served = await serve(
      createGatewayApp({
        checks: () => [],
        secrets: [['master', MASTER]],
        proxyHops: 0,
        origins: [],
        gate: testGate(ROUTES, {
          authenticate: () => Promise.resolve({ actor: ACTOR }),
        }),
        log: (line, requestId) => {
          if (options.failAppend === true) return Promise.reject(new Error('logs is down'));
          lines.push({ line, requestId });
          return Promise.resolve(null);
        },
        routers: [router],
        traffic,
        clock,
        logger,
      }),
    );
    server = served.server;
    const linesAfter = async (count: number) => {
      for (let tries = 0; tries < 200 && lines.length < count; tries += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      return lines.map(({ line }) => line);
    };
    return { base: served.base, lines, linesAfter, logger, traffic, slow };
  }

  test('D-493: the bytes of every answer, written in pieces too, are counted, and none is left running', async () => {
    const { base, linesAfter, traffic } = await gateway();
    const headers = { ...secret, ...AS_MASTER, 'x-app-version': '1.0.0' };
    const broken = await (await fetch(`${base}/api/v1/logs/broken`, { headers })).text();
    const open = await (await fetch(`${base}/api/v1/logs/open`, { headers })).text();
    await linesAfter(2);
    expect(traffic.probe()).toEqual({
      inFlight: 0,
      bytesSentHour: Buffer.byteLength(broken) + Buffer.byteLength(open),
    });
  });

  test("an app's request: the route's template, its status, time, IP, app, browser and background", async () => {
    const { base, lines, linesAfter } = await gateway();
    const answer = await fetch(`${base}/api/v1/logs/open?q=private`, {
      headers: {
        ...secret,
        ...AS_MASTER,
        'x-app-version': '1.0.0',
        'x-request-id': 'req-line',
        'user-agent': CHROME_ANDROID,
        [ACTIVITY_HEADER]: BACKGROUND_ACTIVITY,
      },
    });
    expect(answer.status).toBe(200);
    const [line] = await linesAfter(1);
    expect(line).toEqual({
      kind: 'request',
      at: START.toISOString(),
      requestId: 'req-line',
      method: 'GET',
      route: '/api/v1/logs/open',
      status: 200,
      durationMs: 25,
      ip: '127.0.0.1',
      app: 'master',
      agent: 'Chrome 131 on Android',
      background: true,
    });
    expect(lines[0]?.requestId).toBe('req-line');
    expect(requestLineSchema.safeParse(line).success).toBe(true);
  });

  test('a signed-in request has its account; a call that is not in the background says nothing of it', async () => {
    const { base, linesAfter } = await gateway();
    await fetch(`${base}/api/v1/logs/mine`, {
      headers: {
        ...secret,
        ...AS_MASTER,
        'x-app-version': '1.0.0',
        cookie: '__Host-bq_access=tok-1',
      },
    });
    const [line] = await linesAfter(1);
    expect(line).toMatchObject({
      route: '/api/v1/logs/mine',
      status: 200,
      accountId: ACTOR.accountId,
    });
    expect(line).not.toHaveProperty('background');
    // Node's fetch says only `node`: a short form of neither browser nor system.
    expect(line?.agent).toBe('Another browser on another system');
  });

  test("an error's code comes from its answer: the gate's, and a service's piped in pieces", async () => {
    const { base, linesAfter } = await gateway();
    const headers = { ...secret, ...AS_MASTER, 'x-app-version': '1.0.0' };
    await fetch(`${base}/api/v1/logs/nowhere/at/all`, { headers });
    await fetch(`${base}/api/v1/logs/mine`, { headers });
    await fetch(`${base}/api/v1/logs/broken`, { headers });
    await fetch(`${base}/api/v1/logs/open`, {
      method: 'POST',
      headers: { ...headers, ...AS_MASTER_WRITE },
    });
    const lines = await linesAfter(4);
    expect(lines.map(({ route, status, errorCode }) => [route, status, errorCode])).toEqual([
      ['/*', 404, 'NOT_FOUND'],
      ['/api/v1/logs/mine', 401, 'UNAUTHENTICATED'],
      ['/api/v1/logs/broken', 409, 'CONFLICT'],
      ['/api/v1/logs/open', 201, undefined],
    ]);
  });

  test('only the start of an error answer gives its code, and only a code of the one shape', async () => {
    const { base, linesAfter } = await gateway();
    const headers = { ...secret, ...AS_MASTER, 'x-app-version': '1.0.0' };
    await fetch(`${base}/api/v1/logs/huge`, { headers });
    const bodies = ['text', 'number', 'lower', 'none', 'late', 'dash', 'long', 'digit', 'longest'];
    for (const body of bodies) {
      await fetch(`${base}/api/v1/logs/odd`, { headers: { ...headers, 'x-body': body } });
    }
    const lines = await linesAfter(1 + bodies.length);
    expect(lines.map(({ status, errorCode }) => [status, errorCode])).toEqual([
      [200, undefined],
      ...bodies.slice(0, -1).map(() => [400, undefined]),
      [400, 'A'.repeat(64)],
    ]);
  });

  test('a request with no secret is rejected; a /wake from an app is wake; a /ping from outside is ping; /health, GET or HEAD, has no line', async () => {
    const { base, linesAfter } = await gateway();
    // No browser at all: the line has no short form of one.
    const rejected = await fetch(`${base}/api/v1/logs/open`, { headers: { 'user-agent': '' } });
    // Watching the body changes nothing of it: the edge's 403 still has none.
    expect([rejected.status, await rejected.text()]).toEqual([403, '']);
    await fetch(`${base}/wake`);
    await fetch(`${base}/ping`, { method: 'HEAD' });
    await fetch(`${base}/health`);
    await fetch(`${base}/health`, { method: 'HEAD' });
    await fetch(`${base}/ready`, { headers: secret });
    const lines = await linesAfter(4);
    // A line has only the fields it has: none is there with no value.
    expect(Object.keys(lines[0] ?? {}).sort()).toEqual(
      ['at', 'durationMs', 'ip', 'kind', 'method', 'requestId', 'route', 'status'].sort(),
    );
    expect(lines.map(({ kind, route, status, app }) => ({ kind, route, status, app }))).toEqual([
      { kind: 'rejected', route: '/api/v1/logs/open', status: 403, app: undefined },
      { kind: 'wake', route: '/wake', status: 204, app: undefined },
      { kind: 'ping', route: '/ping', status: 204, app: undefined },
      { kind: 'request', route: '/*', status: 200, app: 'master' },
    ]);
  });

  test('a client that goes away before its answer is a line of its own status, written once', async () => {
    const { base, linesAfter, slow } = await gateway();
    const leaving = new AbortController();
    const asked = fetch(`${base}/api/v1/logs/slow`, {
      headers: { ...secret, ...AS_MASTER, 'x-app-version': '1.0.0' },
      signal: leaving.signal,
    }).catch(() => undefined);
    // The client goes away once its request is at the route, not after a guessed time.
    await vi.waitUntil(() => slow.asked === 1, { timeout: 1_000, interval: 2 });
    leaving.abort();
    await asked;
    // `close` comes once and its line is pushed inside it: the first line is the only one.
    const lines = await linesAfter(1);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ route: '/api/v1/logs/slow', status: 499 });
  });

  test('a line that logs does not take is logged here, and the answer is the same', async () => {
    const { base, logger } = await gateway({ failAppend: true });
    const answer = await fetch(`${base}/api/v1/logs/open`, {
      headers: { ...secret, ...AS_MASTER, 'x-app-version': '1.0.0', 'x-request-id': 'req-lost' },
    });
    expect(answer.status).toBe(200);
    for (let tries = 0; tries < 200 && logger.errors.length === 0; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(logger.errors).toEqual([
      {
        fields: { err: new Error('logs is down'), requestId: 'req-lost' },
        message: 'The line of a request was not written.',
      },
    ]);
  });
});
