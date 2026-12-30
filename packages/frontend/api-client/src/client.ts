import { systemClock, type Clock } from '@beautinique/shared-clock';
import {
  createClient,
  type AnyRoute,
  type App,
  type ClientMethod,
  type RequestOptions,
  type RouteInput,
  type RouteOutput,
  type Transport,
} from '@beautinique/shared-contracts';
import type { QueryFunctionContext } from '@tanstack/react-query';

import {
  isBackgroundFetch,
  queryKeyOf,
  routeKeyOf,
  type ApiQueryKey,
  type ApiRouteKey,
} from './query.ts';
import { bindServerClock, createServerClock, type ServerClock } from './server-clock.ts';
import { sleep as realSleep, type Sleep } from './sleep.ts';
import { DEFAULT_TIMEOUT_MS } from './timeouts.ts';
import { createAxiosTransport } from './transport.ts';
import { newIdempotencyKey } from './uuid.ts';

export interface ApiClientConfig<Routes extends Readonly<Record<string, AnyRoute>>> {
  /** The app that calls: the value of the custom header (SR-030). */
  app: App;
  /** The app's own version, for `X-App-Version` (docs/ARCHITECTURE.md §5 rule 5). */
  appVersion: string;
  /** The routes the app calls, from the contracts. */
  routes: Routes;
  /** The route that gives a new access token for the refresh cookie (identity). Without it, a 401 ends the session. */
  refreshRoute?: AnyRoute;
  /**
   * The session is over: clear the stores and the query cache, then go to sign-in (SR-095, SR-021).
   * `code` is the error code of the refused refresh, such as `IDENTITY_SIGNED_OUT_ELSEWHERE`
   * (D-535); none when the session ended without one.
   */
  onSessionEnd?: (code?: string) => void;
  /** The server says the app is too old (426): show "A new version is available". Told once. */
  onAppOutdated?: () => void;
  /**
   * A 502, 503, 504 or 429 without the API's JSON, from the rewrite or the host's edge: the server
   * is asleep, so the app shows the wake screen again (D-349 rule 5). Told on every such answer.
   */
  onServerAsleep?: () => void;
  /** The origin of the API. The apps leave it out: their own host, which sends `/api/*` to the gateway. */
  baseUrl?: string;
  /** How long a call may take, in milliseconds, when it does not say (15 s). */
  timeoutMs?: number;
  /**
   * The device's clock. The client runs it on the server's time, from every answer's `Date` (D-507):
   * the idempotency keys, a `Retry-After` date and `serverClockOf(client)` use that time.
   */
  clock?: Clock;
  /** How the client waits between tries, and the jitter of the backoff: for tests. */
  sleep?: Sleep;
  random?: () => number;
}

/** The parts of a call, and for a route with an idempotency key, the key of this action. */
export type MutationVariables<C extends AnyRoute> = RouteInput<C> & { idempotencyKey?: string };

export interface ApiQueryOptions<C extends AnyRoute> {
  queryKey: ApiQueryKey;
  queryFn: (context: QueryFunctionContext<ApiQueryKey>) => Promise<RouteOutput<C>>;
}

export interface ApiMutationOptions<C extends AnyRoute> {
  mutationKey: ApiRouteKey;
  mutationFn: (variables: MutationVariables<C>) => Promise<RouteOutput<C>>;
}

type InputArgs<C extends AnyRoute> =
  Partial<RouteInput<C>> extends RouteInput<C> ? [input?: RouteInput<C>] : [input: RouteInput<C>];

/** One route of the client: call it, or use its query or mutation options with TanStack Query. */
export type ApiMethod<C extends AnyRoute> = ClientMethod<C> & {
  readonly route: C;
  /** The key of every answer of this route. */
  readonly routeKey: ApiRouteKey;
  /** The key of this input's answer. */
  key(...args: InputArgs<C>): ApiQueryKey;
  /** For `useQuery`: a GET only. */
  query(...args: InputArgs<C>): ApiQueryOptions<C>;
  /** For `useMutation`: anything but a GET. A new idempotency key for every `mutate`, unless one is given. */
  mutation(): ApiMutationOptions<C>;
};

