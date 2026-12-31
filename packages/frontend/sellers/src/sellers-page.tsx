import { Choices } from '@beautinique/frontend-app-shell';
import { IconButton } from '@beautinique/frontend-components';
import { RefreshIcon } from '@beautinique/frontend-icons';
import { useIsFetching } from '@tanstack/react-query';
import { useRef } from 'react';
import { useLocation } from 'react-router';

import { SELLERS_VIEWS, viewHref, type SellersView } from './address.ts';
import { useSellerCounts } from './counts.tsx';
import { NewStatesTab } from './new-states.tsx';
import { useReadSellersAgain, useSellers } from './provider.tsx';
import { QueueTab } from './queue.tsx';

const LABELS: Readonly<Record<SellersView, string>> = Object.freeze({
  toCheck: 'To check',
  appeals: 'Appeals',
  sentBack: 'Sent back',
  approved: 'Approved',
  states: 'New states',
});

export interface SellersPageProps {
  /** A line under the title: what the person does here in this app. */
  about: string;
}

/** The Sellers page (D-553 rule 5): the applications to sell and the new states, a tab each. */
export function SellersPage({ about }: SellersPageProps) {
  const { client } = useSellers();
  const counts = useSellerCounts();
  const readAgain = useReadSellersAgain();
  const asked = new URLSearchParams(useLocation().search).get('view');
  const view = SELLERS_VIEWS.find((each) => each === asked) ?? 'toCheck';
  const part = useRef<HTMLElement>(null);
  const shown = view === 'states' ? client.storeStateQueue : client.sellerQueue;
  const isFetching = useIsFetching({ queryKey: shown.routeKey }) > 0;
  const waiting: Partial<Record<SellersView, number>> = counts ?? {};
  return (
    <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Sellers
        </h1>
        <p className="text-foreground-muted">{about}</p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choices
          label="Sellers"
          countLabel="waiting"
          items={SELLERS_VIEWS.map((each) => ({
            id: each,
            label: LABELS[each],
            href: viewHref(each),
            active: each === view,
            count: waiting[each] ?? 0,
          }))}
        />
        <IconButton
          variant="ghost"
          label="Refresh"
          icon={<RefreshIcon size={20} />}
          isPending={isFetching}
          onPress={() => void readAgain()}
        />
      </div>
      <section
        ref={part}
        aria-labelledby="sellers-view"
        tabIndex={-1}
        className="flex flex-col gap-4 rounded-xl focus-visible:focus-ring"
      >
        <h2 id="sellers-view" className="sr-only">
          {LABELS[view]}
        </h2>
        {view === 'states' ? <NewStatesTab part={part} /> : <QueueTab key={view} list={view} />}
      </section>
    </div>
  );
}
