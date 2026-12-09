import {
  APP_HEADER,
  APPS,
  defineRoute,
  definePermission,
  type AnyRoute,
  type App,
  type HttpMethod,
  type Service,
} from '@beautinique/shared-contracts';
import { unknown } from 'zod';

import type { ApiGateOptions } from '../../src/gate.ts';
import type { RequestLimits } from '../../src/rate-limits.ts';

/** No rate limit: every request goes on (a test of other checks). */
export const NO_LIMITS: RequestLimits = Object.freeze({
  byNetwork: () => Promise.resolve(undefined),
  byAccount: () => Promise.resolve(undefined),
});

/** The origin of every app in these tests: the CSRF check's (SR-030). */
export const originOf = (app: App) => `https://${app}.beautinique.test`;

/** A request of the master app, past the gate's check of the app (SR-035). */
export const AS_MASTER = Object.freeze({ [APP_HEADER]: 'master' });

/** The same, for a method that changes something: from the app's own origin. */
export const AS_MASTER_WRITE = Object.freeze({ ...AS_MASTER, origin: originOf('master') });

const signedIn = definePermission({
  name: 'logs.test.read',
  scope: 'global',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: true,
});

type TestPath = `/api/v1/${Service}/${string}`;

/**
 * A route of the tests, for every app unless told: public, or one that needs a session. Its name is
 * the path's last part and the method.
 */
export function testRoute(
  method: HttpMethod,
  path: TestPath,
  { session = false, apps = APPS }: { session?: boolean; apps?: readonly [App, ...App[]] } = {},
) {
  const service = path.split('/')[3] as Service;
  const name = path.slice(path.lastIndexOf('/') + 1).replaceAll('-', '_');
  return defineRoute({
    id: `${service}.test.${name}_${method.toLowerCase()}`,
    method,
    path,
    summary: 'A route of the tests.',
    apps,
    permission: session ? signedIn : 'public',
    rateLimit: method === 'GET' ? 'read' : 'write',
    response: unknown(),
  });
}

/** The routes of these paths, for each method; public. */
export const testRoutes = (
  paths: readonly TestPath[],
  methods: readonly HttpMethod[] = ['GET', 'POST'],
): AnyRoute[] => paths.flatMap((path) => methods.map((method) => testRoute(method, path)));

/**
 * The checks of `/api` for a test of what comes before or after them: the routes given, every
 * version answered, no rate limit, and no session (identity is not asked).
 */
export function testGate(
  routes: readonly AnyRoute[],
  overrides: Partial<Omit<ApiGateOptions, 'trusted' | 'logger'>> = {},
): Omit<ApiGateOptions, 'trusted' | 'logger'> {
  return {
    routes,
    appOrigins: new Map(APPS.map((app) => [app, originOf(app)])),
    versionOk: () => true,
    authenticate: () => Promise.reject(new Error('These tests ask no session.')),
    carry: () => undefined,
    limits: NO_LIMITS,
    ...overrides,
  };
}
