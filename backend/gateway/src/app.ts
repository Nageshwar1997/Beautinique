import type { Server } from 'node:http';

import {
  createServerKit,
  type Actor,
  type DeniedCall,
  type Logger,
  type ReadinessCheck,
  type Registration,
  type ServerKit,
} from '@beautinique/backend-server-kit';
import { createHealthRouter } from '@beautinique/service-logs';
import type { Clock } from '@beautinique/shared-clock';
import type { App } from '@beautinique/shared-contracts';
import express, { type Express, type Request, type RequestHandler, type Router } from 'express';

import type { AppSecrets } from './config.ts';
import { createDeadline, REQUEST_TIMEOUT_MS } from './deadline.ts';
import { createEdgeGuard, rejectLargeBodies } from './edge.ts';
import { createApiGate, type ApiGateOptions } from './gate.ts';
import { createRequestLog, type AppendLine } from './request-log.ts';
import { createPingRouter } from './ping.ts';
import type { Traffic } from './traffic.ts';
import { createWakeRouter } from './wake.ts';

export interface GatewayAppOptions {
  /** The parts of `/ready`. */
  checks: () => readonly ReadinessCheck[];
  /** Each app's secret header values (SR-002, D-480). */
  secrets: AppSecrets;
  /** The proxies in front of the process (SR-003): Render 3 (D-518), the laptop 0. */
  proxyHops: number;
  /** The apps' exact origins, for `/wake`'s CORS (SR-089). */
  origins: readonly string[];
  /** The checks of `/api` (D-492): the routes, the apps' origins, the versions, the limits and the session. */
  gate: Omit<ApiGateOptions, 'trusted' | 'logger'>;
  /** Where each request's line goes (the logs service, ST-5); none, no lines (a test of other parts). */
  log?: AppendLine;
  /** The requests running and the bytes sent, for the ops snapshot (D-493). */
  traffic?: Traffic;
  /**
   * The gateway's own routes (D-508: the ops page), on its own kit, which reads the actor that the
   * checks of `/api` found. They come before the services' routers and the forwarder.
   */
  own?: (kit: ServerKit) => readonly Registration[];
  /** The own kit's hook of a denied call: audit's `recordDenied` (D-486 rule 5). */
  onDenied?: (call: DeniedCall) => Promise<void>;
  /** The services' routers (bundle mode). */
  routers?: readonly Router[];
  /** The way to the services' own processes (split mode). */
  forward?: RequestHandler;
  /** When a request with no answer gets a 503 (SR-007); tests give a shorter one. */
  timeoutMs?: number;
  clock: Clock;
  logger: Logger;
}

/**
 * The gateway's Express app (D-479, D-480): each request's line for the logs first (written when it
 * is answered, ST-5), then the edge guard (request id, client IP, the secret
 * header; without it only the open routes), then the deadline and the body limit, `/wake`, `/ping`,
 * `/health` and `/ready`, the checks of `/api` (manifest, app, CSRF, version and session, D-492),
 * then the gateway's own routes (the ops page, D-508), the services' routers (bundle) or the
 * forwarder (split), and a 404 in
 * the one error shape for anything else. Express never says its name (SR-007).
 */
export function createGatewayApp({
  checks,
  secrets,
  proxyHops,
  origins,
  gate,
  log,
  traffic,
  own,
  onDenied,
  routers = [],
  forward,
  timeoutMs = REQUEST_TIMEOUT_MS,
  clock,
  logger,
}: GatewayAppOptions): Express {
  const trusted = new WeakMap<Request, App>();
  // The account of each request with a session, for its line.
  const accounts = new WeakMap<Request, string>();
  // Its actor, for the gateway's own routes: on the request object, so nothing from outside sets it.
  const actors = new WeakMap<Request, Actor>();
  const app = express();
  app.disable('x-powered-by');
  if (log !== undefined) {
    app.use(
      createRequestLog({
        routes: gate.routes,
        trusted,
        accounts,
        append: log,
        clock,
        logger,
        ...(traffic === undefined ? {} : { traffic }),
      }),
    );
  }
  app.use(createEdgeGuard({ secrets, proxyHops, trusted }));
  app.use(createDeadline(timeoutMs));
  app.use(rejectLargeBodies());
  app.use(createWakeRouter({ origins, clock }));
  app.use(createPingRouter({ clock }));
  app.use(createHealthRouter({ checks, trusted: (request) => trusted.has(request) }));
  app.use(
    createApiGate({
      ...gate,
      carry: (request, actor) => {
        accounts.set(request, actor.accountId);
        actors.set(request, actor);
        gate.carry(request, actor);
      },
      trusted,
      logger,
    }),
  );
  const kit = createServerKit({
    clock,
    logger,
    actorOf: (request) => actors.get(request),
    ...(onDenied === undefined ? {} : { onDenied }),
  });
  if (own !== undefined) app.use(kit.router('gateway', own(kit)));
  for (const router of routers) app.use(router);
  if (forward !== undefined) app.use(forward);
  app.use((request, response) => {
    kit.notFound(request, response);
  });
  return app;
}

/**
 * How long an idle connection stays open: longer than a proxy in front usually keeps its own, so that
 * the proxy is the one that closes it. After Node's 5 s a request could come on a connection that was
 * just closing: a 502 that the app never sees. A stop does not wait for it (`closeServer`).
 */
export const KEEP_ALIVE_MS = 120_000;

/** The app on a port; resolves when it listens. */
export function listen(app: Express, port: number, host?: string): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, host ?? '0.0.0.0', (error?: Error) => {
      if (error === undefined) resolve(server);
      else reject(error);
    });
    server.requestTimeout = REQUEST_TIMEOUT_MS;
    server.keepAliveTimeout = KEEP_ALIVE_MS;
  });
}
