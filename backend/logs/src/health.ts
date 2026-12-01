import type { ReadinessCheck } from '@beautinique/backend-server-kit';
import { Router, type Request } from 'express';

/** How long `/ready` waits for one part before it calls it `down`. */
export const READY_CHECK_TIMEOUT_MS = 2_000;

export type PartState = 'ok' | 'down';

/** Each part of `/ready` at once, with a time limit; a part that throws or is late is `down`. */
export async function readinessOf(
  checks: readonly ReadinessCheck[],
  timeoutMs = READY_CHECK_TIMEOUT_MS,
): Promise<Record<string, PartState>> {
  const late = (): Promise<boolean> =>
    new Promise((resolve) => {
      setTimeout(resolve, timeoutMs, false).unref();
    });
  const states = await Promise.all(
    checks.map(async ({ name, check }): Promise<[string, PartState]> => {
      const up = await Promise.race([check().catch(() => false), late()]);
      return [name, up ? 'ok' : 'down'];
    }),
  );
  return Object.fromEntries(states);
}

export interface HealthRouterOptions {
  /** The parts of `/ready`: every service's database, Redis, and the dispatchers and the ticker. */
  checks: () => readonly ReadinessCheck[];
  /** Whether a request has the apps' secret header (D-479): only such a one sees `/ready`. */
  trusted: (request: Request) => boolean;
  timeoutMs?: number;
}

/**
 * `/health` and `/ready` (docs/ARCHITECTURE.md §8 rule 7, SR-007). `/health` is the process alone,
 * with no database, for Render's health check: `ok` and nothing else. `/ready` says which part is
 * `ok` or `down`, with no host and no version, to a request with the secret header; any other gets
 * a 403 with no body (SR-105).
 */
export function createHealthRouter({
  checks,
  trusted,
  timeoutMs = READY_CHECK_TIMEOUT_MS,
}: HealthRouterOptions): Router {
  const router = Router();
  router.get('/health', (_request, response) => {
    response.status(200).set('cache-control', 'no-store').type('text/plain').send('ok');
  });
  router.get('/ready', async (request, response) => {
    if (!trusted(request)) {
      response.status(403).end();
      return;
    }
    const parts = await readinessOf(checks(), timeoutMs);
    const ok = Object.values(parts).every((state) => state === 'ok');
    response
      .status(ok ? 200 : 503)
      .set('cache-control', 'no-store')
      .json({ status: ok ? 'ok' : 'down', parts });
  });
  return router;
}
