import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import {
  isReadAgain,
  momentWords,
  NextPageProblem,
  useFocusAfterChange,
} from '@beautinique/frontend-areas';
import { Badge, Button, Skeleton } from '@beautinique/frontend-components';
import { FindPeople, nameOf } from '@beautinique/frontend-staff';
import { STORE_ROLE_NAMES } from '@beautinique/shared-contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';

import type { MasterClient } from './client.ts';
import { useMasterClient } from './master.tsx';
import { useAuthenticatorReset } from './reset-authenticator.tsx';

// The sellers' accounts (D-551 rule 5), a tab of Master's Staff page: found by name or email, for a
// seller who lost the authenticator and the recovery codes both. They made these accounts by
// themselves, or came to the staff of a store by an invite of its owner (D-554), so there is nothing
// here to invite or to take away.

const CAUTION = 'Be sure that it is them first: whoever has the token gets the account.';

type SellerAccount = Awaited<ReturnType<MasterClient['sellers']>>['sellers'][number];

function SellerCard({
  seller,
  index,
  reset,
}: {
  seller: SellerAccount;
  index: number;
  reset: ReactNode;
}) {
  const { name, email, joinedAt, storeRole, authenticator } = seller;
  const isStoreStaff = storeRole !== undefined && storeRole !== null;
  return (
    <Card
      title={nameOf(seller)}
      index={Math.min(index % 20, 12)}
      aside={isStoreStaff ? <Badge tone="neutral">{STORE_ROLE_NAMES[storeRole]}</Badge> : null}
    >
      <p className="text-sm wrap-anywhere text-foreground-muted">
        {name === null ? '' : `${email}. `}Joined {momentWords(joinedAt)}.
        {isStoreStaff ? ' On the staff of a store, by an invite of its Account Owner.' : ''}
      </p>
      {/* A server of before the stores' staff does not say, and then everyone has one. */}
      {authenticator === false ? (
        <p className="border-t border-border pt-4 text-sm text-foreground-muted">
          No authenticator app, so there is nothing to reset.
        </p>
      ) : (
        <div className="border-t border-border pt-4">{reset}</div>
      )}
    </Card>
  );
}

export function SellersTab() {
  const client = useMasterClient();
  const [find, setFind] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const reset = useAuthenticatorReset({ app: 'the Seller app', caution: CAUTION });
  const filter = find === '' ? {} : { find };
  const pages = useInfiniteQuery({
    // Its own key: a plain query of the same route keeps a page, not a list of pages.
    queryKey: [...client.sellers.key({ query: filter }), 'pages'],
    queryFn: (context) =>
      client.sellers(
        {
          query: {
            ...filter,
            ...(context.pageParam === null ? {} : { cursor: context.pageParam }),
          },
        },
        { signal: context.signal, background: isReadAgain(context) },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
  });
  const focusAfterChange = useFocusAfterChange(pages.data);
  const sellers = pages.data?.pages.flatMap((page) => page.sellers) ?? [];
  return (
    <div className="flex flex-col gap-4">
      <FindPeople find={find} onFind={setFind} label="Find a seller" />
      {pages.isFetchNextPageError ? null : (
        <ReadProblem page={pages} route={client.sellers.route} what="The sellers" />
      )}
      {pages.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          <p role="status" className="sr-only">
            Loading the sellers
          </p>
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      ) : pages.data === undefined ? null : sellers.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-foreground-muted">
          {find === ''
            ? 'No sellers yet. They make their own account in the Seller app, once their email is on the allowlist.'
            : 'No seller has that name or email.'}
        </p>
      ) : (
        <div ref={list} className="grid items-start gap-4 lg:grid-cols-2">
          {sellers.map((seller, index) => (
            <div
              key={seller.accountId}
              tabIndex={-1}
              className="rounded-xl focus:outline-none focus-visible:focus-ring"
            >
              <SellerCard seller={seller} index={index} reset={reset.button(seller)} />
            </div>
          ))}
        </div>
      )}
      {pages.isFetchNextPageError ? (
        <NextPageProblem pages={pages} route={client.sellers.route} what="The next sellers" />
      ) : pages.hasNextPage ? (
        <Button
          variant="secondary"
          className="self-center"
          isPending={pages.isFetchingNextPage}
          onPress={() => {
            // With the last page the button goes: on to the first seller that came.
            focusAfterChange(() => {
              const came = list.current?.children[sellers.length] as HTMLElement | undefined;
              return came?.querySelector('button') ?? came;
            });
            void pages.fetchNextPage();
          }}
        >
          Load more
        </Button>
      ) : null}
      {reset.dialogs}
    </div>
  );
}
