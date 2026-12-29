import { toUiError } from '@beautinique/frontend-api-client';
import {
  Card,
  Choices,
  ErrorState,
  NotFoundState,
  ReadProblem,
} from '@beautinique/frontend-app-shell';
import {
  ArchiveSite,
  ChooseAnother,
  ClosingNote,
  DeliveryCard,
  LiveBadge,
  PlaceHeader,
  PlaceLoading,
  PlacePage,
  Readiness,
  SWITCH_WORDS,
  SiteForm,
  SiteRecord,
  SwitchBadge,
  SwitchDialog,
  districtHref,
  gapLines,
  lastChange,
  ofWords,
  subDistrictHref,
  switchAct,
  switchedWords,
  useAreaRefresh,
  type SwitchChange,
} from '@beautinique/frontend-areas';
import { useDashboardAuth, useDashboardSession, useStepUp } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import { Button, Link, Sheet } from '@beautinique/frontend-components';
import { DataTable, type DataColumn } from '@beautinique/frontend-data-table';
import { inviteHref, useGivenRoles } from '@beautinique/frontend-staff';
import {
  WAREHOUSE_STAFF_ROLES,
  identityPermissions,
  logisticsPermissions,
  type DistrictArea,
  type DistrictState,
  type RouteOutput,
  type SubDistrictArea,
  type Warehouse,
} from '@beautinique/shared-contracts';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useLocation } from 'react-router';

import { Lacks } from './lacks.tsx';
import { byPlace, PlaceStaff } from './place-staff.tsx';
import { useSuperAdminClient } from './super-admin.tsx';

// A district's page (D-537 rule 2): its main warehouse and its switch on top, then its
// sub-districts with who answers for each (D-547 rule 3) and what its hub still needs. The address
// keeps the filter, so a link opens the same list. A sub-district opens on its own page.

const DESCRIPTION = {
  on: 'It goes live when its state is on too: then the sub-districts that are on can take orders.',
  off: 'No new order comes from any of its sub-districts until it is on again. Their own switches stay as they are.',
} as const;

/**
 * What turning a district off does now, before it is saved (D-537 rule 2): the live sub-districts
 * that stop, and the state that goes off with its last district (D-015).
 */
export function turnOffEffect(state: DistrictState, liveSubDistricts: number): string[] {
  const live =
    liveSubDistricts === 1
      ? 'its 1 live sub-district'
      : `its ${String(liveSubDistricts)} live sub-districts`;
  return [
    ...(liveSubDistricts === 0 ? [] : [`New orders stop in ${live}.`]),
    ...(state.on && state.districtsOn === 1
      ? [`It is the last district on in ${state.name}, so the state goes off with it.`]
      : []),
  ];
}

// --- The warehouse and the switch ------------------------------------------------------------------

