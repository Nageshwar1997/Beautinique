import { CLIENT_IP_HEADER, networkOf } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { Router } from 'express';

/** How many wake pings a network may send in a minute (SR-089). */
export const WAKE_LIMIT_PER_MINUTE = 30;
/** The networks counted in a minute; past it, every new one shares one count, so memory stays small. */
export const WAKE_NETWORKS_MAX = 10_000;
/** The count that the networks past `WAKE_NETWORKS_MAX` share. */
export const MANY_NETWORKS = 'many';

const MINUTE_MS = 60_000;

/**
 * A count per network for the current minute, in the process and without Redis (SR-089). A new
 * minute starts every count again, so the map never holds more than one minute.
 */
export function createWakeLimiter({
  limit = WAKE_LIMIT_PER_MINUTE,
  networksMax = WAKE_NETWORKS_MAX,
}: { limit?: number; networksMax?: number } = {}) {
  let minute = Number.NaN;
  const counts = new Map<string, number>();
  return {
    /** Counts one ping; gives the seconds to wait when the network is past its limit. */
    take(network: string, nowMs: number): number | undefined {
      const current = Math.floor(nowMs / MINUTE_MS);
      if (current !== minute) {
        minute = current;
        counts.clear();
      }
      const key = counts.has(network) || counts.size < networksMax ? network : MANY_NETWORKS;
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      if (count <= limit) return undefined;
      return Math.ceil(((current + 1) * MINUTE_MS - nowMs) / 1_000);
    },
    /** How many counts are held now. */
    get size(): number {
      return counts.size;
    },
  };
}

export interface WakeRouterOptions {
  /** The apps' exact origins: only these get the CORS header (SR-089). */
  origins: readonly string[];
  clock: Clock;
  limit?: number;
  networksMax?: number;
}

/**
 * `GET /wake` (SR-089, D-028, D-349): wakes the sleeping server and does nothing else. 204 with no
 * body, never cached, no cookie, no version, no redirect, and no call to a database, Redis or a
 * service. CORS only for the apps' exact origins and never with credentials; `Vary: Origin` so a
 * cache never mixes them. Past the limit of its network: 429 with `Retry-After`, no body.
 */
export function createWakeRouter({ origins, clock, ...limits }: WakeRouterOptions): Router {
  const allowed: ReadonlySet<string> = new Set(origins);
  const limiter = createWakeLimiter(limits);
  const router = Router();
  router.get('/wake', (request, response) => {
    const origin = request.get('origin');
    response.set({ 'cache-control': 'no-store', vary: 'Origin' });
    if (origin !== undefined && allowed.has(origin)) {
      response.set('access-control-allow-origin', origin);
    }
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
