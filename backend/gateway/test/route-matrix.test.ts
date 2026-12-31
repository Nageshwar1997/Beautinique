import type { Server } from 'node:http';

import type { Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  APP_HEADER,
  APP_VERSION_HEADER,
  APPS,
  SESSION_COOKIES,
  type AnyRoute,
  type App,
} from '@beautinique/shared-contracts';
import express from 'express';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { bundleActors } from '../src/actor.ts';
import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { CONTRACT_ROUTES } from '../src/routes.ts';
import { NO_LIMITS, originOf, testGate } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

// The gateway's side of the matrix of every route (RT-35, SR-032, SR-035): each one, asked by each
// app, with a session and with none. ./gate.test.ts has each check of the gate on a route of its
// own; this has every route of the contracts behind them, so none is left out of the manifest, or
// answered as another whose path it looks like. What a role may call is identity's matrix.

const clock = createFakeClock(new Date('2026-12-30T10:00:00.000Z'));
const secretOf = (app: App) => app.padEnd(40, 'x');
const TOKEN = 'a-session';

const actorIn = (app: App): Actor => ({
  accountId: '64b000000000000000000001',
  personId: 'per-1',
  app,
  sessionId: '64b000000000000000000002',
  deviceId: 'dev-1',
  authenticator: true,
  grants: [],
});

/** A path of the route: each `:name` as an id, so it is like no word of another route's path. */
const pathOf = (route: AnyRoute) => route.path.replaceAll(/:[A-Za-z]+/g, '0123456789ab');

describe('RT-35, SR-032: every route at the gateway', () => {
  let server: Server | undefined;
  let base = '';
  /** What got past the gate: the route it was counted as, and who asks. */
  let counted: (string | undefined)[] = [];
  let reached: { call: string; app: App | undefined }[] = [];

  beforeAll(async () => {
    const actors = bundleActors();
    const router = express.Router();
    router.use('/api', (request, response) => {
      reached.push({
        call: `${request.method} ${request.originalUrl}`,
        app: actors.actorOf(request)?.app,
      });
      response.json({ ok: true });
    });
    const served = await serve(
      createGatewayApp({
        checks: () => [],
        secrets: APPS.map((app) => [app, secretOf(app)] as const),
        proxyHops: 0,
        origins: [],
        gate: testGate(CONTRACT_ROUTES, {
          authenticate: ({ token, app }) =>
            Promise.resolve(token === TOKEN ? { actor: actorIn(app) } : { problem: 'invalid' }),
          carry: actors.carry,
          limits: {
            byNetwork: (entry) => {
              counted.push(entry?.id);
              return NO_LIMITS.byNetwork(entry, '');
            },
            byAccount: (...of) => NO_LIMITS.byAccount(...of),
          },
        }),
        routers: [router],
        clock,
        logger: memoryLogger(),
      }),
    );
    server = served.server;
    base = served.base;
  });

  afterAll(async () => {
    await close(server);
  });

  async function ask(route: AnyRoute, app: App, token?: string) {
    counted = [];
    reached = [];
    const answer = await fetch(`${base}${pathOf(route)}`, {
      method: route.method,
      headers: {
        [EDGE_SECRET_HEADER]: secretOf(app),
        [APP_HEADER]: app,
        [APP_VERSION_HEADER]: '1.0.0',
        origin: originOf(app),
        ...(token === undefined ? {} : { cookie: `${SESSION_COOKIES.access}=${token}` }),
      },
    });
    const { error } = (await answer.json()) as { error?: { code: string } };
    return { status: answer.status, code: error?.code, counted, reached };
  }

  test.each(CONTRACT_ROUTES.map((route): [string, AnyRoute] => [route.id, route]))(
    '%s: its own apps, with a session unless it is public',
    async (id, route) => {
      const call = `${route.method} ${pathOf(route)}`;
      const passes = (app: App | undefined) => ({
        status: 200,
        code: undefined,
        counted: [id],
        reached: [{ call, app }],
      });
      const refused = (status: number, code: string) => ({
        status,
        code,
        counted: [id],
        reached: [],
      });

      for (const app of APPS) {
        if (!route.apps.includes(app)) {
          expect(await ask(route, app, TOKEN), app).toEqual(refused(403, 'FORBIDDEN'));
        } else if (route.permission === 'public') {
          expect(await ask(route, app), app).toEqual(passes(undefined));
        } else {
          expect(await ask(route, app), app).toEqual(refused(401, 'UNAUTHENTICATED'));
          expect(await ask(route, app, 'another'), app).toEqual(refused(401, 'UNAUTHENTICATED'));
          expect(await ask(route, app, TOKEN), app).toEqual(passes(app));
        }
      }
    },
  );
});