function WarehouseCard({
  district,
  state,
  warehouse,
  liveSubDistricts,
}: {
  district: DistrictArea;
  state: DistrictState;
  warehouse: Warehouse | null;
  liveSubDistricts: number;
}) {
  const client = useSuperAdminClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const refresh = useAreaRefresh();
  const queryClient = useQueryClient();
  const canSwitch = useCan(logisticsPermissions.districtSwitch.name);
  const canManage = useCan(logisticsPermissions.warehouseManage.name);
  const [switching, setSwitching] = useState(false);
  const [editing, setEditing] = useState(false);
  const [isSending, setSending] = useState(false);
  const standing = useRef<HTMLDivElement>(null);
  const { on } = district.switch;
  const act = switchAct(district.switch);
  const params = { districtCode: String(district.code) };
  const lacks = gapLines({ gaps: district.gaps, short: warehouse?.short ?? [] });
  const retired = district.gaps.includes('retired');
  const ready = district.live
    ? 'Its sub-districts that are on take orders.'
    : on
      ? 'It goes live when its state is on too.'
      : 'Everything is in place: it can be turned on.';
  // The answer is the page's at once: a dialog closes on it, and does not wait for the reads.
  const put = (part: { district: DistrictArea } | { warehouse: Warehouse }) => {
    queryClient.setQueryData<RouteOutput<typeof client.areaDistrict.route>>(
      client.areaDistrict.key({ params }),
      (page) => (page === undefined ? undefined : { ...page, ...part }),
    );
  };
  const takeOff = () => {
    queryClient.setQueryData<RouteOutput<typeof client.areaDistrict.route>>(
      client.areaDistrict.key({ params }),
      (page) =>
        page === undefined
          ? undefined
          : {
              ...page,
              warehouse: null,
              district: {
                ...page.district,
                warehouse: false,
                gaps: [
                  'noWarehouse',
                  ...page.district.gaps.filter(
                    (gap) => gap !== 'noWarehouse' && gap !== 'warehouseStaffShort',
                  ),
                ],
              },
            },
    );
  };
  const turn = async (change: SwitchChange, label: string) => {
    const after = await stepUp.run(() => client.districtSwitch({ params, body: change }), label);
    put({ district: after });
    void refresh();
    toasts.add({ ...switchedWords('District', district.switch, after), tone: 'success' });
  };
  return (
    <Card
      title="Warehouse"
      index={0}
      headingLevel={2}
      aside={
        <span className="flex gap-1.5">
          <SwitchBadge its={district.switch} />
          <LiveBadge live={district.live} />
        </span>
      }
    >
      <div ref={standing} tabIndex={-1} className="rounded-sm focus-visible:focus-ring">
        {act === 'keep' ? (
          <ClosingNote closing={district.switch.closing} open={district.open} canKeep={canSwitch} />
        ) : (
          <Readiness lacks={lacks} isOn={on} ready={ready} />
        )}
      </div>
      {warehouse === null ? null : <SiteRecord site={warehouse} roles={WAREHOUSE_STAFF_ROLES} />}
      <div className="flex flex-wrap gap-2">
        {canSwitch ? (
          <Button
            // The page's next step is the filled button: the warehouse first, then the switch.
            variant={act === 'on' && lacks.length === 0 ? 'primary' : 'outline'}
            onPress={() => {
              setSwitching(true);
            }}
          >
            {SWITCH_WORDS[act]}
          </Button>
        ) : null}
        {canManage && !retired ? (
          <Button
            variant={warehouse === null ? 'primary' : 'outline'}
            onPress={() => {
              setEditing(true);
            }}
          >
            {warehouse === null ? 'Set up the warehouse' : 'Edit'}
          </Button>
        ) : null}
        <ArchiveSite
          what="warehouse"
          // Only once it is off: on or closing, orders still come to it or go through it.
          site={canManage && !retired && act === 'on' ? warehouse : null}
          place={district.name}
          route={client.warehouseArchive.route}
          archive={(id) => client.warehouseArchive({ params, body: { id } })}
          readAgain={async () => {
            const page = await queryClient
              .query({ ...client.areaDistrict.query({ params }), staleTime: 0 })
              .catch(() => undefined);
            return page === undefined ? undefined : (page.warehouse?.id ?? null);
          }}
          onArchived={takeOff}
          focusAfter={standing}
        />
      </div>
      <SwitchDialog
        name={district.name}
        its={district.switch}
        open={district.open}
        lacks={lacks}
        description={DESCRIPTION}
        effect={turnOffEffect(state, liveSubDistricts)}
        route={client.districtSwitch.route}
        onChange={turn}
        isOpen={switching}
        onOpenChange={setSwitching}
      />
      <Sheet
        title={warehouse === null ? 'Set up the warehouse' : 'Edit the warehouse'}
        description="Where it is, and who works in it. Each person signs in with their own email."
        isOpen={editing}
        onOpenChange={(open) => {
          if (!isSending) setEditing(open);
        }}
      >
        <SiteForm
          what="warehouse"
          of={{
            state: { code: state.code, name: state.name },
            district: { code: district.code, name: district.name },
          }}
          site={warehouse}
          roles={WAREHOUSE_STAFF_ROLES}
          route={client.warehouseSave.route}
          save={async (body) => {
            const saved = await client.warehouseSave({ params, body });
            put({ warehouse: saved });
            return saved;
          }}
          onDone={() => {
            setEditing(false);
          }}
          onSending={setSending}
        />
      </Sheet>
    </Card>
  );
}

// --- The sub-districts -----------------------------------------------------------------------------

