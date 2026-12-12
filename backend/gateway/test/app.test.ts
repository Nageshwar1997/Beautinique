import type { Server } from 'node:http';

import type { createFacadeClient } from '@beautinique/backend-server-kit';
import { bindFacade, defineFacade, type ServiceModule } from '@beautinique/backend-server-kit';
import type { PartsProbe } from '@beautinique/service-logs';
import { createFakeClock } from '@beautinique/shared-clock';
import express from 'express';
import { null as nullOf, strictObject, string } from 'zod';
import { afterEach, describe, expect, test } from 'vitest';

import { createGatewayApp } from '../src/app.ts';
import { startBundle } from '../src/bundle.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { queueParts } from '../src/parts.ts';
import type { ServiceEntry } from '../src/registry.ts';
import { AS_MASTER, testGate, testRoutes } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';
import { fakeJobs } from './utils/jobs.ts';

const SECRET = 's'.repeat(40);
const clock = createFakeClock(new Date('2026-12-01T10:00:00.000Z'));
const up = { name: 'redis', check: () => Promise.resolve(true) };
const withSecret = { [EDGE_SECRET_HEADER]: SECRET, ...AS_MASTER };
const edge = {
  secrets: [['master', SECRET]] as const,
  proxyHops: 0,
  origins: [],
  gate: testGate(testRoutes(['/api/v1/logs/ping', '/api/v1/identity/echo'], ['GET'])),
};

describe("the gateway's app (D-479, SR-007)", () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  test('health first, then the routers; anything else is a 404 in the one shape; Express never says its name', async () => {
    const router = express.Router();
    router.get('/api/v1/logs/ping', (_request, response) => {
      response.json({ pong: true });
    });
    const served = await serve(
      createGatewayApp({
        checks: () => [up],
        ...edge,
        routers: [router],
        clock,
        logger: memoryLogger(),
      }),
    );
    server = served.server;

    const health = await fetch(`${served.base}/health`);
    expect(await health.text()).toBe('ok');
    expect(health.headers.get('x-powered-by')).toBeNull();

    expect(
      await (await fetch(`${served.base}/api/v1/logs/ping`, { headers: withSecret })).json(),
    ).toEqual({ pong: true });

    const missing = await fetch(`${served.base}/api/v1/nothing/here`, { headers: withSecret });
    expect(missing.status).toBe(404);
    expect(missing.headers.get('x-powered-by')).toBeNull();
    expect(await missing.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });

  test('/ready answers only the secret header of the apps', async () => {
    const served = await serve(
      createGatewayApp({ checks: () => [up], ...edge, clock, logger: memoryLogger() }),
    );
    server = served.server;

    expect((await fetch(`${served.base}/ready`)).status).toBe(403);
    const ready = await fetch(`${served.base}/ready`, {
      headers: { [EDGE_SECRET_HEADER]: SECRET },
    });
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({ status: 'ok', parts: { redis: 'ok' } });
  });
});

