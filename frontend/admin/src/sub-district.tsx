import { toUiError } from '@beautinique/frontend-api-client';
import { Choices, ErrorState, NotFoundState } from '@beautinique/frontend-app-shell';
import { IconButton, Link, Skeleton } from '@beautinique/frontend-components';
import { RefreshIcon } from '@beautinique/frontend-icons';
import type { PlaceRef } from '@beautinique/shared-contracts';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { useLocation, useParams } from 'react-router';

import { useAdminClient } from './admin.tsx';
import { useAreaRefresh } from './area-parts.tsx';
import { HubCard } from './hub.tsx';
import { PincodesTab, UnmappedTab } from './pincodes.tsx';

// A sub-district's page (D-534 rule 2): its hub on top, then its pincodes and its state's pincodes
// with no sub-district. The address keeps the tab and the filter, so a link opens the same list.

const LGD_CODE = /^\d{1,9}$/;

/** Back to the choice, only for a person with more than one sub-district (D-534 rule 1). */
function ChooseAnother({ state, district }: { state: PlaceRef; district: PlaceRef }) {
  const client = useAdminClient();
  const mine = useQuery(client.myAreas.query());
  if (mine.data === undefined) return null;
  const { wide, subDistricts } = mine.data;
  if (!wide && subDistricts.length < 2) return null;
  const href = wide ? `/?state=${String(state.code)}&district=${String(district.code)}` : '/';
  return (
    <Link href={href} aria-label="Change the sub-district">
      Change
    </Link>
  );
}

function PageLoading() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <p role="status" className="sr-only">
        Loading the sub-district
      </p>
      <Skeleton shape="block" className="h-10 w-56" />
      <Skeleton shape="block" className="h-64 w-full" />
      <Skeleton shape="block" className="h-96 w-full" />
    </div>
  );
}

function SubDistrictView({ code }: { code: string }) {
  const client = useAdminClient();
  const refresh = useAreaRefresh();
  const search = new URLSearchParams(useLocation().search);
  const page = useQuery(client.area.query({ params: { subDistrictCode: code } }));
  const fetching =
    useIsFetching({ queryKey: client.area.routeKey }) +
      useIsFetching({ queryKey: client.areaPincodes.routeKey }) +
      useIsFetching({ queryKey: client.areaUnmapped.routeKey }) >
    0;
  if (page.isPending) return <PageLoading />;
  if (page.isError) {
    const failure = toUiError(page.error, client.area.route);
    // A place out of the person's areas says no more than one that is not there (DS-6.6).
    if (failure.kind === 'not-found') return <NotFoundState />;
    return <ErrorState error={failure} onRetry={() => void page.refetch()} headingLevel={1} />;
  }
  const { subDistrict, district, state, hub } = page.data;
  const base = `/sub-districts/${code}`;
  const lookHref = `${base}?show=look`;
  const view = search.get('view') === 'no-mapping' ? 'no-mapping' : 'pincodes';
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
            {subDistrict.name}
          </h1>
          <p className="flex flex-wrap items-center gap-x-3 text-foreground-muted">
            <span>
              {district.name}, {state.name}
            </span>
            <ChooseAnother state={state} district={district} />
          </p>
        </div>
        <IconButton
          variant="ghost"
          label="Refresh"
          icon={<RefreshIcon size={20} />}
          isPending={fetching}
          onPress={() => void refresh()}
        />
      </header>
      <HubCard area={subDistrict} hub={hub} lookHref={lookHref} />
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

/** The page of one sub-district, by its LGD code. */
export function SubDistrictPage() {
  const { code = '' } = useParams();
  if (!LGD_CODE.test(code)) return <NotFoundState />;
  return (
    <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
      <SubDistrictView key={code} code={code} />
    </div>
  );
}