function SubDistricts({
  stateCode,
  code,
  list,
  show,
}: {
  stateCode: number;
  code: number;
  list: readonly SubDistrictArea[];
  show: 'all' | 'short';
}) {
  const client = useSuperAdminClient();
  const canSeeStaff = useCan(identityPermissions.staffRead.name);
  const canAppoint = useCan(identityPermissions.staffAppoint.name);
  const staff = useQuery({
    ...client.districtStaff.query({ params: { districtCode: String(code) } }),
    enabled: canSeeStaff,
  });
  // A State Admin looks on: the Admins are the Super Admin's to give (D-545).
  const given = useGivenRoles({ enabled: canAppoint });
  const canInvite = given.data?.roles.includes('admin') === true;
  const admins = byPlace(staff.data?.admins);
  const self = useDashboardSession().session.accountId;
  const short = list.filter((sub) => sub.gaps.length > 0);
  const base = districtHref(code);
  const columns: DataColumn<SubDistrictArea>[] = [
    {
      id: 'name',
      header: 'Sub-district',
      isRowHeader: true,
      cell: (sub) => <Link href={subDistrictHref(sub.code)}>{sub.name}</Link>,
    },
    {
      id: 'switch',
      header: 'Switch',
      cell: (sub) => (
        <span className="flex flex-wrap gap-1.5">
          <SwitchBadge its={sub.switch} />
          <LiveBadge live={sub.live} />
        </span>
      ),
    },
    ...(canSeeStaff
      ? [
          {
            id: 'admin',
            header: 'Admin',
            cell: (sub: SubDistrictArea) => (
              <PlaceStaff
                role="admin"
                place={sub.name}
                page={staff}
                people={admins === undefined ? undefined : (admins.get(sub.code) ?? [])}
                isOn={sub.switch.on}
                inviteHref={
                  canInvite && !sub.gaps.includes('retired')
                    ? inviteHref('admin', {
                        state: stateCode,
                        district: code,
                        subDistrict: sub.code,
                      })
                    : null
                }
              />
            ),
          },
        ]
      : []),
    { id: 'lacks', header: 'Still needs', cell: (sub) => <Lacks its={sub} isOn={sub.switch.on} /> },
    { id: 'changed', header: 'Last change', cell: (sub) => lastChange(sub.switch, self) },
  ];
  const on = list.filter((sub) => sub.switch.on).length;
  return (
    <section aria-labelledby="sub-districts" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="sub-districts" className="text-lg font-semibold">
            Sub-districts
          </h2>
          <p className="text-sm text-foreground-muted">{ofWords(on, list.length)} on.</p>
        </div>
        <Choices
          label="Show"
          countLabel="sub-districts"
          items={[
            { id: 'all', label: 'All', href: base, active: show === 'all' },
            {
              id: 'short',
              label: 'Falls short',
              href: `${base}?show=short`,
              active: show === 'short',
              count: short.length,
            },
          ]}
        />
      </div>
      {canSeeStaff ? (
        <ReadProblem page={staff} route={client.districtStaff.route} what="Who answers for them" />
      ) : null}
      <DataTable
        label="Sub-districts"
        columns={columns}
        rows={show === 'short' ? short : list}
        rowKey={(sub) => String(sub.code)}
        rowLabel={(sub) => sub.name}
        empty={
          show === 'short'
            ? 'Every sub-district has all it needs.'
            : 'This district has no sub-district.'
        }
      />
    </section>
  );
}

// --- The page --------------------------------------------------------------------------------------

function DistrictView({ code }: { code: string }) {
  const client = useSuperAdminClient();
  const search = new URLSearchParams(useLocation().search);
  const page = useQuery(client.areaDistrict.query({ params: { districtCode: code } }));
  const delivery = useQuery(client.deliveryDistrict.query({ params: { districtCode: code } }));
  const fetching =
    useIsFetching({ queryKey: client.areaDistrict.routeKey }) +
      useIsFetching({ queryKey: client.districtStaff.routeKey }) +
      useIsFetching({ queryKey: client.deliveryDistrict.routeKey }) >
    0;
  if (page.isPending) return <PlaceLoading label="Loading the district" />;
  if (page.isError) {
    const failure = toUiError(page.error, client.areaDistrict.route);
    // A place out of the person's areas says no more than one that is not there (DS-6.6).
    if (failure.kind === 'not-found') return <NotFoundState />;
    if (page.isLoadingError) {
      return <ErrorState error={failure} onRetry={() => void page.refetch()} headingLevel={1} />;
    }
  }
  const { district, state, warehouse, subDistricts } = page.data;
  return (
    <>
      <PlaceHeader
        name={district.name}
        isFetching={fetching}
        refreshAlso={[client.districtStaff.routeKey]}
      >
        <span>{state.name}</span>
        <ChooseAnother level="district" stateCode={state.code} districtCode={district.code} />
      </PlaceHeader>
      <ReadProblem page={page} route={client.areaDistrict.route} what="This district" />
      <WarehouseCard
        district={district}
        state={state}
        warehouse={warehouse}
        liveSubDistricts={subDistricts.filter((sub) => sub.live).length}
      />
      <DeliveryCard page={delivery} route={client.deliveryDistrict.route} index={1} />
      <SubDistricts
        stateCode={state.code}
        code={district.code}
        list={subDistricts}
        show={search.get('show') === 'short' ? 'short' : 'all'}
      />
    </>
  );
}

/** The page of one district, by its LGD code. */
export function DistrictPage() {
  return <PlacePage>{(code) => <DistrictView key={code} code={code} />}</PlacePage>;
}