export type ApiClient<Routes extends Readonly<Record<string, AnyRoute>>> = {
  readonly [K in keyof Routes]: ApiMethod<Routes[K]>;
};

type Call = (input?: unknown, options?: RequestOptions) => Promise<unknown>;

/** What a client's calls go over: one for an app, however many of its pages bring routes of their own. */
interface Wire {
  transport: Transport;
  clock: ServerClock;
}

const wires = new WeakMap<object, Wire>();

/**
 * The one client of an app (docs/RULES.md CR-27): a function per route of the contracts, typed from
 * them, over the axios transport with its headers, timeout, retry, refresh and 426.
 */
export function createApiClient<const Routes extends Readonly<Record<string, AnyRoute>>>(
  config: ApiClientConfig<Routes>,
): ApiClient<Routes> {
  const clock = createServerClock(config.clock ?? systemClock);
  const transport = createAxiosTransport({
    app: config.app,
    appVersion: config.appVersion,
    baseUrl: config.baseUrl ?? '',
    timeoutMs: config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    refreshRoute: config.refreshRoute,
    onSessionEnd: config.onSessionEnd ?? (() => undefined),
    onAppOutdated: config.onAppOutdated ?? (() => undefined),
    onServerAsleep: config.onServerAsleep ?? (() => undefined),
    clock,
    sleep: config.sleep ?? realSleep,
    random: config.random ?? Math.random,
  });
  return clientOver({ transport, clock }, config.routes);
}

/**
 * An app's client with the routes of pages that load after its first load, whose contracts come with
 * them (docs/DESIGN.md DS-10.9, D-506). The calls go over the same transport, so the session, its
 * refresh and the server's time are one.
 *
 * A test's client has no transport: it has every route itself, and is given back as it is.
 */
export function clientWithRoutes<const Routes extends Readonly<Record<string, AnyRoute>>>(
  client: object,
  routes: Routes,
): ApiClient<Routes> {
  const wire = wires.get(client);
  if (wire !== undefined) return clientOver(wire, routes);
  const missing = Object.keys(routes).filter((name) => !(name in client));
  if (missing.length > 0) {
    throw new RangeError(
      `This client is not of createApiClient, and it has no ${missing.join(', ')}.`,
    );
  }
  return client as ApiClient<Routes>;
}

/** The functions of the routes, over the wire. */
function clientOver<const Routes extends Readonly<Record<string, AnyRoute>>>(
  wire: Wire,
  routes: Routes,
): ApiClient<Routes> {
  const { transport, clock } = wire;
  const base = createClient(routes, transport) as unknown as Readonly<Record<string, Call>>;

  const entries = Object.entries(routes).map(([name, route]) => {
    const call = base[name] as Call;
    const method = Object.assign(
      (input?: unknown, options?: RequestOptions) => call(input, options),
      {
        route,
        routeKey: routeKeyOf(route),
        key: (input?: unknown) => queryKeyOf(route, input),
        query: (input?: unknown) => {
          if (route.method !== 'GET') {
            throw new RangeError(`The route ${route.id} is not a GET: use its mutation().`);
          }
          return {
            queryKey: queryKeyOf(route, input),
            queryFn: (context: QueryFunctionContext<ApiQueryKey>) =>
              call(input, { signal: context.signal, background: isBackgroundFetch(context) }),
          };
        },
        mutation: () => {
          if (route.method === 'GET') {
            throw new RangeError(`The route ${route.id} is a GET: use its query().`);
          }
          return {
            mutationKey: routeKeyOf(route),
            mutationFn: (variables?: { idempotencyKey?: string }) => {
              const { idempotencyKey, ...input } = variables ?? {};
              if (route.idempotency !== 'required') return call(input);
              return call(input, { idempotencyKey: idempotencyKey ?? newIdempotencyKey(clock) });
            },
          };
        },
      },
    );
    return [name, Object.freeze(method)] as const;
  });
  const client = Object.freeze(Object.fromEntries(entries)) as unknown as ApiClient<Routes>;
  bindServerClock(client, clock);
  wires.set(client, wire);
  return client;
}
