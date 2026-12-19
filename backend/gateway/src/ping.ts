import { CLIENT_IP_HEADER, networkOf } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { Router } from 'express';

import { createWakeLimiter } from './wake.ts';

/** The path of the outside pingers (docs/OPERATIONS.md §5 rules 2 and 3, D-523 rule 5). */
export const PING_PATH = '/ping';

export interface PingRouterOptions {
  clock: Clock;
  limit?: number;
  networksMax?: number;
}

/**
 * `GET /ping` and `HEAD /ping` (D-523 rule 5): the outside pingers' own path, so `/wake` stays the
 * apps' and taking the pingers away is this route and their settings only (§5 rule 11). 204 with no
 * body, never cached, no cookie, no CORS, no version, no redirect, and no call to a database, Redis
 * or a service. Express answers `HEAD` with this `GET`, as free uptime monitors send `HEAD`. A count
 * of its own per network, as for `/wake` (SR-089): past it, 429 with `Retry-After` and no body, so
 * no one keeps the free server awake and spends its hours.
 */
export function createPingRouter({ clock, ...limits }: PingRouterOptions): Router {
  const limiter = createWakeLimiter(limits);
  const router = Router();
  router.get(PING_PATH, (request, response) => {
    response.set('cache-control', 'no-store');
    const ip = request.get(CLIENT_IP_HEADER) ?? request.socket.remoteAddress ?? 'unknown';
    const wait = limiter.take(networkOf(ip), clock.now().getTime());
    if (wait === undefined) {
      response.status(204).end();
      return;
    }
    response.status(429).set('retry-after', String(wait)).end();
  });
  return router;
}
