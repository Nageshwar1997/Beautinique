import {
  appVersionTooOld,
  CLIENT_IP_HEADER,
  errorBody,
  forbidden,
  internalError,
  notFound,
  parseCookies,
  requestIdOf,
  serviceUnavailable,
  unauthenticated,
  type Actor,
  type AppError,
  type Logger,
} from '@beautinique/backend-server-kit';
import { ACCESS_TOKEN_MAX } from '@beautinique/service-identity/facade';
import {
  ACTIVITY_HEADER,
  APP_HEADER,
  APP_VERSION_HEADER,
  BACKGROUND_ACTIVITY,
  buildRouteManifest,
  createRouteMatcher,
  SESSION_COOKIES,
  type AnyRoute,
  type App,
} from '@beautinique/shared-contracts';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

import type { CarryActor } from './actor.ts';
import type { VersionCheck } from './app-version.ts';
import { REQUEST_ID_HEADER } from './edge.ts';
import type { RequestLimits } from './rate-limits.ts';

/** What identity's `authenticate` gives (D-489): the actor, or why there is none. */
export type Authentication = { actor: Actor } | { problem: 'invalid' | 'ended' };

/** The gateway's check of a session: identity's facade (D-489, D-492). It throws when identity cannot be reached. */
export type Authenticate = (
  input: { token: string; app: App; background: boolean },
  requestId: string,
) => Promise<Authentication>;

/** When identity cannot be reached, the app tries again after this long. */
export const SESSION_RETRY_AFTER_SECONDS = 5;

// A GET changes nothing (SR-030): every other method needs the app's own origin. No route is a
// HEAD, so the manifest has already answered one with its 404.
const SAFE_METHOD = 'GET';

export interface ApiGateOptions {
  /** Every route of the contracts: what is not one of them cannot be reached (SR-032). */
  routes: readonly AnyRoute[];
  /** The app whose secret header each request came with (the edge guard's, D-480). */
  trusted: WeakMap<Request, App>;
  /** Each app's exact origin (`GATEWAY_APP_ORIGINS`), for the CSRF check (SR-030). */
  appOrigins: ReadonlyMap<App, string>;
  /** Whether an app's `X-App-Version` is still answered (426). */
  versionOk: VersionCheck;
  authenticate: Authenticate;
  /** Where the actor goes for the services (bundle: the request; split: a signed header). */
  carry: CarryActor;
  /** The rate limits (SR-008, ST-4): by the network before the session, by the account after it. */
  limits: RequestLimits;
  logger: Logger;
}

function refuse(response: Response, error: AppError, requestId: string): void {
  if (response.headersSent) return;
  response
    .status(error.status)
    .set({
      [REQUEST_ID_HEADER]: requestId,
      'cache-control': 'private, no-store',
      ...(error.retryAfterSeconds === undefined
        ? {}
        : { 'retry-after': String(error.retryAfterSeconds) }),
    })
    .json(errorBody(error, requestId));
}

/**
 * The checks of every `/api` request, after the edge guard and before the services (D-492, SR-029
 * to SR-035, SR-008). In this order, and the first that says no answers, in the one error shape:
 *
 * 0. the network's counts: all of its /api, and a route with no session by the network: else 429,
 *    or 503 for a class that stops while Valkey is out of reach (SR-008);
 * 1. the route is in the contracts' manifest: else 404, a wrong method too (SR-032);
 * 2. the app of the secret header sends `X-Beautinique-App` as itself, and the route is one of its
 *    apps': else 403 (SR-035);
 * 3. a method that changes something comes from that app's exact origin: else 403 (SR-030);
 * 4. its `X-App-Version` is still answered: else 426;
 * 5. a route that is not public has a session: the access cookie's token, checked by identity for
 *    this app (`aud`); none, or one that is wrong or has ended, is 401, and identity out of reach
 *    is 503 (D-489);
 * 6. a signed-in route's count by the account: else 429 or 503 (SR-008). The actor goes on to the
 *    services.
 */
export function createApiGate(options: ApiGateOptions): RequestHandler {
  const match = createRouteMatcher(buildRouteManifest(options.routes));

  async function check(request: Request, response: Response, next: NextFunction): Promise<void> {
    const requestId = requestIdOf(request.get(REQUEST_ID_HEADER));
    const entry = match(request.method, request.path);
    const byNetwork = await options.limits.byNetwork(entry, String(request.get(CLIENT_IP_HEADER)));
    if (byNetwork !== undefined) {
      refuse(response, byNetwork, requestId);
      return;
    }
    if (entry === undefined) {
      refuse(response, notFound(), requestId);
      return;
    }
    // The app the request names, when it is one of the route's apps (at most the 11 apps).
    const claimed = request.get(APP_HEADER);
    const app = entry.apps.find((one) => one === claimed);
    if (app === undefined || options.trusted.get(request) !== app) {
      refuse(response, forbidden(), requestId);
      return;
    }
    const origin = options.appOrigins.get(app);
    if (
      request.method !== SAFE_METHOD &&
      (origin === undefined || request.get('origin') !== origin)
    ) {
      refuse(response, forbidden(), requestId);
      return;
    }
    if (!options.versionOk(app, request.get(APP_VERSION_HEADER))) {
      refuse(response, appVersionTooOld(), requestId);
      return;
    }
    if (entry.permission === null) {
      next();
      return;
    }
    const token = parseCookies(request.get('cookie'))[SESSION_COOKIES.access];
    if (token === undefined || token === '' || token.length > ACCESS_TOKEN_MAX) {
      refuse(response, unauthenticated(), requestId);
      return;
    }
    let found: Authentication;
    try {
      found = await options.authenticate(
        { token, app, background: request.get(ACTIVITY_HEADER) === BACKGROUND_ACTIVITY },
        requestId,
      );
    } catch (thrown) {
      options.logger.error({ err: thrown, requestId }, 'The session could not be checked.');
      refuse(response, serviceUnavailable(SESSION_RETRY_AFTER_SECONDS), requestId);
      return;
    }
    // The deadline has answered while identity was asked (D-480): nothing more goes on.
    if (response.headersSent) return;
    if ('problem' in found) {
      refuse(response, unauthenticated(), requestId);
      return;
    }
    const byAccount = await options.limits.byAccount(entry, found.actor.accountId);
    if (byAccount !== undefined) {
      refuse(response, byAccount, requestId);
      return;
    }
    options.carry(request, found.actor);
    next();
  }

  return (request, response, next) => {
    if (!request.path.startsWith('/api/')) {
      next();
      return;
    }
    check(request, response, next).catch((thrown: unknown) => {
      const requestId = requestIdOf(request.get(REQUEST_ID_HEADER));
      options.logger.error({ err: thrown, requestId }, 'The checks of a request failed.');
      refuse(response, internalError(), requestId);
    });
  };
}
