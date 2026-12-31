import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { Badge, Link, Skeleton } from '@beautinique/frontend-components';
import { ChevronRightIcon } from '@beautinique/frontend-icons';
import { Detail, Details, reasonWords } from '@beautinique/frontend-sellers';
import type { SellerStore, StoreState, StoreStateStatus } from '@beautinique/shared-contracts';

import { dayOf } from '../onboarding/application.tsx';
import { useSellerClient } from '../seller.tsx';
import { STATE_WORDS, STORE_CONTACTS_PATH, statePath, useNewRights, useStore } from './store.ts';

// The store on Home (D-553 rules 7 and 10): what was approved, and the states that can be added.

function StoreCard({ store }: { store: SellerStore }) {
  const { business, brands, approvedAt, states } = store;
  return (
    <Card title="Your store" index={1} headingLevel={2}>
      <Details>
        <Detail label="Business">{business}</Detail>
        <Detail label={brands.length === 1 ? 'Brand' : 'Brands'}>
          {brands.map(({ name }) => name).join(', ')}
        </Detail>
        <Detail label="Approved on">{dayOf(approvedAt)}</Detail>
        {states
          .filter(({ status }) => status === 'approved')
          .map(({ stateCode, name, gstin }) => (
            <Detail key={stateCode} label={`GSTIN of ${name}`}>
              {gstin}
            </Detail>
          ))}
      </Details>
    </Card>
  );
}

const aboutOf = ({ status, rejection }: StoreState): string => {
  switch (status as Exclude<StoreStateStatus, 'approved'>) {
    case 'toDo':
      return 'Add its GSTIN and certificate.';
    case 'submitted':
      return 'They check it, and the answer comes here.';
    case 'rejected':
      return rejection === null ? 'Put it right and send it again.' : reasonWords(rejection.reason);
  }
};

function MoreStatesCard({ states }: { states: readonly StoreState[] }) {
  return (
    <Card title="Sell from more states" index={3} headingLevel={2}>
      <p className="text-foreground-muted">
        We have a warehouse open there. You can add a state whenever you like, or leave it: nothing
        ends.
      </p>
      <ul className="-mx-3 flex flex-col gap-1">
        {states.map((state) => {
          const { label, tone } = STATE_WORDS[state.status];
          return (
            <li key={state.stateCode}>
              <Link
                href={statePath(state.stateCode)}
                variant="quiet"
                className="group flex min-h-11 w-full items-center gap-4 rounded-lg p-3 no-underline transition-colors duration-base hover:bg-surface-muted"
              >
                <span className="flex min-w-0 grow flex-col gap-1">
                  <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <span className="font-medium text-foreground">{state.name}</span>
                    <Badge tone={tone} dot className="shrink-0">
                      {label}
                    </Badge>
                  </span>
                  <span className="text-sm text-foreground-muted">{aboutOf(state)}</span>
                </span>
                <ChevronRightIcon
                  size={20}
                  className="shrink-0 text-foreground-muted transition-transform duration-base group-hover:translate-x-1"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Who customers reach: the one part of the store that its owner changes alone (D-554 rule 1). */
const ContactsCard = () => (
  <Card title="Who customers reach" index={2} headingLevel={2}>
    <p className="text-foreground-muted">
      Customer care and your grievance officer, shown with every product. You can change them
      whenever you like, and it works at once.
    </p>
    <Link href={STORE_CONTACTS_PATH} className="self-start">
      See or change the contacts
    </Link>
  </Card>
);

/** The store of whoever is signed in: only its Account Owner has something to do there (D-554). */
export function StoreOnHome({ isOwner }: { isOwner: boolean }) {
  const client = useSellerClient();
  const { page, isOpening } = useStore();
  useNewRights(isOwner && page.data !== undefined);
  if (page.isPending) {
    return (
      <div aria-busy="true">
        <p role="status" className="sr-only">
          Loading your store
        </p>
        <Skeleton shape="block" className="h-48 w-full" />
      </div>
    );
  }
  if (isOpening) {
    return (
      <Card title="Your store" index={1} headingLevel={2}>
        <p role="status" className="text-foreground-muted">
          It is being opened. It comes here in a moment.
        </p>
      </Card>
    );
  }
  const more = isOwner
    ? (page.data?.states.filter(({ status }) => status !== 'approved') ?? [])
    : [];
  return (
    <>
      <ReadProblem page={page} route={client.store.route} what="Your store" />
      {page.data === undefined ? null : <StoreCard store={page.data} />}
      {isOwner && page.data !== undefined ? <ContactsCard /> : null}
      {more.length === 0 ? null : <MoreStatesCard states={more} />}
    </>
  );
}
