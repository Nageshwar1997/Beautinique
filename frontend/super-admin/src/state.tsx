import { toUiError } from '@beautinique/frontend-api-client';
import {
  Card,
  Choices,
  ErrorState,
  NotFoundState,
  ReadProblem,
} from '@beautinique/frontend-app-shell';
import {
  ChooseAnotherState,
  ClosingNote,
  LiveBadge,
  PlaceHeader,
  PlaceLoading,
  PlacePage,
  Readiness,
  SwitchBadge,
  districtHref,
  formatCount,
  gapLines,
  lastChange,
  ofWords,
  stateHref,
  switchAct,
} from '@beautinique/frontend-areas';
import { useDashboardSession } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import { Link } from '@beautinique/frontend-components';
import { DataTable, type DataColumn } from '@beautinique/frontend-data-table';
import { inviteHref } from '@beautinique/frontend-staff';
import {
  identityPermissions,
  type DistrictArea,
  type RouteOutput,
  type StateArea,
} from '@beautinique/shared-contracts';
import { useIsFetching, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useLocation } from 'react-router';

import type { SuperAdminClient } from './client.ts';
import { EscalationsTab } from './escalations.tsx';
import { Lacks } from './lacks.tsx';
import { LegalTab } from './legal.tsx';
import { byPlace, PlaceStaff } from './place-staff.tsx';
import { useSuperAdminClient } from './super-admin.tsx';

// A state's page (D-541 rule 7), for whoever answers for a whole one: its switch, which only the
// Master turns, its districts by how far they are with their Super Admins, what of its staff is to be
// put right (D-547 rule 3), and its legal checklist. A district is made ready on its own page. The
// address keeps the tab and the filter, so a link opens the same list.

/** How far a district is: on (or closing), something of it is in, or nothing yet. */
export type DistrictStage = 'on' | 'ready' | 'none';

export function stageOf(district: DistrictArea): DistrictStage {
  const { on, closing, changedAt } = district.switch;
  if (on || closing !== null) return 'on';
  const begun =
    district.warehouse || district.hubs > 0 || district.subDistrictsOn > 0 || changedAt !== null;
  return begun ? 'ready' : 'none';
}

const STAGES = [
  { id: 'on', label: 'On', empty: 'No district is on yet.' },
  { id: 'ready', label: 'Getting ready', empty: 'No district is getting ready.' },
  { id: 'none', label: 'Not started', empty: 'Every district is on or getting ready.' },
] as const;

const peopleWords = (count: number) =>
  count === 0 ? 'No one' : count === 1 ? '1 person' : `${formatCount(count)} people`;

function StateCard({ state }: { state: StateArea }) {
  return (
    <Card
      title="Switch"
      index={0}
      headingLevel={2}
      aside={
        <span className="flex gap-1.5">
          <SwitchBadge its={state.switch} />
          <LiveBadge live={state.live} />
        </span>
      }
    >
      {switchAct(state.switch) === 'keep' ? (
        <ClosingNote closing={state.switch.closing} open={state.open} canKeep={false} />
      ) : (
        <Readiness
          lacks={gapLines(state)}
          isOn={state.switch.on}
          ready={
            state.live
              ? 'Its districts that are on take orders, in their sub-districts that are on.'
              : 'A district of it is on: the state can be turned on.'
          }
        />
      )}
      <p className="text-sm text-foreground-muted">
        The Master turns a state on or off, in the Master app.
      </p>
    </Card>
  );
}

type StateStaff = RouteOutput<SuperAdminClient['stateStaff']['route']>;

