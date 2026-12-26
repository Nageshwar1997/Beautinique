import type { AnyRoute, Service } from '@beautinique/shared-contracts';
import { QueryClient, type QueryFunctionContext } from '@tanstack/react-query';

/** The key of one call's answer: the service, the route and the input (docs/ARCHITECTURE.md §5 rule 13). */
export type ApiQueryKey = readonly [service: Service, routeId: string, input: unknown];

/** The key of every answer of one route: give it to `invalidateQueries` to load them again. */
export type ApiRouteKey = readonly [service: Service, routeId: string];

/** The `meta` that marks a fetch as a background one, like a prefetch (SR-094). */
export const BACKGROUND_META = 'background';

/** How long an answer counts as fresh when the screen does not say (docs/DESIGN.md DS-10.11). */
export const DEFAULT_STALE_TIME_MS = 30_000;

export const queryKeyOf = (route: AnyRoute, input: unknown): ApiQueryKey => [
  route.service,
  route.id,
  input ?? {},
];

export const routeKeyOf = (route: AnyRoute): ApiRouteKey => [route.service, route.id];

/** The key of every answer of one service, like `['commerce']`. */
export const serviceKey = (service: Service): readonly [Service] => [service];

/**
 * A fetch is the user's own act only the first time: once the query has an answer, fetching it
 * again (polling, a focused window, an invalidation) is background, and so is a prefetch (SR-094).
 */
export function isBackgroundFetch(context: QueryFunctionContext<ApiQueryKey>): boolean {
  return (
    context.meta?.[BACKGROUND_META] === true ||
    context.client.getQueryState(context.queryKey)?.data !== undefined
  );
}

/**
 * The QueryClient of an app. The transport alone retries (docs/ARCHITECTURE.md §5 rule 11), so the
 * query's own retry is off; polling stops while the tab is hidden (§5 rule 7); and the cache lives
 * only in memory, never in browser storage (SR-095). A change goes out as it is pressed or fails at
 * once, also without a network: kept until the network is back, it would run later, with nobody
 * there to see it (docs/DESIGN.md DS-6.8).
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: DEFAULT_STALE_TIME_MS,
        refetchIntervalInBackground: false,
      },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}

/**
 * Loads an answer before the screen asks for it, as a background fetch (docs/DESIGN.md DS-10.11).
 * A prefetch that fails is quiet: the screen loads it again when it is shown.
 */
export async function prefetch(
  queryClient: QueryClient,
  options: {
    queryKey: ApiQueryKey;
    queryFn: (context: QueryFunctionContext<ApiQueryKey>) => Promise<unknown>;
  },
): Promise<void> {
  await queryClient.query({ ...options, meta: { [BACKGROUND_META]: true } }).catch(() => undefined);
}

/**
 * Forgets every answer and every mutation: on sign-out, at the end of a session (401) and when
 * another account signs in (SR-095). The app clears its own stores with it.
 */
export async function resetApiState(queryClient: QueryClient): Promise<void> {
  await queryClient.cancelQueries();
  queryClient.clear();
}
