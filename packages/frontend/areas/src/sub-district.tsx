import { toUiError } from '@beautinique/frontend-api-client';
import { Choices, ErrorState, NotFoundState, ReadProblem } from '@beautinique/frontend-app-shell';
import { IconButton, Link, Skeleton } from '@beautinique/frontend-components';
import { RefreshIcon } from '@beautinique/frontend-icons';
import type { PlaceRef } from '@beautinique/shared-contracts';
import { useIsFetching, useQuery, type QueryKey } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useLocation, useParams } from 'react-router';

import { ChooseAnother, subDistrictHref } from './choose.tsx';
import { DeliveryCard } from './delivery-card.tsx';
import { HubCard } from './hub.tsx';
import { PincodesTab, UnmappedTab } from './pincodes.tsx';
import { useAreaRefresh, useAreasClient } from './provider.tsx';

// A sub-district's page (D-534 rule 2): its hub on top, how it is delivered to (D-538 rule 1), then
// its pincodes and its state's pincodes with no sub-district. The address keeps the tab and the filter, so a link opens the same list.
// Admin's app and Super Admin's have the same page (D-537 rule 3).

const LGD_CODE = /^\d{1,9}$/;

/** The page's shapes while a place loads. */
export function PlaceLoading({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <p role="status" className="sr-only">
        {label}
      </p>
      <Skeleton shape="block" className="h-10 w-56" />
      <Skeleton shape="block" className="h-64 w-full" />
      <Skeleton shape="block" className="h-96 w-full" />
    </div>
  );
}

/** The top of a place's page: its name, where it is, and "Refresh". */
export function PlaceHeader({
  name,
  isFetching,
  refreshAlso,
  children,
}: {
  name: string;
  isFetching: boolean;
  /** The query keys of the app's own parts of the page, which "Refresh" reads again too. */
  refreshAlso?: readonly QueryKey[];
  /** Where it is, and the way to another. */
  children: ReactNode;
}) {
  const refresh = useAreaRefresh(refreshAlso);
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          {name}
        </h1>
        <p className="flex flex-wrap items-center gap-x-3 text-foreground-muted">{children}</p>
      </div>
      <IconButton
        variant="ghost"
        label="Refresh"
        icon={<RefreshIcon size={20} />}
        isPending={isFetching}
        onPress={() => void refresh()}
      />
    </header>
  );
}

/** A place by the code in its address: "Not found" for one that is no code, asking nothing. */
export function PlacePage({ children }: { children: (code: string) => ReactNode }) {
  const { code = '' } = useParams();
  if (!LGD_CODE.test(code)) return <NotFoundState />;
  return (
    <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
      {children(code)}
    </div>
  );
}

function Where({
  district,
  state,
  districtHref,
}: {
  district: PlaceRef;
  state: PlaceRef;
  districtHref: SubDistrictPageProps['districtHref'];
}) {
  if (districtHref !== undefined) {
    return (
      <span>
        <Link href={districtHref(district.code)}>{district.name}</Link>, {state.name}
      </span>
    );
  }
  return (
    <>
      <span>
        {district.name}, {state.name}
      </span>
      <ChooseAnother level="subDistrict" stateCode={state.code} districtCode={district.code} />
    </>
  );
}

function SubDistrictView({ code, districtHref }: { code: string } & SubDistrictPageProps) {
  const client = useAreasClient();
  const search = new URLSearchParams(useLocation().search);
  const page = useQuery(client.area.query({ params: { subDistrictCode: code } }));
  const delivery = useQuery(
    client.deliverySubDistrict.query({ params: { subDistrictCode: code } }),
  );
  const fetching =
    useIsFetching({ queryKey: client.area.routeKey }) +
      useIsFetching({ queryKey: client.deliverySubDistrict.routeKey }) +
      useIsFetching({ queryKey: client.areaPincodes.routeKey }) +
      useIsFetching({ queryKey: client.areaUnmapped.routeKey }) >
    0;
  if (page.isPending) return <PlaceLoading label="Loading the sub-district" />;
  if (page.isError) {
    const failure = toUiError(page.error, client.area.route);
    // A place out of the person's areas says no more than one that is not there (DS-6.6).
    if (failure.kind === 'not-found') return <NotFoundState />;
    if (page.isLoadingError) {
      return <ErrorState error={failure} onRetry={() => void page.refetch()} headingLevel={1} />;
    }
  }
  const { subDistrict, district, state, hub } = page.data;
  const base = subDistrictHref(subDistrict.code);
  const lookHref = `${base}?show=look`;
  const view = search.get('view') === 'no-mapping' ? 'no-mapping' : 'pincodes';
  return (
    <>
      <PlaceHeader name={subDistrict.name} isFetching={fetching}>
        <Where district={district} state={state} districtHref={districtHref} />
      </PlaceHeader>
      <ReadProblem page={page} route={client.area.route} what="This sub-district" />
      <HubCard area={subDistrict} hub={hub} district={district} state={state} lookHref={lookHref} />
      <DeliveryCard page={delivery} route={client.deliverySubDistrict.route} index={1} />
      <Choices
        label="Lists"
        items={[
          { id: 'pincodes', label: 'Pincodes', href: base, active: view === 'pincodes' },
          {
            id: 'no-mapping',
            label: 'No mapping',
            href: `${base}?view=no-mapping`,
            active: view === 'no-mapping',
          },
        ]}
      />
      <section aria-labelledby="sub-district-view" className="flex flex-col gap-4">
        <h2 id="sub-district-view" className="sr-only">
          {view === 'pincodes' ? 'Pincodes' : 'No mapping'}
        </h2>
        {view === 'pincodes' ? (
          <PincodesTab
            area={subDistrict}
            show={search.get('show') === 'look' ? 'look' : 'all'}
            hrefs={{ all: base, look: lookHref }}
          />
        ) : (
          <UnmappedTab area={subDistrict} state={state} />
        )}
      </section>
    </>
  );
}

export interface SubDistrictPageProps {
  /**
   * The address of a district's page, in an app that has one: the page then leads up to its
   * district. Without it, "Change" goes back to the choice of a sub-district.
   */
  districtHref?: ((code: number) => string) | undefined;
}

/** The page of one sub-district, by its LGD code: for the route `/sub-districts/:code`. */
export function SubDistrictPage({ districtHref }: SubDistrictPageProps) {
  return (
    <PlacePage>
      {(code) => <SubDistrictView key={code} code={code} districtHref={districtHref} />}
    </PlacePage>
  );
}
