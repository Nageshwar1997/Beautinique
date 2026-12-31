import type { Server } from 'node:http';

import {
  bindFacade,
  createServerKit,
  createVerifier,
  defineFacade,
} from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import express from 'express';
import { string, strictObject } from 'zod';
import { afterEach, describe, expect, test } from 'vitest';

import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { createForwarder } from '../src/forward.ts';
import { splitPortOf } from '../src/registry.ts';
import { facadesByService, splitResolver } from '../src/resolver.ts';
import { AS_MASTER, AS_MASTER_WRITE, testGate, testRoutes } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const clock = createFakeClock(new Date('2026-12-01T10:00:00.000Z'));
const SECRET = 's'.repeat(40);
const withSecret = { [EDGE_SECRET_HEADER]: SECRET, ...AS_MASTER };
const withSecretWrite = { [EDGE_SECRET_HEADER]: SECRET, ...AS_MASTER_WRITE };

describe('split mode: the gateway forwards to a service process (D-479)', () => {
  const servers: Server[] = [];

  afterEach(async () => {
    for (const server of servers.splice(0)) await close(server);
  });

  async function upstream() {
    const app = express();
    app.use(express.json());
    app.post('/api/v1/logs/echo', (request, response) => {
      response
        .status(201)
        .set('x-echo', 'yes')
        .json({
          query: request.query,
          body: request.body as unknown,
          requestId: request.get('x-request-id'),
          host: request.get('host'),
          clientIp: request.get('x-beautinique-client-ip'),
          secret: request.get(EDGE_SECRET_HEADER) ?? null,
        });
    });
    const served = await serve(app);
    servers.push(served.server);
    return Number(new URL(served.base).port);
  }

  async function gateway(portOf: (service: string) => number | undefined) {
    const served = await serve(
      createGatewayApp({
        checks: () => [],
        secrets: [['master', SECRET]] as const,
        proxyHops: 0,
        origins: [],
        gate: testGate(testRoutes(['/api/v1/logs/echo'])),
        forward: createForwarder({ portOf, timeoutMs: 1_000 }),
        clock,
        logger: memoryLogger(),
      }),
    );
    servers.push(served.server);
    return served.base;
  }

  test("a call under /api/v1/<service>/ goes to that service's process, as it came", async () => {
    const port = await upstream();
    const base = await gateway((service) => (service === 'logs' ? port : undefined));

    const answer = await fetch(`${base}/api/v1/logs/echo?page=2`, {
      method: 'POST',
      headers: { ...withSecretWrite, 'content-type': 'application/json', 'x-request-id': 'req-7' },
      body: JSON.stringify({ text: 'hi' }),
    });

    expect(answer.status).toBe(201);
    expect(answer.headers.get('x-echo')).toBe('yes');
    expect(await answer.json()).toEqual({
      query: { page: '2' },
      body: { text: 'hi' },
      requestId: 'req-7',
      host: `127.0.0.1:${String(port)}`,
      clientIp: '127.0.0.1',
      secret: null,
    });
  });

  test('a service with no process, or a path outside /api/v1/, is the 404', async () => {
    const base = await gateway(() => undefined);
    for (const path of ['/api/v1/logs/echo', '/elsewhere']) {
      const answer = await fetch(`${base}${path}`, { headers: withSecret });
      expect(answer.status, path).toBe(404);
      expect(await answer.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    }
  });

  test('a process that does not answer is a 503 in the one shape, with Retry-After', async () => {
    const port = await upstream();
    // The process has gone: its server is closed, not given a guessed time to close.
    await Promise.all(servers.splice(0).map((server) => close(server)));
    const base = await gateway(() => port);

    const answer = await fetch(`${base}/api/v1/logs/echo`, {
      method: 'POST',
      headers: withSecretWrite,
    });
    expect(answer.status).toBe(503);
    expect(answer.headers.get('retry-after')).toBe('5');
    expect(await answer.json()).toMatchObject({
      error: { code: 'SERVICE_UNAVAILABLE', requestId: expect.any(String) as string },
    });
  });

  test("a facade call in split mode is signed HTTP to the owner's process (SR-071)", async () => {
    const echoFacade = defineFacade('logs', {
      echo: { input: strictObject({ text: string('text is required.') }), output: string('') },
    });
    const key = { id: 'split', secret: Buffer.alloc(32, 7) };
    const kit = createServerKit({ clock, logger: memoryLogger(), actorOf: () => undefined });
    const { facade, implementation } = bindFacade(echoFacade, {
      echo: ({ text }) => Promise.resolve(`echo ${text}`),
    });
    const app = express();
    app.use(kit.facadeRouter(facade, implementation, { verifier: createVerifier([key], clock) }));
    const served = await serve(app);
    servers.push(served.server);
    const port = Number(new URL(served.base).port);

    const client = splitResolver({ key, clock, portOf: () => port })(echoFacade);
    expect(await client.echo({ text: 'hi' }, { actor: undefined, requestId: 'r1' })).toBe(
      'echo hi',
    );

    const stranger = splitResolver({
      key: { id: 'split', secret: Buffer.alloc(32, 9) },
      clock,
      portOf: () => port,
    })(echoFacade);
    await expect(
      stranger.echo({ text: 'hi' }, { actor: undefined, requestId: 'r2' }),
    ).rejects.toMatchObject({
      status: 401,
    });
    expect(() => splitResolver({ key, clock, portOf: () => undefined })(echoFacade)).toThrow(
      'logs has no process of its own.',
    );
  });

  test("D-508: a service's two facades are one router, so a call of either is answered; a name in both is an error", async () => {
    const own = defineFacade('logs', {
      echo: { input: strictObject({ text: string('text is required.') }), output: string('') },
    });
    const ops = defineFacade('logs', {
      opsEcho: { input: strictObject({ text: string('text is required.') }), output: string('') },
    });
    const key = { id: 'split', secret: Buffer.alloc(32, 7) };
    const kit = createServerKit({ clock, logger: memoryLogger(), actorOf: () => undefined });
    const bindings = [
      bindFacade(own, { echo: ({ text }) => Promise.resolve(`own ${text}`) }),
      bindFacade(ops, { opsEcho: ({ text }) => Promise.resolve(`ops ${text}`) }),
    ];
    const merged = facadesByService(bindings);
    expect(merged).toHaveLength(1);
    const app = express();
    for (const { facade, implementation } of merged) {
      app.use(kit.facadeRouter(facade, implementation, { verifier: createVerifier([key], clock) }));
    }
    const served = await serve(app);
    servers.push(served.server);
    const resolve = splitResolver({ key, clock, portOf: () => Number(new URL(served.base).port) });
    const call = { actor: undefined, requestId: 'r3' };

    expect(await resolve(own).echo({ text: 'a' }, call)).toBe('own a');
    expect(await resolve(ops).opsEcho({ text: 'b' }, call)).toBe('ops b');
    // One facade of a service stays as it is.
    expect(facadesByService([bindings[0] as (typeof bindings)[0]])).toEqual([bindings[0]]);
    expect(() =>
      facadesByService([...bindings, bindFacade(own, { echo: () => Promise.resolve('') })]),
    ).toThrow('logs.echo is a call of two of its facades.');
  });

  test('the joined services have their own ports; another service has none', () => {
    expect(splitPortOf('logs')).toBe(8001);
    expect(splitPortOf('notify')).toBe(8002);
    expect(splitPortOf('identity')).toBe(8004);
    expect(splitPortOf('catalog')).toBe(8007);
    expect(splitPortOf('commerce')).toBeUndefined();
  });
});