function Districts({
  state,
  districts,
  show,
  staff,
}: {
  state: StateArea;
  districts: readonly DistrictArea[];
  show: DistrictStage | null;
  /** Who answers for the districts; `null` for a person who does not see the staff. */
  staff: UseQueryResult<StateStaff> | null;
}) {
  const client = useSuperAdminClient();
  const canAppoint = useCan(identityPermissions.staffAppoint.name);
  const superAdmins = byPlace(staff?.data?.superAdmins);
  const self = useDashboardSession().session.accountId;
  const base = stateHref(state.code);
  const counts: Record<DistrictStage, number> = { on: 0, ready: 0, none: 0 };
  for (const district of districts) counts[stageOf(district)] += 1;
  const closing = districts.filter((district) => district.switch.closing !== null).length;
  const columns: DataColumn<DistrictArea>[] = [
    {
      id: 'name',
      header: 'District',
      isRowHeader: true,
      cell: (district) => <Link href={districtHref(district.code)}>{district.name}</Link>,
    },
    {
      id: 'switch',
      header: 'Switch',
      cell: (district) => (
        <span className="flex flex-wrap gap-1.5">
          <SwitchBadge its={district.switch} />
          <LiveBadge live={district.live} />
        </span>
      ),
    },
    ...(staff === null
      ? []
      : [
          {
            id: 'super-admins',
            header: 'Super Admins',
            cell: (district: DistrictArea) => (
              <PlaceStaff
                role="superAdmin"
                place={district.name}
                page={staff}
                people={
                  superAdmins === undefined ? undefined : (superAdmins.get(district.code) ?? [])
                }
                isOn={district.switch.on}
                inviteHref={
                  canAppoint && !district.gaps.includes('retired')
                    ? inviteHref('superAdmin', { state: state.code, district: district.code })
                    : null
                }
              />
            ),
          },
        ]),
    {
      id: 'sub-districts',
      header: 'Sub-districts on',
      className: 'min-w-32 tabular-nums',
      cell: (district) => ofWords(district.subDistrictsOn, district.subDistricts),
    },
    {
      id: 'lacks',
      header: 'Still needs',
      // On a tablet the table scrolls inside its box, rather than break these words letter by letter.
      className: 'min-w-44',
      cell: (district) => <Lacks its={district} isOn={district.switch.on} />,
    },
    {
      id: 'waiting',
      header: 'Waiting',
      className: 'tabular-nums whitespace-nowrap',
      cell: (district) => peopleWords(district.waiting),
    },
    {
      id: 'changed',
      header: 'Last change',
      className: 'min-w-28',
      cell: (district) => lastChange(district.switch, self),
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-foreground-muted">
          {ofWords(state.districtsOn, state.districts)} districts on
          {closing === 0 ? '' : `, ${String(closing)} closing`}.
        </p>
        <Choices
          label="Show"
          countLabel="districts"
          items={[
            { id: 'all', label: 'All', href: base, active: show === null },
            ...STAGES.map(({ id, label }) => ({
              id,
              label,
              href: `${base}?show=${id}`,
              active: show === id,
              count: counts[id],
            })),
          ]}
        />
      </div>
      {staff === null ? null : (
        <ReadProblem page={staff} route={client.stateStaff.route} what="Who answers for them" />
      )}
      <DataTable
        label="Districts"
        columns={columns}
        rows={show === null ? districts : districts.filter((one) => stageOf(one) === show)}
        rowKey={(district) => String(district.code)}
        rowLabel={(district) => district.name}
        empty={STAGES.find(({ id }) => id === show)?.empty ?? 'This state has no district.'}
      />
    </div>
  );
}

function StateView({ code }: { code: string }) {
  const client = useSuperAdminClient();
  const search = new URLSearchParams(useLocation().search);
  const page = useQuery(client.areaState.query({ params: { stateCode: code } }));
  const canSeeStaff = useCan(identityPermissions.staffRead.name);
  const staff = useQuery({
    ...client.stateStaff.query({ params: { stateCode: code } }),
    enabled: canSeeStaff,
  });
  const fetching =
    useIsFetching({ queryKey: client.areaState.routeKey }) +
      useIsFetching({ queryKey: client.stateStaff.routeKey }) +
      useIsFetching({ queryKey: client.legal.routeKey }) >
    0;
  if (page.isPending) return <PlaceLoading label="Loading the state" />;
  if (page.isError) {
    const failure = toUiError(page.error, client.areaState.route);
    // A place out of the person's areas says no more than one that is not there (DS-6.6).
    if (failure.kind === 'not-found') return <NotFoundState />;
    if (page.isLoadingError) {
      return <ErrorState error={failure} onRetry={() => void page.refetch()} headingLevel={1} />;
    }
  }
  const { state, districts } = page.data;
  const base = stateHref(state.code);
  const views = [
    { id: 'districts', label: 'Districts', href: base },
    ...(canSeeStaff
      ? [
          {
            id: 'escalations',
            label: 'Escalations',
            href: `${base}?view=escalations`,
            count: staff.data?.escalations.length ?? 0,
          },
        ]
      : []),
    { id: 'legal', label: 'Legal checklist', href: `${base}?view=legal` },
  ];
  const view = views.find(({ id }) => id === search.get('view')) ?? views[0];
  const show = STAGES.find(({ id }) => id === search.get('show'))?.id ?? null;
  return (
    <>
      <PlaceHeader
        name={state.name}
        isFetching={fetching}
        refreshAlso={[client.legal.routeKey, client.stateStaff.routeKey]}
      >
        <span>India</span>
        <ChooseAnotherState />
      </PlaceHeader>
      <ReadProblem page={page} route={client.areaState.route} what="This state" />
      <StateCard state={state} />
      <Choices
        label="Lists"
        countLabel="to put right"
        items={views.map((each) => ({ ...each, active: each === view }))}
      />
      <section aria-labelledby="state-view" className="flex flex-col gap-4">
        <h2 id="state-view" className="sr-only">
          {view?.label}
        </h2>
        {view?.id === 'legal' ? (
          <LegalTab code={code} />
        ) : view?.id === 'escalations' ? (
          <EscalationsTab stateCode={state.code} page={staff} />
        ) : (
          <Districts
            state={state}
            districts={districts}
            show={show}
            staff={canSeeStaff ? staff : null}
          />
        )}
      </section>
    </>
  );
}

/** The page of one state, by its LGD code. */
export function StatePage() {
  return <PlacePage>{(code) => <StateView key={code} code={code} />}</PlacePage>;
}
