import { ReadProblem, type ReadProblemProps } from '@beautinique/frontend-app-shell';
import { NextPageProblem } from '@beautinique/frontend-areas';
import { Button, Skeleton } from '@beautinique/frontend-components';
import type { ReactNode } from 'react';

import type { usePages } from './pages.ts';

export interface PagedListProps {
  its: Pick<ReturnType<typeof usePages>, 'pages' | 'items' | 'loadMore'>;
  route: ReadProblemProps['route'];
  /** What the list holds: "The applications" and "The next applications". */
  what: string;
  next: string;
  /** What it says with nothing in it. */
  empty: string;
  children: ReactNode;
}

/** What is around the rows of a list: its loading, its failures, "nothing here" and "Load more". */
export function PagedList({ its, route, what, next, empty, children }: PagedListProps) {
  const { pages, items, loadMore } = its;
  if (pages.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <p role="status" className="sr-only">
          Loading {what.charAt(0).toLowerCase()}
          {what.slice(1)}
        </p>
        {['a', 'b', 'c'].map((key) => (
          <Skeleton key={key} className="h-20 w-full" />
        ))}
      </div>
    );
  }
  return (
    <>
      {pages.isFetchNextPageError ? null : <ReadProblem page={pages} route={route} what={what} />}
      {pages.isLoadingError ? null : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-foreground-muted">
          {empty}
        </p>
      ) : (
        children
      )}
      <NextPageProblem pages={pages} route={route} what={next} />
      {pages.hasNextPage && !pages.isFetchNextPageError ? (
        <Button
          variant="secondary"
          className="self-center"
          isPending={pages.isFetchingNextPage}
          onPress={loadMore}
        >
          Load more
        </Button>
      ) : null}
    </>
  );
}
