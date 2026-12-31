import { isReadAgain, useFocusAfterChange } from '@beautinique/frontend-areas';
import { useInfiniteQuery, type InfiniteData, type QueryKey } from '@tanstack/react-query';
import { useRef } from 'react';

interface Page<Item> {
  items: Item[];
  next: string | null;
}

/** A list that comes a page at a time, with where the keyboard goes when "Load more" is gone. */
export function usePages<Item>(
  queryKey: QueryKey,
  read: (
    cursor: { cursor?: string },
    options: { signal: AbortSignal; background: boolean },
  ) => Promise<Page<Item>>,
) {
  const list = useRef<HTMLUListElement>(null);
  const pages = useInfiniteQuery<
    Page<Item>,
    Error,
    InfiniteData<Page<Item>>,
    QueryKey,
    string | null
  >({
    // Its own key: a plain query of the same route keeps a page, not a list of pages.
    queryKey: [...queryKey, 'pages'],
    queryFn: (context) =>
      read(context.pageParam === null ? {} : { cursor: context.pageParam }, {
        signal: context.signal,
        background: isReadAgain(context),
      }),
    initialPageParam: null,
    getNextPageParam: (last) => last.next,
    // Whoever comes back to a list comes for what waits now.
    refetchOnMount: 'always',
  });
  const focusAfterChange = useFocusAfterChange(pages.data);
  const items = pages.data?.pages.flatMap((page) => page.items) ?? [];
  return {
    pages,
    items,
    list,
    loadMore: () => {
      // With the last page the button goes: on to the first row that came.
      focusAfterChange(() =>
        list.current?.children[items.length]?.querySelector<HTMLElement>('a, button'),
      );
      void pages.fetchNextPage();
    },
  };
}
