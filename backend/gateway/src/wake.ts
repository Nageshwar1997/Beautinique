import { CLIENT_IP_HEADER, networkOf } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { defineSetting, WAKE_PING_HEADER } from '@beautinique/shared-contracts';
import { Router } from 'express';
import { number } from 'zod';

/** Render's free service sleeps after 15 idle minutes (docs/OPERATIONS.md §5 rule 1): a ping comes sooner. */
export const WAKE_PING_MINUTES_MAX = 14;

/**
 * How often an open app pings `/wake` while it is used (D-349 rule 6, D-523): a setting that changes
 * only with a release, like the rate limits (D-522 rule 2). `/wake` gives it to the app in
 * `WAKE_PING_HEADER`, so turning it off needs no new build of an app.
 */
export const wakeSettings = Object.freeze({
  pingMinutes: defineSetting({
    key: 'gateway.wake.pingMinutes',
    title: 'Background ping of an open app',
    group: 'Wake',
    unit: 'minutes',
    schema: number('The ping interval is a number of minutes.')
      .int('The ping interval is whole minutes.')
      .min(0, 'The ping interval is 0 (off) or more.')
      .max(WAKE_PING_MINUTES_MAX, 'The ping interval is at most 14 minutes.'),
    defaultValue: 10,
    description:
      'How often an app that is open and in use pings /wake, so the free server does not sleep under it; 0 stops the ping.',
  }),
});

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
  /** The background ping's interval. @default wakeSettings.pingMinutes.defaultValue */
  pingMinutes?: number;
}

/**
 * `GET /wake` (SR-089, D-028, D-349): wakes the sleeping server and does nothing else. 204 with no
 * body, never cached, no cookie, no version, no redirect, and no call to a database, Redis or a
 * service. CORS only for the apps' exact origins and never with credentials; `Vary: Origin` so a
 * cache never mixes them. Past the limit of its network: 429 with `Retry-After`, no body. Every
 * answer says the background ping's interval in `WAKE_PING_HEADER` (D-523), which an app's origin
 * may read.
 */
export function createWakeRouter({
  origins,
  clock,
  pingMinutes = wakeSettings.pingMinutes.defaultValue,
  ...limits
}: WakeRouterOptions): Router {
  const ping = String(wakeSettings.pingMinutes.schema.parse(pingMinutes));
  const allowed: ReadonlySet<string> = new Set(origins);
  const limiter = createWakeLimiter(limits);
  const router = Router();
  router.get('/wake', (request, response) => {
    const origin = request.get('origin');
    response.set({ 'cache-control': 'no-store', vary: 'Origin', [WAKE_PING_HEADER]: ping });
    if (origin !== undefined && allowed.has(origin)) {
      response.set({
        'access-control-allow-origin': origin,
        'access-control-expose-headers': WAKE_PING_HEADER,
      });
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