describe('bundle mode (D-049, docs/ARCHITECTURE.md §2.4 rule 10)', () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  const echoFacade = defineFacade('notify', {
    echo: { input: strictObject({ text: string('text is required.') }), output: string('') },
  });
  const pingFacade = defineFacade('logs', {
    ping: { input: strictObject({}), output: nullOf() },
  });

  function moduleOf(
    service: 'logs' | 'notify' | 'identity',
    parts: Partial<ServiceModule> & { events: string[] },
  ): ServiceModule {
    return {
      service,
      facades: [],
      calls: [],
      readiness: [],
      fakes: [],
      start: () => Promise.resolve(void parts.events.push(`${service} started`)),
      stop: () => Promise.resolve(void parts.events.push(`${service} stopped`)),
      ...parts,
    };
  }

  test('every service in one process: modules start in order, then the job workers; their routers and readiness join, a facade call is in the process', async () => {
    const events: string[] = [];
    let notifyClient: ReturnType<typeof createFacadeClient<typeof echoFacade.methods>> | undefined;
    const router = express.Router();
    router.get('/api/v1/identity/echo', async (_request, response) => {
      response.json({
        said: await notifyClient?.echo({ text: 'hi' }, { actor: undefined, requestId: 'r1' }),
      });
    });
    const entries: ServiceEntry[] = [
      {
        service: 'logs',
        splitPort: 1,
        open: () =>
          moduleOf('logs', {
            events,
            facades: [bindFacade(pingFacade, { ping: () => Promise.resolve(null) })],
            readiness: [{ name: 'mongo:logs', check: () => Promise.resolve(true) }],
          }),
      },
      {
        service: 'identity',
        splitPort: 2,
        open: ({ facades }) => {
          notifyClient = facades(echoFacade);
          return moduleOf('identity', { events, calls: ['notify'], router });
        },
      },
      {
        service: 'notify',
        splitPort: 3,
        open: () =>
          moduleOf('notify', {
            events,
            facades: [
              bindFacade(echoFacade, { echo: ({ text }) => Promise.resolve(`echo ${text}`) }),
            ],
          }),
      },
    ];

    const bundle = await startBundle({
      entries,
      deps: { env: {}, logger: () => memoryLogger() as never, clock, ...fakeJobs(events) },
      port: 0,
      host: '127.0.0.1',
      ...edge,
      production: false,
      checks: [up],
      clock,
      logger: memoryLogger(),
    });
    server = bundle.server;
    const address = server.address() as { port: number };
    const base = `http://127.0.0.1:${String(address.port)}`;

    expect(events).toEqual([
      'logs started',
      'identity started',
      'notify started',
      'workers started',
    ]);
    expect(bundle.modules.map((module) => module.service)).toEqual(['logs', 'identity', 'notify']);
    expect(
      await (await fetch(`${base}/api/v1/identity/echo`, { headers: withSecret })).json(),
    ).toEqual({ said: 'echo hi' });
    const ready = await fetch(`${base}/ready`, { headers: { [EDGE_SECRET_HEADER]: SECRET } });
    expect(await ready.json()).toEqual({
      status: 'ok',
      parts: { redis: 'ok', 'mongo:logs': 'ok' },
    });
  });

  test('a cycle stops the boot before any module starts, and the opened ones stop again after the job workers', async () => {
    const events: string[] = [];
    const entries: ServiceEntry[] = [
      {
        service: 'identity',
        splitPort: 1,
        open: () => moduleOf('identity', { events, calls: ['notify'] }),
      },
      {
        service: 'notify',
        splitPort: 2,
        open: () => moduleOf('notify', { events, calls: ['identity'] }),
      },
    ];
    await expect(
      startBundle({
        entries,
        deps: { env: {}, logger: () => memoryLogger() as never, clock, ...fakeJobs(events) },
        port: 0,
        host: '127.0.0.1',
        ...edge,
        production: false,
        checks: [],
        clock,
        logger: memoryLogger(),
      }),
    ).rejects.toThrow('identity -> notify -> identity');
    expect(events).toEqual(['workers stopped', 'notify stopped', 'identity stopped']);
  });

  test('SR-102: live, a module that runs a fake stops the boot before any module starts; on the laptop it starts', async () => {
    const events: string[] = [];
    const entries: ServiceEntry[] = [
      { service: 'logs', splitPort: 1, open: () => moduleOf('logs', { events }) },
      {
        service: 'notify',
        splitPort: 2,
        open: () => moduleOf('notify', { events, fakes: ['email inbox', 'push'] }),
      },
    ];
    const options = {
      entries,
      deps: { env: {}, logger: () => memoryLogger() as never, clock, ...fakeJobs() },
      port: 0,
      host: '127.0.0.1',
      ...edge,
      checks: [],
      clock,
      logger: memoryLogger(),
    };
    await expect(startBundle({ ...options, production: true })).rejects.toThrow(
      'Production runs no fake or test hook (SR-102); found notify: email inbox, notify: push.',
    );
    expect(events).toEqual(['notify stopped', 'logs stopped']);

    const bundle = await startBundle({ ...options, production: false });
    server = bundle.server;
    expect(events.slice(2)).toEqual(['logs started', 'notify started']);
  });

  test("AC-LOGS-4, D-494: each module is given the process's parts: the root's own, and each module that measures itself, read at each snapshot", async () => {
    const events: string[] = [];
    let parts: (() => readonly PartsProbe[]) | undefined;
    let identityWait = 7;
    const bundle = await startBundle({
      entries: [
        {
          service: 'logs',
          splitPort: 1,
          open: (deps) => {
            ({ parts } = deps);
            return moduleOf('logs', { events });
          },
        },
        {
          service: 'identity',
          splitPort: 2,
          open: () =>
            moduleOf('identity', {
              events,
              probe: () => Promise.resolve({ outboxAgeSeconds: 0, dbPoolWaitMs: identityWait }),
            }),
        },
      ],
      deps: {
        env: {},
        logger: () => memoryLogger() as never,
        clock,
        ...fakeJobs(events),
        parts: () => [queueParts({ depths: () => Promise.resolve({ heavy: 2 }) })],
      },
      port: 0,
      host: '127.0.0.1',
      ...edge,
      production: false,
      checks: [],
      clock,
      logger: memoryLogger(),
    });
    server = bundle.server;
    const read = async () => (await Promise.all((parts?.() ?? []).map((probe) => probe()))).flat();

    expect(await read()).toEqual([
      { name: 'heavy', measures: { queueDepth: 2 } },
      { name: 'identity', measures: { outboxAgeSeconds: 0, dbPoolWaitMs: 7 } },
    ]);
    identityWait = 12;
    expect((await read())[1]).toEqual({
      name: 'identity',
      measures: { outboxAgeSeconds: 0, dbPoolWaitMs: 12 },
    });
  });

  test('SR-102: live, modules with no fake start', async () => {
    const events: string[] = [];
    const bundle = await startBundle({
      entries: [{ service: 'logs', splitPort: 1, open: () => moduleOf('logs', { events }) }],
      deps: { env: {}, logger: () => memoryLogger() as never, clock, ...fakeJobs() },
      port: 0,
      host: '127.0.0.1',
      ...edge,
      production: true,
      checks: [],
      clock,
      logger: memoryLogger(),
    });
    server = bundle.server;
    expect(events).toEqual(['logs started']);
  });

  test('a call to a facade no joined service answers is an error', async () => {
    let client: ReturnType<typeof createFacadeClient<typeof echoFacade.methods>> | undefined;
    const bundle = await startBundle({
      entries: [
        {
          service: 'identity',
          splitPort: 1,
          open: ({ facades }) => {
            client = facades(echoFacade);
            return moduleOf('identity', { events: [] });
          },
        },
      ],
      deps: { env: {}, logger: () => memoryLogger() as never, clock, ...fakeJobs() },
      port: 0,
      host: '127.0.0.1',
      ...edge,
      production: false,
      checks: [],
      clock,
      logger: memoryLogger(),
    });
    server = bundle.server;
    await expect(client?.echo({ text: 'x' }, { actor: undefined, requestId: 'r' })).rejects.toThrow(
      'No joined service answers notify.echo.',
    );
  });
});
