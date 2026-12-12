import type { Clock } from '@beautinique/shared-clock';
import {
  APP_HEADER,
  APPS,
  COMMON_ERRORS,
  type AnyRoute,
  type App,
  type ErrorBody,
} from '@beautinique/shared-contracts';
import type { input, output, ZodType } from 'zod';

import type { Actor, Grant, Resource, Scope } from './actor.ts';
import { authorize, type Decision } from './authorize.ts';
import { CLIENT_IP_HEADER } from './client-ip.ts';
import { parseCookies, serializeCookie, type Cookie } from './cookies.ts';
import { decodeJson, decodeText, MAX_ISSUES, type Decoded } from './decode.ts';
import {
  AppError,
  errorBody,
  forbidden,
  idempotencyInProgress,
  idempotencyKeyReused,
  internalError,
  notFound,
  serviceUnavailable,
  stepUpRequired,
  toAppError,
  unauthenticated,
  validationFailed,
  type FieldIssue,
} from './errors.ts';
import {
  fingerprintOf,
  IDEMPOTENCY_LEASE_MS,
  IDEMPOTENCY_TTL_MS,
  type IdempotencyId,
  type IdempotencyStore,
} from './idempotency.ts';

/** What the kit logs to: `pino`, and the logger of `backend-logger`, are this. */
export interface Logger {
  error(fields: Readonly<Record<string, unknown>>, message: string): void;
}

/**
 * A call that was refused for want of a permission (403 `FORBIDDEN`): it goes in the audit too
 * (SR-076, AC-AUDIT-2, D-486). Nothing changed, so it is not an event of the service's outbox.
 */
export interface DeniedCall {
  readonly routeId: string;
  /** The route's permission, `<service>.<resource>.<action>`; `null` on a public route. */
  readonly permission: string | null;
  readonly actor: Actor;
  readonly requestId: string;
  /** The client's address as the gateway found it (`CLIENT_IP_HEADER`), when it gave one. */
  readonly ip: string | null;
  readonly userAgent: string | null;
  /** The server's time of the answer. */
  readonly at: Date;
}

/** How long a route waits for its denied call to be written: the 403 goes out even if not (D-486). */
export const DENIED_REPORT_TIMEOUT_MS = 2_000;

type Parsed<S> = S extends ZodType ? output<S> : undefined;

const APP_NAMES: ReadonlySet<string | undefined> = new Set(APPS);

/** The app of a request's header, when it is one of the list. */
function appOf(header: string | undefined): App | null {
  return APP_NAMES.has(header) ? (header as App) : null;
}

/** What a handler is given: the parts of the request, already checked with the schemas of the contract. */
export interface HandlerContext<C extends AnyRoute> {
  readonly params: Parsed<C['params']>;
  readonly query: Parsed<C['query']>;
  readonly body: Parsed<C['body']>;
  /** Who asks. A route that is not public always has one. */
  readonly actor: Actor | undefined;
  readonly requestId: string;
  /**
   * Aborted when the answer can no longer reach the caller: the gateway has already answered (its
   * 30 s deadline, D-480) or the caller has gone. A handler passes it on to what it waits for.
   */
  readonly signal: AbortSignal;
  /** The client's address as the gateway found it (`CLIENT_IP_HEADER`), when it gave one: an audit entry's. */
  readonly ip: string | null;
  /** The browser's `User-Agent`, when it sent one: an audit entry's. */
  readonly userAgent: string | null;
  /**
   * The app the request says it comes from (`X-Beautinique-App`), when it is one of the list: the
   * gateway has matched it to the app's secret (SR-035), so a public route can tell the app too.
   */
  readonly app: App | null;
  /** The request's cookies, by name (the first of a name). */
  readonly cookies: Readonly<Record<string, string>>;
  /**
   * Sends a cookie with the answer, an error's too, so a 401 can clear a session's cookies. A cookie
   * outside the rules of `Cookie` (SR-027) makes the answer a 500.
   */
  readonly setCookie: (cookie: Cookie) => void;
  /**
   * Where the actor holds the permission of the route: a handler that lists or creates filters by
   * these (SR-033, SR-034). Empty on a public route.
   */
  readonly scopes: readonly Scope[];
  /** The grants that hold the permission of the route, with their roles: an audit entry's (D-486). Empty on a public route. */
  readonly grants: readonly Grant[];
  /**
   * `authorize(actor, permission, resource)` of the route, for a resource that the handler has
   * read (docs/ARCHITECTURE.md §11 rule 7). Throws the answer when it is not allowed: 404 for a
   * resource outside the scopes of the actor, the same as one that is not there (SR-033). Gives
   * the grants that reach the resource.
   */
  authorize(resource: Resource): readonly Grant[];
}

