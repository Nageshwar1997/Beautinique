import type { Server } from 'node:http';

import { CLIENT_IP_HEADER, JSON_BODY_LIMIT_BYTES } from '@beautinique/backend-server-kit';
import {
  actionRecordSchema,
  deniedCallSchema,
  securityEventSchema,
} from '@beautinique/service-audit/facade';
import { requestLineSchema } from '@beautinique/service-logs/facade';
import { createFakeClock } from '@beautinique/shared-clock';
import { eventEnvelopeSchema } from '@beautinique/shared-contracts';
import express from 'express';
import { afterEach, describe, expect, test } from 'vitest';

import { createGatewayApp } from '../src/app.ts';
import { appSecretsOf, gatewayConfig, type AppSecrets } from '../src/config.ts';
import { EDGE_SECRET_HEADER, edgeAppOf, OPEN_ROUTES } from '../src/edge.ts';
import { AS_MASTER_WRITE, testGate, testRoutes } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const CURRENT = 'c'.repeat(40);
const OLD = 'o'.repeat(40);
const SELLER = 's'.repeat(40);
const SECRETS: AppSecrets = [
  ['master', CURRENT],
  ['master', OLD],
  ['seller', SELLER],
];

describe("the apps' secret header (SR-002, D-480, AC-GATEWAY-1)", () => {
  test("each app's value says that app; while one changes, its new and its old value both do", () => {
    expect(edgeAppOf(CURRENT, SECRETS)).toBe('master');
    expect(edgeAppOf(OLD, SECRETS)).toBe('master');
    expect(edgeAppOf(SELLER, SECRETS)).toBe('seller');
  });

  test('a wrong, shorter, longer, empty or missing header says no app', () => {
    for (const header of ['x'.repeat(40), CURRENT.slice(1), `${CURRENT}c`, '', undefined]) {
      expect(edgeAppOf(header, SECRETS), String(header)).toBeUndefined();
    }
    expect(edgeAppOf(CURRENT, [])).toBeUndefined();
  });
});

describe('GATEWAY_APP_SECRETS (D-480)', () => {
  const problems = (value: string) =>
    gatewayConfig.keys.GATEWAY_APP_SECRETS.safeParse(value).error?.issues.map(
      (issue) => issue.message,
    ) ?? [];

  test('<app>=<value> pairs with a comma, by the names of the contracts; an app twice while its value changes', () => {
    expect(problems(`master=${CURRENT}`)).toEqual([]);
    expect(problems(`master=${CURRENT}, master=${OLD},super-admin=${SELLER}`)).toEqual([]);
    expect(appSecretsOf(`master=${CURRENT}, seller=${SELLER}`)).toEqual([
      ['master', CURRENT],
      ['seller', SELLER],
    ]);
  });

  test('an app that is not one, a short value, an app three times or one value for two apps are turned away', () => {
    expect(problems(`not-an-app=${CURRENT}`)).toEqual([
      expect.stringContaining('GATEWAY_APP_SECRETS must be <app>=<value> pairs with a comma'),
    ]);
    expect(problems(CURRENT)).toEqual([
      expect.stringContaining('GATEWAY_APP_SECRETS must be <app>=<value> pairs'),
      'GATEWAY_APP_SECRETS must give each app a value of 32 characters or more.',
    ]);
    expect(problems('master=short')).toEqual([
      'GATEWAY_APP_SECRETS must give each app a value of 32 characters or more.',
    ]);
    expect(problems(`master=${CURRENT},master=${OLD},master=${SELLER}`)).toEqual([
      'GATEWAY_APP_SECRETS names an app more than twice: only its new value and its old one.',
    ]);
    expect(problems(`master=${CURRENT},seller=${CURRENT}`)).toEqual([
      'GATEWAY_APP_SECRETS gives one value twice: each app has its own.',
    ]);
  });
});

