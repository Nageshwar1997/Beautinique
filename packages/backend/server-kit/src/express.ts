import type { Clock } from '@beautinique/shared-clock';
import type { AnyRoute, Service } from '@beautinique/shared-contracts';
import express, { type NextFunction, type Request, type Response, type Router } from 'express';

import type { Actor } from './actor.ts';
import {
  errorBody,
  internalError,
  notFound,
  payloadTooLarge,
  serviceUnavailable,
  validationFailed,
  type AppError,
} from './errors.ts';
import {
  createFacadeEndpoint,
  facadePath,
  type Facade,
  type FacadeEndpointOptions,
  type FacadeImplementation,
  type FacadeMethods,
} from './facade.ts';
import type { IdempotencyStore } from './idempotency.ts';
import { requestIdOf } from './request-id.ts';
import {
  createRouteRunner,
  type DeniedCall,
  type Logger,
  type RouteHandler,
  type RouteResponse,
  type RouteRunner,
} from './run-route.ts';

/** A JSON body is at most 100 KB (SR-007): files go straight to storage, not through the backend. */
export const JSON_BODY_LIMIT_BYTES = 100 * 1024;

/** A call between services carries an actor and an input: a little more room than a request from an app. */
export const INTERNAL_BODY_LIMIT_BYTES = 256 * 1024;

export interface ServerKitOptions {
  clock: Clock;
  logger: Logger;
  /** Needed by a route that asks for an idempotency key. */
  idempotency?: IdempotencyStore;
  /**
   * Who asks. The gateway has already checked the session (SR-029, SR-031); in a bundle its
   * middleware leaves the actor on the request, and this reads it. It throws when the session
   * cannot be checked, and then the answer is 503 and not 401.
   */
  actorOf(request: Request): Actor | undefined | Promise<Actor | undefined>;
  /** Told of every 403 `FORBIDDEN` that has an actor, before the answer goes: the audit's (D-486). */
  onDenied?: (call: DeniedCall) => Promise<void>;
}

/** A route with its code, ready to be put in a router. Only a route with a contract can be one. */
export interface Registration {
  readonly route: AnyRoute;
  readonly run: RouteRunner;
}

function requestIdFrom(request: Request): string {
  return requestIdOf(request.get('x-request-id'));
}

function headersOf(request: Request): Record<string, string | undefined> {
  const headers: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(request.headers)) {
    // Node gives each header as text, and only Set-Cookie (which no route reads) as a list.
    headers[name] = String(value);
  }
  return headers;
}

// Express sends a 204 with no body and no Content-Type, whatever it is given. An answer that comes
// after the gateway has already answered (its 30 s deadline, D-480) is dropped.
function send(response: Response, answer: RouteResponse): void {
  if (response.headersSent) return;
  response.status(answer.status).set(answer.headers).json(answer.body);
}

function sendError(response: Response, error: AppError, requestId: string): void {
  send(response, {
    status: error.status,
    headers: {
      'x-request-id': requestId,
      'cache-control': 'private, no-store',
      ...(error.retryAfterSeconds === undefined
        ? {}
        : { 'retry-after': String(error.retryAfterSeconds) }),
    },
    body: errorBody(error, requestId),
  });
}

// What Express says is wrong with a request, as an answer in the one shape: a path it cannot decode
// (`%zg`, or a `%FF` that is not UTF-8), or a body its JSON parser does not take. Anything else is a
// fault, answered as one; of a route's body, what `brokenBody` finds is not.
function requestProblem(error: unknown): AppError | undefined {
  if (error instanceof URIError) {
    return validationFailed([{ path: 'path', message: 'The address is not right.' }]);
  }
  switch ((error as { type?: unknown }).type) {
    case 'entity.too.large':
      return payloadTooLarge();
    case 'entity.parse.failed':
      return validationFailed([{ path: 'body', message: 'The body must be JSON.' }]);
    case 'encoding.unsupported':
    case 'charset.unsupported':
      return validationFailed([{ path: 'body', message: 'The body must be JSON in UTF-8.' }]);
  }
  return undefined;
}

// A body that came to a route broken: cut off, or not the gzip it says it is. The parser gives these
// its own 400, and a fault of the service while it reads a 500. A signed call is sent by another
// service of ours, so there a broken body stays a fault, for the logs to show.
function brokenBody(error: unknown): AppError | undefined {
  return (error as { status?: unknown }).status === 400
    ? validationFailed([{ path: 'body', message: 'The body could not be read.' }])
    : undefined;
}