// A route that answers nothing (a 204) may return nothing: `void` is how a function says that.
type Answer<C extends AnyRoute> =
  undefined extends input<C['response']>
    ? // eslint-disable-next-line @typescript-eslint/no-invalid-void-type
      input<C['response']> | void
    : input<C['response']>;

/** The code of a route: what it answers with, or throws an `AppError`. */
export type RouteHandler<C extends AnyRoute> = (ctx: HandlerContext<C>) => Promise<Answer<C>>;

/** A request, as the kit takes it: the parts as they came (the schemas of the contract check them), the headers and who asks. */
export interface RouteRequest {
  params: unknown;
  query: unknown;
  body: unknown;
  /** Names in lowercase. */
  headers: Readonly<Record<string, string | undefined>>;
  requestId: string;
  actor: Actor | undefined;
  /** Aborted when the answer can no longer reach the caller; a request without one is never aborted. */
  signal?: AbortSignal;
}

/** What goes back: the status, the headers and the JSON body (none for a 204). */
export interface RouteResponse {
  status: number;
  /** `set-cookie` is a list: one value for each cookie. */
  headers: Readonly<Record<string, string | string[]>>;
  body: unknown;
}

export interface RouteDeps {
  clock: Clock;
  logger: Logger;
  /** Needed by a route that asks for an idempotency key. */
  idempotency?: IdempotencyStore | undefined;
  /** Told of every 403 `FORBIDDEN` that has an actor, before the answer goes (D-486). */
  onDenied?: ((call: DeniedCall) => Promise<void>) | undefined;
}

export type RouteRunner = (request: RouteRequest) => Promise<RouteResponse>;

// 8 to 128 characters that are safe in a key of a database and in a log (a UUID is one).
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,128}$/;

// What an allowed call gives its handler: the grants that allowed it and their scopes.
type Granted = Pick<Extract<Decision, { allowed: true }>, 'grants' | 'scopes'>;

// A public route holds no grant.
const NOTHING_GRANTED: Granted = Object.freeze({ grants: [], scopes: [] });

function decide(decision: Decision): Granted {
  if (decision.allowed) return decision;
  switch (decision.reason) {
    case 'unauthenticated':
      throw unauthenticated();
    case 'forbidden':
      throw forbidden();
    case 'not-found':
      throw notFound();
    case 'step-up-required':
      throw stepUpRequired();
  }
}

/**
 * The runner of one route, made once when the service boots from the contract and the handler
 * (CR-40: nothing of the contract is looked at again on a request). What it does with a request,
 * in this order, and stops at the first that says no:
 *
 * 1. a route that is not public: an actor (401), of an app that the route allows (403, SR-035),
 *    who holds the permission (403) and, if it asks, has a fresh step-up (403 `STEP_UP_REQUIRED`);
 * 2. the path, the query and the body with the strict schemas of the contract (400, SR-036), and
 *    the `Idempotency-Key` header of a route that asks for one;
 * 3. a route with an idempotency key: the same key and request answers what it answered, another
 *    request with the key is 422, one that is still running is 409 (SR-045);
 * 4. the handler; and what it gives is checked with the response schema of the contract, so a field
 *    that the contract does not name never leaves (SR-036). An error that the route does not list
 *    is a 500: a service answers only with the codes of its contract.
 *
 * It does not throw: every error becomes an answer in the one shape, with the request id.
 */