describe('the edge guard (SR-002, SR-003, SR-105, D-480, AC-GATEWAY-1, AC-GATEWAY-2)', () => {
  let server: Server | undefined;
  const seen: Record<string, unknown>[] = [];

  afterEach(async () => {
    await close(server);
    server = undefined;
    seen.length = 0;
  });

  async function gateway(proxyHops = 0) {
    const router = express.Router();
    router.all('/api/v1/logs/peek', (request, response) => {
      seen.push({
        secret: request.get(EDGE_SECRET_HEADER),
        ip: request.get(CLIENT_IP_HEADER),
        requestId: request.get('x-request-id'),
      });
      response.json({ ok: true });
    });
    const served = await serve(
      createGatewayApp({
        checks: () => [],
        secrets: SECRETS,
        proxyHops,
        origins: [],
        gate: testGate(testRoutes(['/api/v1/logs/peek'])),
        routers: [router],
        clock: createFakeClock(new Date('2026-12-02T10:00:00.000Z')),
        logger: memoryLogger(),
      }),
    );
    server = served.server;
    return served.base;
  }

  test('without the secret only GET and HEAD /health, GET /wake and GET and HEAD /ping answer; anything else is a 403 with no body', async () => {
    const base = await gateway();
    expect((await fetch(`${base}/health`)).status).toBe(200);
    // An uptime monitor's HEAD (QA-Q-12): the same answer, with no body.
    const head = await fetch(`${base}/health`, { method: 'HEAD' });
    expect([head.status, await head.text()]).toEqual([200, '']);
    expect((await fetch(`${base}/wake`)).status).toBe(204);
    // The outside pingers' path (D-523 rule 5), with a free monitor's HEAD too.
    expect((await fetch(`${base}/ping`)).status).toBe(204);
    expect((await fetch(`${base}/ping`, { method: 'HEAD' })).status).toBe(204);
    for (const [method, path] of [
      ['GET', '/api/v1/logs/peek'],
      ['POST', '/api/v1/logs/peek'],
      ['GET', '/ready'],
      ['GET', '/'],
      ['GET', '/wp-admin'],
      ['POST', '/wake'],
      ['HEAD', '/wake'],
      ['OPTIONS', '/wake'],
      ['POST', '/ping'],
      ['OPTIONS', '/ping'],
      ['GET', '/ping/'],
      ['GET', '/PING'],
      ['OPTIONS', '/health'],
      ['HEAD', '/ready'],
      ['HEAD', '/health/'],
      ['GET', '/health/'],
      ['GET', '/HEALTH'],
    ] as const) {
      const answer = await fetch(`${base}${path}`, { method });
      expect([answer.status, await answer.text()], `${method} ${path}`).toEqual([403, '']);
      expect(answer.headers.get('content-type'), path).toBeNull();
      expect(answer.headers.get('cache-control'), path).toBe('no-store');
      expect(answer.headers.get('x-powered-by'), path).toBeNull();
    }
    expect(seen).toEqual([]);
  });

  test('a wrong secret is no secret; the current one and the old one while it changes both pass', async () => {
    const base = await gateway();
    const status = async (secret: string) =>
      (
        await fetch(`${base}/api/v1/logs/peek`, {
          headers: { [EDGE_SECRET_HEADER]: secret, ...AS_MASTER_WRITE },
        })
      ).status;
    expect(await status('x'.repeat(40))).toBe(403);
    expect(await status(CURRENT)).toBe(200);
    expect(await status(OLD)).toBe(200);
  });

  test('the secret header is taken off; the services get one request id and the IP of the gateway', async () => {
    const base = await gateway();
    await fetch(`${base}/api/v1/logs/peek`, {
      headers: {
        [EDGE_SECRET_HEADER]: CURRENT,
        ...AS_MASTER_WRITE,
        [CLIENT_IP_HEADER]: '203.0.113.66',
        'x-request-id': 'req-safe-1',
      },
    });
    await fetch(`${base}/api/v1/logs/peek`, {
      headers: {
        [EDGE_SECRET_HEADER]: CURRENT,
        ...AS_MASTER_WRITE,
        'x-request-id': 'bad id\twith tab',
      },
    });
    expect(seen[0]).toEqual({ secret: undefined, ip: '127.0.0.1', requestId: 'req-safe-1' });
    expect(seen[1]?.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('a request id from outside is kept up to 64 characters, and every record of the request takes what is kept', async () => {
    const base = await gateway();
    for (const length of [64, 65, 128, 129]) {
      await fetch(`${base}/api/v1/logs/peek`, {
        headers: {
          [EDGE_SECRET_HEADER]: CURRENT,
          ...AS_MASTER_WRITE,
          'x-request-id': 'r'.repeat(length),
        },
      });
    }
    const kept = seen.map((line) => line.requestId);
    expect(kept).toEqual([
      'r'.repeat(64),
      ...[65, 128, 129].map(() => expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown),
    ]);
    // The records that carry it: a longer one would be refused there, and the record be lost.
    for (const id of kept) {
      for (const [name, field] of [
        ["a request's line", requestLineSchema.shape.requestId],
        ['a denied call', deniedCallSchema.shape.requestId],
        ['a security event', securityEventSchema.shape.requestId],
        ['an audited action', actionRecordSchema.shape.requestId],
        ['an event', eventEnvelopeSchema.shape.correlationId],
      ] as const) {
        expect(field.safeParse(id).success, name).toBe(true);
      }
    }
  });

  test("behind Render's 3 hops (D-518): with the secret, the IP the app platform wrote; a forged one never", async () => {
    const base = await gateway(3);
    // As measured live: the caller (the app platform wrote it), the app platform (Cloudflare added
    // it), the Cloudflare edge (Render's edge added it) and Render's inner proxy (it added itself).
    const chain = '198.51.100.20, 76.76.21.9, 172.70.1.2, 10.27.0.5';
    for (const forwardedFor of [chain, `203.0.113.66, ${chain}`]) {
      await fetch(`${base}/api/v1/logs/peek`, {
        headers: {
          [EDGE_SECRET_HEADER]: CURRENT,
          ...AS_MASTER_WRITE,
          'x-forwarded-for': forwardedFor,
        },
      });
    }
    expect(seen.map((line) => line.ip)).toEqual(['198.51.100.20', '198.51.100.20']);
  });

  test('SR-007: a body that says it is over 100 KB is a 413 in the one shape, before it is read', async () => {
    const base = await gateway();
    const answer = await fetch(`${base}/api/v1/logs/peek`, {
      method: 'POST',
      headers: {
        [EDGE_SECRET_HEADER]: CURRENT,
        ...AS_MASTER_WRITE,
        'content-type': 'application/json',
        'x-request-id': 'req-big',
      },
      body: JSON.stringify({ text: 'x'.repeat(JSON_BODY_LIMIT_BYTES) }),
    });
    expect(answer.status).toBe(413);
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    expect(await answer.json()).toMatchObject({
      error: { code: 'PAYLOAD_TOO_LARGE', requestId: 'req-big' },
    });
    expect(seen).toEqual([]);

    const small = await fetch(`${base}/api/v1/logs/peek`, {
      method: 'POST',
      headers: {
        [EDGE_SECRET_HEADER]: CURRENT,
        ...AS_MASTER_WRITE,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ text: 'x'.repeat(JSON_BODY_LIMIT_BYTES - 20) }),
    });
    expect(small.status).toBe(200);
  });

  test('the open routes are exact: these methods and these paths only', () => {
    expect(OPEN_ROUTES).toEqual([
      { method: 'GET', path: '/health' },
      { method: 'HEAD', path: '/health' },
      { method: 'GET', path: '/wake' },
      { method: 'GET', path: '/ping' },
      { method: 'HEAD', path: '/ping' },
    ]);
  });
});
