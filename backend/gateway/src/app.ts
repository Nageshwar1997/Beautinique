import type { Server } from 'node:http';

import { createServerKit, type Logger, type ReadinessCheck } from '@beautinique/backend-server-kit';
import { createHealthRouter } from '@beautinique/service-logs';
import type { Clock } from '@beautinique/shared-clock';
import express, { type Express, type RequestHandler, type Router } from 'express';

import { EDGE_SECRET_HEADER, edgeSecretMatches } from './edge.ts';

/** A request ends after this long (SR-007). */
export const REQUEST_TIMEOUT_MS = 30_000;

export interface GatewayAppOptions {
  /** The parts of `/ready`. */
  checks: () => readonly ReadinessCheck[];
  /** The apps' secret header values (SR-002). */
  secrets: readonly string[];
  /** The services' routers (bundle mode). */
  routers?: readonly Router[];
  /** The way to the services' own processes (split mode). */
  forward?: RequestHandler;
  clock: Clock;
  logger: Logger;
}

/**
 * The gateway's Express app: `/health` and `/ready` first, then the services' routers (bundle) or
 * the forwarder (split), and a 404 in the one error shape for anything else. Express never says
 * its name (SR-007).
 */
export function createGatewayApp({
  checks,
  secrets,
  routers = [],
  forward,
  clock,
  logger,
}: GatewayAppOptions): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    createHealthRouter({
      checks,
      trusted: (request) => edgeSecretMatches(request.get(EDGE_SECRET_HEADER), secrets),
    }),
  );
  for (const router of routers) app.use(router);
  if (forward !== undefined) app.use(forward);
  const kit = createServerKit({ clock, logger, actorOf: () => undefined });
  app.use((request, response) => {
    kit.notFound(request, response);
  });
  return app;
}

/** The app on a port; resolves when it listens. */
export function listen(app: Express, port: number, host?: string): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, host ?? '0.0.0.0', (error?: Error) => {
      if (error === undefined) resolve(server);
      else reject(error);
    });
    server.requestTimeout = REQUEST_TIMEOUT_MS;
  });
}
