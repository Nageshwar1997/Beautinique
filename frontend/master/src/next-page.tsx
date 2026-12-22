import { ReadProblem, type ReadProblemProps } from '@beautinique/frontend-app-shell';
import { isStepUpCancelled } from '@beautinique/frontend-auth-ui';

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
