import { createHash, timingSafeEqual } from 'node:crypto';

import {
  CLIENT_IP_HEADER,
  clientIpOf,
  errorBody,
  JSON_BODY_LIMIT_BYTES,
  payloadTooLarge,
  requestIdOf,
} from '@beautinique/backend-server-kit';
import type { App } from '@beautinique/shared-contracts';
import type { Request, RequestHandler } from 'express';

import { ACTOR_HEADER, SIGNED_CALL_HEADERS } from './actor.ts';
import type { AppSecrets } from './config.ts';

/** The header the apps' Vercel rewrite adds to every call (SR-002); a browser never sees it. */
export const EDGE_SECRET_HEADER = 'x-beautinique-edge';

/** The request id that every part of one request shares (docs/ARCHITECTURE.md §8 rule 1). */
export const REQUEST_ID_HEADER = 'x-request-id';

/**
 * What answers without the secret header (SR-002, D-480): the health check, the apps' wake ping and
 * the outside pingers' `/ping` (D-523 rule 5). The health check and `/ping` take `HEAD` too, as
 * uptime monitors often send it (QA-Q-12, D-485). The payment webhook joins this list with its own
 * check (12-payments). Exact method and path.
 */
export const OPEN_ROUTES: readonly { readonly method: string; readonly path: string }[] =
  Object.freeze([
    { method: 'GET', path: '/health' },
    { method: 'HEAD', path: '/health' },
    { method: 'GET', path: '/wake' },
    { method: 'GET', path: '/ping' },
    { method: 'HEAD', path: '/ping' },
  ]);

const OPEN: ReadonlySet<string> = new Set(
  OPEN_ROUTES.map(({ method, path }) => `${method} ${path}`),
);

// Hashed first, so both sides are as long and the compare takes the same time whatever was sent.
const digestOf = (value: string): Buffer => createHash('sha256').update(value).digest();

/**
 * The app whose secret a request's header holds, or `undefined` (SR-002, D-480). Each app has its
 * own value, and while one changes both its new and its old one count. A constant-time compare
 * against every value, so the time says nothing of a near miss or of which app it was.
 */
export function edgeAppOf(header: string | undefined, secrets: AppSecrets): App | undefined {
  if (header === undefined || header === '') return undefined;
  const given = digestOf(header);
  let found: App | undefined;
  for (const [app, secret] of secrets) {
    if (timingSafeEqual(given, digestOf(secret))) found = app;
  }
  return found;
}

export interface EdgeGuardOptions {
  /** Each app's secret header values (SR-002, D-480). */
  secrets: AppSecrets;
  /** The proxies in front of the process (SR-003): Render 3 (D-518), the laptop 0. */
  proxyHops: number;
  /**
   * Where the guard leaves each request that came with an app's secret, with that app: `/ready`
   * asks whether it is there, and the CSRF check (ST-3) whether its `X-Beautinique-App` is that app.
   */
  trusted: WeakMap<Request, App>;
}

/**
 * The gateway's first middleware (SR-002, SR-003, SR-105, D-480). Every request gets one request id
 * and its client's IP in a header of the gateway's own (one sent from outside is replaced); the
 * secret header is checked and taken off, so no service sees or logs it, and so are the headers
 * that carry an actor in split mode (D-492). Without the secret only
 * the open routes answer; anything else is a 403 with no body, so the public host says nothing.
 */
export function createEdgeGuard({ secrets, proxyHops, trusted }: EdgeGuardOptions): RequestHandler {
  return (request, response, next) => {
    const app = edgeAppOf(request.get(EDGE_SECRET_HEADER), secrets);
    const viaApp = app !== undefined;
    const headers = request.headers;
    headers[EDGE_SECRET_HEADER] = undefined;
    // Only the gateway carries an actor to a service, signed (split mode, D-492).
    headers[ACTOR_HEADER] = undefined;
    for (const name of SIGNED_CALL_HEADERS) headers[name] = undefined;
    headers[REQUEST_ID_HEADER] = requestIdOf(request.get(REQUEST_ID_HEADER));
    headers[CLIENT_IP_HEADER] = clientIpOf({
      socketIp: request.socket.remoteAddress,
      forwardedFor: request.get('x-forwarded-for'),
      proxyHops,
      viaApp,
    });
    if (viaApp) {
      trusted.set(request, app);
      next();
      return;
    }
    if (OPEN.has(`${request.method} ${request.path}`)) {
      next();
      return;
    }
    response.status(403).set('cache-control', 'no-store').end();
  };
}

/**
 * A body that says it is bigger than a JSON body may be is a 413 before any of it is read
 * (SR-007, AC-GATEWAY-7). The service's own parser still counts what really comes.
 */
export function rejectLargeBodies(limitBytes = JSON_BODY_LIMIT_BYTES): RequestHandler {
  return (request, response, next) => {
    const length = Number(request.get('content-length') ?? 0);
    if (!(length > limitBytes)) {
      next();
      return;
    }
    const requestId = requestIdOf(request.get(REQUEST_ID_HEADER));
    const error = payloadTooLarge();
    response
      .status(error.status)
      .set({ [REQUEST_ID_HEADER]: requestId, 'cache-control': 'private, no-store' })
      .json(errorBody(error, requestId));
  };
}