export interface ServerKit {
  /** A route with its code. Nothing can be registered without a contract (CR-12). */
  route<C extends AnyRoute>(route: C, handler: RouteHandler<C>): Registration;
  /**
   * The router of a service: its routes, with the JSON body of a route that has one limited, and every error in the one
   * shape. A route of another service, or two routes with one id or at one place, stop the boot.
   * Paths are exact: `/orders/` is not `/orders`, and `/Orders` is not `/orders`.
   */
  router(service: Service, registrations: readonly Registration[]): Router;
  /** The router of a facade (split mode): a signed `POST /internal/<service>/<call>` for each of its calls. */
  facadeRouter<M extends FacadeMethods>(
    facade: Facade<M>,
    implementation: FacadeImplementation<M>,
    options: FacadeEndpointOptions,
  ): Router;
  /** The last middleware of an app: what no route took is a 404 in the one shape. */
  notFound(request: Request, response: Response): void;
}

export function createServerKit(options: ServerKitOptions): ServerKit {
  const deps = {
    clock: options.clock,
    logger: options.logger,
    idempotency: options.idempotency,
    onDenied: options.onDenied,
  };

  return {
    route: (route, handler) => ({ route, run: createRouteRunner(route, handler, deps) }),

    router(service, registrations) {
      const ids = new Set<string>();
      const places = new Set<string>();
      for (const { route } of registrations) {
        const place = `${route.method} ${route.path.replaceAll(/:[A-Za-z][A-Za-z0-9]*/g, ':')}`;
        if (route.service !== service) {
          throw new RangeError(`The route ${route.id} is of ${route.service}, not of ${service}.`);
        }
        if (ids.has(route.id)) throw new RangeError(`Two routes have the id ${route.id}.`);
        if (places.has(place)) throw new RangeError(`Two routes are at ${place}.`);
        ids.add(route.id);
        places.add(place);
      }

      const router = express.Router({ caseSensitive: true, strict: true });
      // Only a route that has a body reads one (not the router: it would read the body of every
      // request that passes it, including the signed calls, whose bytes are needed as they came).
      // 100 KB is Express's own default too; it is set here so that it is the contract's, whatever Express's.
      const jsonBody = express.json({ limit: JSON_BODY_LIMIT_BYTES });
      for (const { route, run } of registrations) {
        const method = route.method.toLowerCase() as Lowercase<typeof route.method>;
        // A route may ask for less than 100 KB (an app's error, SR-099); never more.
        const limit = route.bodyLimitBytes;
        const parse =
          route.body === undefined
            ? []
            : [
                limit === undefined
                  ? jsonBody
                  : express.json({ limit: Math.min(limit, JSON_BODY_LIMIT_BYTES) }),
              ];
        router[method](route.path, ...parse, async (request: Request, response: Response) => {
          const requestId = requestIdFrom(request);
          let actor: Actor | undefined;
          try {
            actor = await options.actorOf(request);
          } catch (thrown) {
            options.logger.error({ err: thrown, requestId }, 'The session could not be checked.');
            sendError(response, serviceUnavailable(5), requestId);
            return;
          }
          // The answer closes before the handler is done only when it can no longer reach the
          // caller: the gateway's deadline answered (D-480), or the caller went away.
          const abort = new AbortController();
          let done = false;
          response.once('close', () => {
            if (!done) abort.abort();
          });
          const answer = await run({
            params: request.params,
            query: request.query,
            body: request.body as unknown,
            headers: headersOf(request),
            requestId,
            actor,
            signal: abort.signal,
          });
          done = true;
          send(response, answer);
        });
      }
      // Express tells an error handler by its four parameters, so `_next` has to be there.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      router.use((error: unknown, request: Request, response: Response, _next: NextFunction) => {
        const requestId = requestIdFrom(request);
        const problem = requestProblem(error) ?? brokenBody(error);
        if (problem === undefined) {
          options.logger.error({ err: error, requestId }, 'A request failed before its route.');
          sendError(response, internalError(), requestId);
          return;
        }
        sendError(response, problem, requestId);
      });
      return router;
    },

    facadeRouter(facade, implementation, endpointOptions) {
      const answer = createFacadeEndpoint(facade, implementation, endpointOptions);
      const router = express.Router({ caseSensitive: true, strict: true });
      router.post(
        facadePath(facade.service, ':method'),
        // The signature is over the exact bytes, so the body is kept as it came.
        express.raw({ type: 'application/json', limit: INTERNAL_BODY_LIMIT_BYTES }),
        async (request, response) => {
          const body = Buffer.isBuffer(request.body) ? request.body.toString('utf8') : '';
          // The path has `:method`, so Express always gives it.
          const named = request.params['method'] as string;
          const { status, body: result } = await answer(named, {
            headers: headersOf(request),
            body,
          });
          response.status(status).json(result);
        },
      );
      // Express tells an error handler by its four parameters, so `_next` has to be there.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      router.use((error: unknown, request: Request, response: Response, _next: NextFunction) => {
        const requestId = requestIdFrom(request);
        const problem = requestProblem(error);
        if (problem === undefined)
          options.logger.error({ err: error, requestId }, 'A call failed before its route.');
        sendError(response, problem ?? internalError(), requestId);
      });
      return router;
    },

    notFound(request, response) {
      sendError(response, notFound(), requestIdFrom(request));
    },
  };
}
