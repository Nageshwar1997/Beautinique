import { ReadProblem } from '@beautinique/frontend-app-shell';
import { NextPageProblem, isReadAgain, useFocusAfterChange } from '@beautinique/frontend-areas';
import { Button, Skeleton } from '@beautinique/frontend-components';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import type { BoxRoutes, InboxItem } from './client.ts';
import { ItemSheet } from './item-sheet.tsx';
import { InboxRow } from './row.tsx';
import { useUnread } from './unread.ts';

export interface BoxListProps {
  routes: BoxRoutes;
  /** What is read, inside a sentence: "the Ops box". */
  name: string;
  /** What its rows are, inside a sentence: "alerts". */
  rows: string;
  /** What the list says with nothing in it. */
  empty: string;
  /** Only the alerts not put right yet: for the owner's alert boxes, whose routes take it. */
  open?: boolean;
}

/** An inbox's items, the newest first. A row opens its detail, and is read from then on. */
export function BoxList({ routes, name, rows, empty, open = false }: BoxListProps) {
  const queryClient = useQueryClient();
  // The opened item as the list last had it: it stays while the sheet leaves, and when it is on the
  // list no more.
  const [shown, setShown] = useState<InboxItem | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const filter = open ? { state: 'open' as const } : {};
  const pages = useInfiniteQuery({
    // Its own key: a plain query of the same route keeps a page, not a list of pages.
    queryKey: [...routes.list.key({ query: filter }), 'pages'],
    queryFn: (context) =>
      routes.list(
        {
          query: {
            ...filter,
            ...(context.pageParam === null ? {} : { cursor: context.pageParam }),
          },
        },
        {
          signal: context.signal,
          background: isReadAgain(context),
        },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    // Whoever comes back to it comes for what is new, which the bell may have counted meanwhile.
    refetchOnMount: 'always',
  });
  const list = useRef<HTMLUListElement>(null);
  const focusAfterChange = useFocusAfterChange(pages.data);
  const read = useMutation({
    ...routes.read.mutation(),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: routes.unread.routeKey }),
        queryClient.invalidateQueries({ queryKey: routes.list.routeKey }),
      ]),
  });

  // What the bell counts more of is on the page too, while it is open; the bell alone asks.
  const unread = useUnread(routes.unread, { enabled: false }).data?.unread;
  const counted = useRef(unread);
  const listKey = routes.list.routeKey;
  useEffect(() => {
    const before = counted.current;
    counted.current = unread;
    if (unread === undefined || before === undefined || unread <= before) return;
    void queryClient.invalidateQueries({ queryKey: listKey });
  }, [unread, listKey, queryClient]);

  if (pages.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <p role="status" className="sr-only">
          Loading {name}
        </p>
        {['a', 'b', 'c'].map((key) => (
          <Skeleton key={key} className="h-14 w-full" />
        ))}
      </div>
    );
  }
  // A next page that failed is said at its button (NextPageProblem), not here.
  const problem = pages.isFetchNextPageError ? null : (
    <ReadProblem
      page={pages}
      route={routes.list.route}
      what={`${name.charAt(0).toUpperCase()}${name.slice(1)}`}
    />
  );
  if (pages.isLoadingError) return problem;
  const items = pages.data.pages.flatMap((page) => page.items);
  const listed = items.find((one) => one.id === shown?.id);
  if (listed !== undefined && listed !== shown) setShown(listed);
  // Of the open ones alone, an alert that is gone from where it was is put right. One further down
  // than what is loaded may only have been pushed there by newer ones.
  const last = items.at(-1);
  const isGone =
    open &&
    shown !== null &&
    listed === undefined &&
    (!pages.hasNextPage || (last !== undefined && last.id < shown.id));
  return (
    <>
      {problem}
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-foreground-muted">
          {empty}
        </p>
      ) : (
        <ul
          ref={list}
          className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface shadow-sm"
        >
          {items.map((item, index) => (
            <InboxRow
              key={item.id}
              item={item}
              index={index % 50}
              onOpen={(opened) => {
                setShown(opened);
                setSheetOpen(true);
                if (!opened.read) read.mutate({ params: { id: opened.id } });
              }}
            />
          ))}
        </ul>
      )}
      <NextPageProblem pages={pages} route={routes.list.route} what={`The next ${rows}`} />
      {pages.hasNextPage ? (
        <Button
          variant="secondary"
          className="self-center"
          isPending={pages.isFetchingNextPage}
          onPress={() => {
            // With the last page the button goes: on to the first row that came.
            focusAfterChange(() => list.current?.children[items.length]?.querySelector('button'));
            void pages.fetchNextPage();
          }}
        >
          Load more
        </Button>
      ) : null}
      <ItemSheet
        item={shown}
        isGone={isGone}
        isOpen={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
        }}
      />
    </>
  );
}
