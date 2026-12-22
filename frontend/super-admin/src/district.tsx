import { toUiError } from '@beautinique/frontend-api-client';
import {
  Card,
  Choices,
  ErrorState,
  NotFoundState,
  ReadProblem,
} from '@beautinique/frontend-app-shell';
import {
  ChooseAnother,
  DeliveryCard,
  LiveBadge,
  PlaceHeader,
  PlaceLoading,
  PlacePage,
  Readiness,
  SiteForm,
  SiteRecord,
  SwitchBadge,
  SwitchDialog,
  districtHref,
  gapLines,
  lastChange,
  ofWords,
  subDistrictHref,
  useAreaRefresh,
  type SwitchChange,
} from '@beautinique/frontend-areas';
import { useStaffAuth, useStaffSession, useStepUp } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import { Alert, Button, Link, Sheet } from '@beautinique/frontend-components';
import { DataTable, type DataColumn } from '@beautinique/frontend-data-table';
import { WarningIcon } from '@beautinique/frontend-icons';
import {
  WAREHOUSE_STAFF_ROLES,
  logisticsPermissions,
  type DistrictArea,
  type DistrictState,
  type SubDistrictArea,
  type Warehouse,
} from '@beautinique/shared-contracts';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation } from 'react-router';

import { useSuperAdminClient } from './super-admin.tsx';

// A district's page (D-537 rule 2): its main warehouse and its switch on top, then its
// sub-districts with what each hub still needs. The address keeps the filter, so a link opens the
// same list. A sub-district opens on its own page.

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
      ? [`It is the last district on in ${state.name}, so the state turns off with it.`]
      : []),
  ];
}

function TurnOffEffect({
  state,
  liveSubDistricts,
}: {
  state: DistrictState;
  liveSubDistricts: number;
}) {
  const lines = turnOffEffect(state, liveSubDistricts);
  if (lines.length === 0) return null;
  return (
    <Alert tone="warning" title="What it does now">
      {lines.length === 1 ? (
        lines[0]
      ) : (
        <ul className="list-disc ps-5">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </Alert>
  );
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
  const { toasts } = useStaffAuth();
  const refresh = useAreaRefresh();
  const canSwitch = useCan(logisticsPermissions.districtSwitch.name);
  const canManage = useCan(logisticsPermissions.warehouseManage.name);
  const [switching, setSwitching] = useState(false);
  const [editing, setEditing] = useState(false);
  const [isSending, setSending] = useState(false);
  const { on } = district.switch;
  const params = { districtCode: String(district.code) };
  const lacks = gapLines({ gaps: district.gaps, short: warehouse?.short ?? [] });
  const retired = district.gaps.includes('retired');
  const ready = district.live
    ? 'Its sub-districts that are on take orders.'
    : on
      ? 'It goes live when its state is on too.'
      : 'Everything is in place: it can be turned on.';
  const turn = async (change: SwitchChange, label: string) => {
    const after = await stepUp.run(() => client.districtSwitch({ params, body: change }), label);
    toasts.add({
      title: after.switch.on ? 'District turned on' : 'District turned off',
      description: `${district.name} is ${after.live ? 'live' : 'not live'} now.`,
      tone: 'success',
    });
    await refresh();
  };
  return (
    <Card
      title="Warehouse"
      index={0}
      headingLevel={2}
      aside={
        <span className="flex gap-1.5">
          <SwitchBadge on={on} />
          <LiveBadge live={district.live} />
        </span>
      }
    >
      <Readiness lacks={lacks} isOn={on} ready={ready} />
      {warehouse === null ? null : <SiteRecord site={warehouse} roles={WAREHOUSE_STAFF_ROLES} />}
      <div className="flex flex-wrap gap-2">
        {canSwitch ? (
          <Button
            // The page's next step is the filled button: the warehouse first, then the switch.
            variant={on || lacks.length > 0 ? 'outline' : 'primary'}
            onPress={() => {
              setSwitching(true);
            }}
          >
            {on ? 'Turn off' : 'Turn on'}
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
      </div>
      <SwitchDialog
        name={district.name}
        isOn={on}
        lacks={lacks}
        description={DESCRIPTION}
        effect={on ? <TurnOffEffect state={state} liveSubDistricts={liveSubDistricts} /> : null}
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
          save={(body) => client.warehouseSave({ params, body })}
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

/** What a sub-district's hub still needs, each on its line; an icon and words, never colour alone. */
function Lacks({ sub }: { sub: SubDistrictArea }) {
  const lacks = gapLines(sub);
  if (lacks.length === 0) return <span className="text-foreground-muted">Nothing</span>;
  const { on } = sub.switch;
  return (
    <ul className="flex flex-col gap-1">
      {lacks.map(({ gap, text }) => (
        <li key={gap} className="flex items-start gap-1.5">
          <WarningIcon
            size={16}
            className={`mt-0.5 shrink-0 ${on ? 'text-warning-subtle-foreground' : 'text-foreground-muted'}`}
          />
          <span>
            {/* On, it is a warning to act on; off, only what is left to do (D-022). */}
            {on ? <span className="sr-only">Warning: </span> : null}
            {text}
          </span>
        </li>
      ))}
    </ul>
  );
}

function SubDistricts({
  code,
  list,
  show,
}: {
  code: number;
  list: readonly SubDistrictArea[];
  show: 'all' | 'short';
}) {
  const self = useStaffSession().session.accountId;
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
          <SwitchBadge on={sub.switch.on} />
          <LiveBadge live={sub.live} />
        </span>
      ),
    },
    { id: 'lacks', header: 'Still needs', cell: (sub) => <Lacks sub={sub} /> },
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
      <PlaceHeader name={district.name} isFetching={fetching}>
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
