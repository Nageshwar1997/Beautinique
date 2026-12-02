import {
  request as httpRequest,
  type IncomingHttpHeaders,
  type OutgoingHttpHeaders,
} from 'node:http';

import { errorBody, requestIdOf, serviceUnavailable } from '@beautinique/backend-server-kit';
import type { RequestHandler } from 'express';

/** A call to a service's own process ends after this long (SR-007: a request ends at 30 s). */
export const FORWARD_TIMEOUT_MS = 30_000;
/** When a service's process does not answer, the app tries again after this long. */
export const FORWARD_RETRY_AFTER_SECONDS = 5;

// A contract's path is `/api/v1/<service>/...` (shared-contracts' defineRoute), so its service is
// the part after `/api/v1/`.
const API_PATH = /^\/api\/v1\/([a-z]+)(?:\/|$)/;
// Headers of one hop, which a proxy never passes on.
const HOP_BY_HOP: ReadonlySet<string> = new Set([
  'connection',
  'host',
  'keep-alive',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function passedOn(headers: IncomingHttpHeaders): OutgoingHttpHeaders {
  return Object.fromEntries(
    Object.entries(headers).filter(([name, value]) => value !== undefined && !HOP_BY_HOP.has(name)),
  );
}

export interface ForwarderOptions {
  /** The port of a service's own process, or `undefined` when no process has it. */
  portOf: (service: string) => number | undefined;
  timeoutMs?: number;
}

/**
 * Split mode (the laptop): a call under `/api/v1/<service>/` goes, as it came, to that service's
 * own process; anything else goes on (to the 404). A process that does not answer is a 503 in the
 * one error shape.
 */
export function createForwarder({
  portOf,
  timeoutMs = FORWARD_TIMEOUT_MS,
}: ForwarderOptions): RequestHandler {
  return (request, response, next) => {
    const service = API_PATH.exec(request.path)?.[1];
    const port = service === undefined ? undefined : portOf(service);
    if (port === undefined) {
      next();
      return;
    }
    const requestId = requestIdOf(request.get('x-request-id'));
    const upstream = httpRequest(
      {
        host: '127.0.0.1',
        port,
        method: request.method,
        path: request.originalUrl,
        headers: { ...passedOn(request.headers), 'x-request-id': requestId },
        timeout: timeoutMs,
      },
      (answer) => {
        // The gateway's deadline answered first (D-480): this answer is dropped.
        if (response.headersSent) {
          answer.resume();
          return;
        }
        response.status(answer.statusCode ?? 502);
        for (const [name, value] of Object.entries(passedOn(answer.headers))) {
          if (value !== undefined) response.setHeader(name, value);
        }
        answer.pipe(response);
      },
    );
    upstream.on('timeout', () => {
      upstream.destroy(new Error(`${String(service)} did not answer in time.`));
    });
    upstream.on('error', () => {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      const error = serviceUnavailable(FORWARD_RETRY_AFTER_SECONDS);
      response
        .status(error.status)
        .set({
          'x-request-id': requestId,
          'cache-control': 'private, no-store',
          'retry-after': String(FORWARD_RETRY_AFTER_SECONDS),
        })
        .json(errorBody(error, requestId));
    });
    request.pipe(upstream);
  };
}
