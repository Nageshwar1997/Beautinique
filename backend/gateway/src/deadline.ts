import { errorBody, requestIdOf, serviceUnavailable } from '@beautinique/backend-server-kit';
import type { RequestHandler } from 'express';

import { REQUEST_ID_HEADER } from './edge.ts';

/** A request ends after this long (SR-007, AC-GATEWAY-7). */
export const REQUEST_TIMEOUT_MS = 30_000;
/** After a request ran out of time, the app tries again after this long. */
export const DEADLINE_RETRY_AFTER_SECONDS = 5;

/**
 * A request that has no answer by its deadline is answered `503 SERVICE_UNAVAILABLE` in the one
 * shape, with its request id (SR-007, D-480). The route's answer that comes later is dropped (the
 * server kit and the forwarder look first whether the gateway has already answered). An answer
 * that is already on its way is let be. The route is not stopped yet: its `AbortSignal` comes with
 * the manifest's routing (09-gateway ST-3).
 */
export function createDeadline(timeoutMs = REQUEST_TIMEOUT_MS): RequestHandler {
  return (request, response, next) => {
    const timer = setTimeout(() => {
      if (response.headersSent) return;
      const requestId = requestIdOf(request.get(REQUEST_ID_HEADER));
      const error = serviceUnavailable(DEADLINE_RETRY_AFTER_SECONDS);
      response
        .status(error.status)
        .set({
          [REQUEST_ID_HEADER]: requestId,
          'cache-control': 'private, no-store',
          'retry-after': String(DEADLINE_RETRY_AFTER_SECONDS),
        })
        .json(errorBody(error, requestId));
    }, timeoutMs);
    timer.unref();
    const clear = (): void => {
      clearTimeout(timer);
    };
    response.once('finish', clear);
    response.once('close', clear);
    next();
  };
}