export function createRouteRunner<C extends AnyRoute>(
  route: C,
  handler: RouteHandler<C>,
  deps: RouteDeps,
): RouteRunner {
  const { permission } = route;
  const store = deps.idempotency;
  if (route.idempotency === 'required') {
    if (store === undefined) {
      throw new RangeError(
        `The route ${route.id} asks for an idempotency key, so the kit needs an idempotency store.`,
      );
    }
    if (permission === 'public') {
      throw new RangeError(
        `The route ${route.id} is public and asks for an idempotency key, which needs a caller.`,
      );
    }
  }

  const apps = new Set<string>(route.apps);
  // The status of every code that the route may answer with: the common ones and its own.
  const statusOf = new Map<string, number>([
    ...Object.entries(COMMON_ERRORS),
    ...Object.entries(route.errors),
  ]);
  const cacheControl =
    route.cache === undefined
      ? 'private, no-store'
      : `public, max-age=${String(route.cache.maxAgeSeconds)}`;

  const headersOf = (status: number, requestId: string, retryAfter?: number) => ({
    'x-request-id': requestId,
    'cache-control': status < 400 ? cacheControl : 'private, no-store',
    ...(retryAfter === undefined ? {} : { 'retry-after': String(retryAfter) }),
  });

  function failure(thrown: unknown, requestId: string): RouteResponse {
    let error = toAppError(thrown);
    if (!(thrown instanceof AppError)) {
      deps.logger.error({ err: thrown, routeId: route.id, requestId }, 'A route failed.');
    } else if (statusOf.get(error.code) !== error.status) {
      deps.logger.error(
        { routeId: route.id, requestId, code: error.code, status: error.status },
        'A route answered with an error that its contract does not list.',
      );
      error = internalError();
    }
    return {
      status: error.status,
      headers: headersOf(error.status, requestId, error.retryAfterSeconds),
      body: errorBody(error, requestId),
    };
  }

  async function handle(request: RouteRequest, context: Parts, granted: Granted) {
    const { actor, requestId } = request;
    // Outside the context's `as`: Stryker mutates nothing inside one.
    const ip = request.headers[CLIENT_IP_HEADER] ?? null;
    const userAgent = request.headers['user-agent'] ?? null;
    const app = appOf(request.headers[APP_HEADER.toLowerCase()]);
    const signal = request.signal ?? new AbortController().signal;
    const authorizeResource = (resource: Resource): readonly Grant[] => {
      if (permission === 'public') {
        throw new TypeError(`The route ${route.id} is public, so it has nothing to authorize.`);
      }
      return decide(authorize(actor, permission, resource, deps.clock.now())).grants;
    };
    const cookies = parseCookies(request.headers['cookie']);
    const sent: string[] = [];
    const setCookie = (cookie: Cookie): void => {
      sent.push(serializeCookie(cookie));
    };
    // An answer with a cookie is the browser's own: never kept by a shared cache, even on a route
    // that is cached, so no one else gets the cookie (SR-027).
    const withCookies = (response: RouteResponse): RouteResponse =>
      sent.length === 0
        ? response
        : {
            ...response,
            headers: {
              ...response.headers,
              'cache-control': 'private, no-store',
              'set-cookie': sent,
            },
          };
    try {
      const raw = await handler({
        ...context,
        actor,
        requestId,
        signal,
        ip,
        userAgent,
        app,
        cookies,
        setCookie,
        scopes: granted.scopes,
        grants: granted.grants,
        authorize: authorizeResource,
      } as HandlerContext<C>);
      const checked = route.response.safeParse(raw);
      if (!checked.success) {
        deps.logger.error(
          {
            routeId: route.id,
            requestId,
            issues: checked.error.issues.slice(0, MAX_ISSUES).map((issue) => issue.path.join('.')),
          },
          'A route answered with something that its contract does not allow.',
        );
        throw internalError();
      }
      return withCookies({
        status: route.status,
        headers: headersOf(route.status, requestId),
        // A 204 route has a response of nothing (defineRoute), so its data is undefined.
        body: checked.data,
      });
    } catch (thrown) {
      return withCookies(failure(thrown, requestId));
    }
  }

  async function attempt(request: RouteRequest): Promise<RouteResponse> {
    const { actor } = request;
    let granted = NOTHING_GRANTED;
    if (permission !== 'public') {
      // A call with no actor is turned away by authorize, as unauthenticated.
      if (actor !== undefined && !apps.has(actor.app)) throw forbidden();
      granted = decide(authorize(actor, permission, undefined, deps.clock.now()));
    }

    const issues: FieldIssue[] = [];
    const read = (decoded: Decoded): unknown => {
      if (decoded.ok) return decoded.value;
      issues.push(...decoded.issues);
      return undefined;
    };
    const context: Parts = {
      params:
        route.params === undefined
          ? undefined
          : read(decodeText(route.params, 'path', request.params)),
      query:
        route.query === undefined
          ? undefined
          : read(decodeText(route.query, 'query', request.query)),
      body: route.body === undefined ? undefined : read(decodeJson(route.body, request.body)),
    };
    const key = request.headers['idempotency-key'];
    if (route.idempotency === 'required' && (key === undefined || !IDEMPOTENCY_KEY.test(key))) {
      issues.push({
        path: 'headers.Idempotency-Key',
        message: 'The Idempotency-Key header is required: 8 to 128 letters, digits, - or _.',
      });
    }
    if (issues.length > 0) throw validationFailed(issues.slice(0, MAX_ISSUES));

    if (route.idempotency !== 'required') return handle(request, context, granted);
    // A route that needs a key has a store and is not public (it does not boot otherwise), so
    // there is an actor; and a missing key was refused just above.
    return idempotent(request, context, granted, store as IdempotencyStore, {
      caller: (actor as Actor).accountId,
      routeId: route.id,
      key: key as string,
    });
  }

  async function idempotent(
    request: RouteRequest,
    context: Parts,
    granted: Granted,
    store: IdempotencyStore,
    id: IdempotencyId,
  ): Promise<RouteResponse> {
    const { requestId } = request;
    const now = deps.clock.now();
    const claim = {
      fingerprint: fingerprintOf(context),
      leaseUntil: new Date(now.getTime() + IDEMPOTENCY_LEASE_MS),
    };
    let begun;
    try {
      begun = await store.begin(id, claim, now);
    } catch (thrown) {
      // Without the store there is no telling whether this request has run, so it does not run.
      deps.logger.error(
        { err: thrown, routeId: route.id, requestId },
        'The idempotency store failed.',
      );
      throw serviceUnavailable(5);
    }
    if (begun.kind === 'in-progress') throw idempotencyInProgress();
    if (begun.kind === 'key-reused') throw idempotencyKeyReused();
    if (begun.kind === 'replay') {
      const { status, body } = begun.response;
      return { status, headers: headersOf(status, requestId), body };
    }

    const response = await handle(request, context, granted);
    try {
      if (response.status >= 500) await store.release(id, claim);
      else {
        await store.complete(
          id,
          claim,
          { status: response.status, body: response.body },
          new Date(now.getTime() + IDEMPOTENCY_TTL_MS),
        );
      }
    } catch (thrown) {
      // The answer is sent; the record frees itself when its lease ends.
      deps.logger.error(
        { err: thrown, routeId: route.id, requestId },
        'The idempotency store failed.',
      );
    }
    return response;
  }

  // The audit has the 403 before the app does; a record that cannot be written in time is logged.
  async function reportDenied(request: RouteRequest, actor: Actor): Promise<void> {
    const report = deps.onDenied as (call: DeniedCall) => Promise<void>;
    const { requestId } = request;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        report({
          routeId: route.id,
          permission: permission === 'public' ? null : permission.name,
          actor,
          requestId,
          ip: request.headers[CLIENT_IP_HEADER] ?? null,
          userAgent: request.headers['user-agent'] ?? null,
          at: deps.clock.now(),
        }),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(
              new Error(
                `The denied call was not recorded in ${String(DENIED_REPORT_TIMEOUT_MS)} ms.`,
              ),
            );
          }, DENIED_REPORT_TIMEOUT_MS);
        }),
      ]);
    } catch (thrown) {
      deps.logger.error(
        { err: thrown, routeId: route.id, requestId },
        'A denied call could not be recorded.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return async (request) => {
    let response: RouteResponse;
    try {
      response = await attempt(request);
    } catch (thrown) {
      response = failure(thrown, request.requestId);
    }
    if (
      response.status === 403 &&
      request.actor !== undefined &&
      deps.onDenied !== undefined &&
      (response.body as ErrorBody).error.code === 'FORBIDDEN'
    ) {
      await reportDenied(request, request.actor);
    }
    return response;
  };
}

// The parts after the checks.
interface Parts {
  params: unknown;
  query: unknown;
  body: unknown;
}
