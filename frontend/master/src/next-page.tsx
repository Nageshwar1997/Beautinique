import { ReadProblem, type ReadProblemProps } from '@beautinique/frontend-app-shell';
import { isStepUpCancelled } from '@beautinique/frontend-auth-ui';
import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * Whether a list of pages is read again with an answer on the screen (the network came back, an
 * invalidation), each of its pages in turn: not the person's own act, so the session's idle time
 * goes on (SR-094). The first read and "Load more" are their own.
 */
export function isReadAgain(context: { client: QueryClient; queryKey: QueryKey }): boolean {
  const state = context.client.getQueryState(context.queryKey);
  return state?.data !== undefined && state.fetchMeta?.fetchMore === undefined;
}

export interface NextPageProblemProps {
  /** The list, as TanStack Query's `useInfiniteQuery` gives it. */
  pages: { isFetchNextPageError: boolean; error: unknown; fetchNextPage: () => unknown };
  route: ReadProblemProps['route'];
  /** What the page holds, to start the title with: "The next alerts". */
  what: string;
}

/**
 * "Load more" that failed, said at its button: the rows above stay, as fresh as they were, and
 * "Try again" asks for that page alone. A code dialog closed on purpose says nothing (D-521).
 */
export function NextPageProblem({ pages, route, what }: NextPageProblemProps) {
  return (
    <ReadProblem
      page={{
        isError: pages.isFetchNextPageError && !isStepUpCancelled(pages.error),
        // Nothing of that page was ever read.
        isLoadingError: true,
        error: pages.error,
        refetch: () => pages.fetchNextPage(),
      }}
      route={route}
      what={what}
    />
  );
}
