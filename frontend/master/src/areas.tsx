import { toUiError } from '@beautinique/frontend-api-client';
import { Card, Choices, ReadProblem } from '@beautinique/frontend-app-shell';
import {
  DeliveryTab,
  LiveBadge,
  LoadNewValues,
  SWITCH_WORDS,
  SwitchBadge,
  SwitchDialog,
  gapLines,
  ofWords,
  switchAct,
  switchTitle,
  switchedWords,
  useDeliveryRefresh,
  useOpened,
  type SwitchChange,
} from '@beautinique/frontend-areas';
import {
  isStepUpCancelled,
  useStaffAuth,
  useStaffSession,
  useStepUp,
} from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import {
  Alert,
  Button,
  Dialog,
  IconButton,
  Sheet,
  Skeleton,
  TextArea,
  TextField,
} from '@beautinique/frontend-components';
import { DataTable, type DataColumn } from '@beautinique/frontend-data-table';
import {
  Form,
  FormError,
  SubmitButton,
  TextFormField,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { RefreshIcon, SearchIcon } from '@beautinique/frontend-icons';
import {
  AREA_REASON_MAX,
  AREA_REASON_MIN,
  HUB_STAFF_ROLES,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_MAX,
  WAREHOUSE_STAFF_ROLES,
  logisticsPermissions,
  staffShortOf,
  type DistrictArea,
  type StaffPlan,
  type StaffPlanPage,
  type StaffRole,
  type StateArea,
} from '@beautinique/shared-contracts';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  useController,
  useWatch,
  type Control,
  type FieldValues,
  type Path,
} from 'react-hook-form';
import { useLocation } from 'react-router';
import { strictObject, string } from 'zod';

import { PlaceNote } from './area-parts.tsx';
import { who } from './audit-views.ts';
import { at } from './format.ts';
import { useMasterClient } from './master.tsx';
import { WaitlistTab } from './waitlist.tsx';

// The Areas page (D-529): the states with their switches and whether they are live, a state's
// districts in a side sheet, the one staff list of the hubs and warehouses, and where people wait
// for delivery (D-541). A place goes on from the bottom and is live when every switch above it is on
// (D-015); the service checks each switch, and the page says beforehand what a place lacks.

const VIEWS = [
  { id: 'states', label: 'States' },
  { id: 'staff', label: 'Staff list' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'waitlist', label: 'Waitlist' },
] as const;
type View = (typeof VIEWS)[number]['id'];

function lastChange(change: StateArea['switch'], self: string) {
  return change.changedAt === null
    ? 'Never changed'
    : `${at(change.changedAt)}, ${who(change.changedBy, self, 'an account')}`;
}

const reasonField = string()
  .trim()
  .min(AREA_REASON_MIN, `Write the reason in ${String(AREA_REASON_MIN)} characters or more.`)
  .max(AREA_REASON_MAX, `The reason is ${String(AREA_REASON_MAX)} characters or less.`);

/** Why it changes: kept with the change in the audit trail, with its count. */
function ReasonField<T extends FieldValues & { reason: string }>({
  control,
  description,
}: {
  control: Control<T, unknown, T>;
  description: string;
}) {
  const { field, fieldState } = useController({ control, name: 'reason' as Path<T> });
  return (
    <TextArea
      label="Reason"
      description={description}
      maxLength={AREA_REASON_MAX}
      name={field.name}
      value={field.value}
      onChange={field.onChange}
      onBlur={field.onBlur}
      textAreaRef={field.ref}
      isRequired
      {...(fieldState.error?.message === undefined
        ? {}
        : { errorMessage: fieldState.error.message })}
    />
  );
}

// --- States ------------------------------------------------------------------------------------

const SWITCH_ABOUT = Object.freeze({
  on: 'Its districts that are on go live, with their sub-districts that are on.',
  off: 'No new order comes from any of its places. The switches of its districts stay as they are.',
});

/** A state's districts, read only: who turns them on is each district's Super Admin. */
function StateDistricts({ state }: { state: StateArea }) {
  const client = useMasterClient();
  const page = useQuery(client.areaState.query({ params: { stateCode: String(state.code) } }));
  if (page.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <p role="status" className="sr-only">
          Loading the districts of {state.name}
        </p>
        {['a', 'b', 'c'].map((key) => (
          <Skeleton key={key} shape="block" className="h-16 w-full" />
        ))}
      </div>
    );
  }
  const problem = <ReadProblem page={page} route={client.areaState.route} what="The districts" />;
  if (page.isLoadingError) return problem;
  const { districts } = page.data;
  return (
    <div className="flex flex-col gap-4">
      {problem}
      <p role="status" className="text-sm text-foreground-muted">
        {ofWords(districts.filter((one) => one.switch.on).length, districts.length)} districts on.
      </p>
      <ul className="flex flex-col divide-y divide-border">
        {districts.map((district) => (
          <DistrictItem key={district.code} district={district} />
        ))}
      </ul>
    </div>
  );
}

function DistrictItem({ district }: { district: DistrictArea }) {
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{district.name}</h3>
        <div className="flex gap-1.5">
          <SwitchBadge its={district.switch} />
          <LiveBadge live={district.live} />
        </div>
      </div>
      <p className="text-sm text-foreground-muted">
        {district.warehouse ? 'Main warehouse in' : 'No main warehouse'} ·{' '}
        {ofWords(district.subDistrictsOn, district.subDistricts)} sub-districts on
      </p>
      <PlaceNote place={district} />
    </li>
  );
}

function StatesTab() {
  const client = useMasterClient();
  const self = useStaffSession().session.accountId;
  const canSwitch = useCan(logisticsPermissions.stateSwitch.name);
  const list = useQuery(client.areaStates.query());
  const [search, setSearch] = useState('');
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const queryClient = useQueryClient();
  // The last state stays on its dialog, and on the sheet, while it leaves.
  const [switching, setSwitching] = useState<StateArea | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [shown, setShown] = useState<StateArea | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const all = list.data?.items ?? [];
  const needle = search.trim().toLowerCase();
  const rows =
    needle === '' ? all : all.filter((state) => state.name.toLowerCase().includes(needle));
  const columns: DataColumn<StateArea>[] = [
    {
      id: 'state',
      header: 'State',
      isRowHeader: true,
      cell: (state) => (
        <div className="flex flex-col gap-1">
          <span className="font-medium">{state.name}</span>
          <PlaceNote place={state} />
        </div>
      ),
    },
    { id: 'switch', header: 'Switch', cell: (state) => <SwitchBadge its={state.switch} /> },
    { id: 'live', header: 'Live', cell: (state) => <LiveBadge live={state.live} /> },
    {
      id: 'districts',
      header: 'Districts on',
      className: 'tabular-nums whitespace-nowrap',
      cell: (state) => ofWords(state.districtsOn, state.districts),
    },
    {
      id: 'changed',
      header: 'Last change',
      cell: (state) => lastChange(state.switch, self),
    },
    {
      id: 'actions',
      header: 'Actions',
      className: 'text-end',
      cell: (state) => (
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-label={`Districts of ${state.name}`}
            onPress={() => {
              setShown(state);
              setSheetOpen(true);
            }}
          >
            Districts
          </Button>
          {canSwitch ? (
            <Button
              variant="secondary"
              size="sm"
              aria-label={switchTitle(switchAct(state.switch), state.name)}
              onPress={() => {
                setSwitching(state);
                setSwitchOpen(true);
              }}
            >
              {SWITCH_WORDS[switchAct(state.switch)]}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];
  const turn = async (state: StateArea, change: SwitchChange, label: string) => {
    const after = await stepUp.run(
      () => client.areaStateSwitch({ params: { stateCode: String(state.code) }, body: change }),
      label,
    );
    // The answer is the page's at once: the dialog closes on it, and does not wait for the reads.
    queryClient.setQueryData<typeof list.data>(client.areaStates.key(), (page) =>
      page === undefined
        ? undefined
        : { ...page, items: page.items.map((one) => (one.code === after.code ? after : one)) },
    );
    void queryClient.invalidateQueries({ queryKey: client.areaStates.routeKey });
    void queryClient.invalidateQueries({ queryKey: client.areaState.routeKey });
    toasts.add({ ...switchedWords('State', state.switch, after), tone: 'success' });
  };
  const live = all.filter((state) => state.live).length;
  const problem = <ReadProblem page={list} route={client.areaStates.route} what="The states" />;
  return (
    <div className="flex flex-col gap-4">
      <TextField
        label="Find a state"
        type="search"
        value={search}
        onChange={setSearch}
        startIcon={<SearchIcon size={20} />}
        autoComplete="off"
        className="sm:max-w-96"
      />
      {list.isLoadingError ? null : problem}
      <DataTable
        label="States"
        columns={columns}
        rows={rows}
        rowKey={(state) => String(state.code)}
        rowLabel={(state) => state.name}
        isLoading={list.isPending}
        loadingLabel="Loading the states"
        {...(list.isLoadingError ? { error: problem } : {})}
        empty={
          all.length === 0
            ? 'No state yet: import the location master on the Locations page first.'
            : 'No state has that name.'
        }
      />
      {list.data === undefined ? null : (
        <p role="status" className="text-sm text-foreground-muted">
          {ofWords(live, all.length)} states live.
        </p>
      )}
      {switching === null ? null : (
        <SwitchDialog
          key={switching.code}
          name={switching.name}
          its={switching.switch}
          open={switching.open}
          lacks={gapLines(switching)}
          lacksHelp="A Super Admin turns a district on once its main warehouse and its staff are in."
          description={SWITCH_ABOUT}
          route={client.areaStateSwitch.route}
          onChange={(change, label) => turn(switching, change, label)}
          isOpen={switchOpen}
          onOpenChange={setSwitchOpen}
        />
      )}
      <Sheet
        title={shown === null ? 'Districts' : `Districts of ${shown.name}`}
        description="Each district's Super Admin turns it on once its main warehouse and staff are in."
        isOpen={sheetOpen && shown !== null}
        onOpenChange={setSheetOpen}
      >
        {shown === null ? null : <StateDistricts state={shown} />}
      </Sheet>
    </div>
  );
}

// --- Staff list --------------------------------------------------------------------------------

type PlanValues = Record<StaffRole, string> & { reason: string };

const countText = string()
  .trim()
  .min(1, 'Write a number.')
  .regex(/^\d+$/, 'Write a whole number, like 2.')
  .refine(
    (text) => Number(text) <= STAFF_ROLE_MAX,
    `Write a number from 0 to ${String(STAFF_ROLE_MAX)}.`,
  );

const planSchema = strictObject({
  ...(Object.fromEntries(
    [...HUB_STAFF_ROLES, ...WAREHOUSE_STAFF_ROLES].map((role) => [role, countText]),
  ) as Record<StaffRole, typeof countText>),
  reason: reasonField,
});

const changeOf = (page: StaffPlanPage) => page.changedAt;

/** The counts of the list, as its form has them. */
const countsOf = ({ plan }: StaffPlanPage) =>
  Object.fromEntries([
    ...HUB_STAFF_ROLES.map((role) => [role, String(plan.hub[role])]),
    ...WAREHOUSE_STAFF_ROLES.map((role) => [role, String(plan.warehouse[role])]),
  ]) as Record<StaffRole, string>;

const planOf = (values: Partial<Record<StaffRole, string>>): StaffPlan => {
  const count = (role: StaffRole) => {
    const text = values[role] ?? '';
    return /^\d+$/.test(text) ? Number(text) : 0;
  };
  return {
    hub: {
      hubManager: count('hubManager'),
      hubOperations: count('hubOperations'),
      deliveryPartner: count('deliveryPartner'),
    },
    warehouse: {
      warehouseManager: count('warehouseManager'),
      receiving: count('receiving'),
      pickPack: count('pickPack'),
      returnsQc: count('returnsQc'),
    },
  };
};

/** The live places a staff list leaves short: "Haveli hub: Delivery Partner 2/3". */
function shortPlaces(page: StaffPlanPage, plan: StaffPlan) {
  const line = (short: { role: StaffRole; has: number; asked: number }[]) =>
    short
      .map(({ role, has, asked }) => `${STAFF_ROLE_LABELS[role]} ${String(has)}/${String(asked)}`)
      .join(', ');
  return [
    ...page.liveHubs.flatMap((hub) => {
      const short = staffShortOf(plan.hub, hub.has);
      return short.length === 0
        ? []
        : [{ key: `hub-${String(hub.subDistrictCode)}`, name: hub.name, line: line(short) }];
    }),
    ...page.liveWarehouses.flatMap((warehouse) => {
      const short = staffShortOf(plan.warehouse, warehouse.has);
      return short.length === 0
        ? []
        : [
            {
              key: `warehouse-${String(warehouse.districtCode)}`,
              name: warehouse.name,
              line: line(short),
            },
          ];
    }),
  ];
}

/** Before it is saved: which live places the new list leaves short (D-022: a warning, not a stop). */
function PlanEffect({
  control,
  page,
}: {
  control: Control<PlanValues, unknown, PlanValues>;
  page: StaffPlanPage;
}) {
  const values = useWatch({ control });
  const places = shortPlaces(page, planOf(values));
  const total = page.liveHubs.length + page.liveWarehouses.length;
  if (total === 0) {
    return <p className="text-sm text-foreground-muted">No hub or warehouse is live yet.</p>;
  }
  if (places.length === 0) {
    return (
      <Alert tone="success" title="Every live place has this staff">
        {ofWords(total, total)} live hubs and warehouses meet this list.
      </Alert>
    );
  }
  return (
    <Alert tone="warning" title={`${ofWords(places.length, total)} live places would be short`}>
      <p>They stay live with a warning; their Admin or Super Admin adds the people.</p>
      <ul className="mt-2 list-disc ps-5">
        {places.map((place) => (
          <li key={place.key}>
            {place.name}: {place.line}
          </li>
        ))}
      </ul>
    </Alert>
  );
}

function PlanForm({
  page,
  onDone,
  onSending,
}: {
  page: StaffPlanPage;
  onDone: () => void;
  onSending: (isSending: boolean) => void;
}) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const queryClient = useQueryClient();
  const form = useZodForm(planSchema, { defaultValues: { ...countsOf(page), reason: '' } });
  const opened = useOpened({
    form,
    record: page,
    changeOf,
    // The reason is of the change, not of the list: it stays.
    valuesOf: (now) => ({ ...countsOf(now), reason: form.getValues('reason') }),
    first: HUB_STAFF_ROLES[0],
    readAgain: () => queryClient.invalidateQueries({ queryKey: client.staffPlan.routeKey }),
  });
  const group = (title: string, roles: readonly StaffRole[]) => (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 font-medium">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {roles.map((role) => (
          <TextFormField
            key={role}
            control={form.control}
            name={role}
            label={STAFF_ROLE_LABELS[role]}
            inputMode="numeric"
            autoComplete="off"
            isRequired
          />
        ))}
      </div>
    </fieldset>
  );
  return (
    <Form
      form={form}
      aria-label="Change the staff list"
      onSubmit={async (values) => {
        onSending(true);
        try {
          const after = await opened.send((seen) =>
            stepUp.run(
              () =>
                client.staffPlanChange({
                  body: { plan: planOf(values), reason: values.reason, seen },
                }),
              'Change the staff list',
            ),
          );
          // The answer is the page: the dialog closes on it, and does not wait for the read.
          queryClient.setQueryData(client.staffPlan.key(), after);
          void queryClient.invalidateQueries({ queryKey: client.staffPlan.routeKey });
          toasts.add({ title: 'Staff list changed', tone: 'success' });
          onDone();
        } catch (error) {
          // No code given (Cancel, Escape, a tap outside the dialog): nothing was sent, and the
          // form stays as it was, with no message.
          if (isStepUpCancelled(error)) return;
          const failure = toUiError(error, client.staffPlanChange.route);
          applyServerErrors(form, {
            message: failure.message,
            fieldErrors: failure.fieldErrors,
            requestId: failure.requestId ?? null,
          });
        } finally {
          onSending(false);
        }
      }}
    >
      <FormError />
      <LoadNewValues load={opened.load} />
      {group('Each hub', HUB_STAFF_ROLES)}
      {group('Each warehouse', WAREHOUSE_STAFF_ROLES)}
      <PlanEffect control={form.control} page={page} />
      <ReasonField
        control={form.control}
        description="Why the list changes. It is kept with your name and both lists in the audit trail."
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onPress={onDone} isDisabled={form.formState.isSubmitting}>
          Cancel
        </Button>
        <SubmitButton variant="primary">Change</SubmitButton>
      </div>
    </Form>
  );
}

function RoleList({
  roles,
  counts,
}: {
  roles: readonly StaffRole[];
  counts: Readonly<Partial<Record<StaffRole, number>>>;
}) {
  return (
    <dl className="flex flex-col">
      {roles.map((role) => (
        <div
          key={role}
          className="flex justify-between gap-4 border-b border-border py-2 last:border-b-0"
        >
          <dt className="text-foreground-muted">{STAFF_ROLE_LABELS[role]}</dt>
          <dd className="font-semibold tabular-nums">{counts[role] ?? 0}</dd>
        </div>
      ))}
    </dl>
  );
}

function StaffTab() {
  const client = useMasterClient();
  const self = useStaffSession().session.accountId;
  const canChange = useCan(logisticsPermissions.staffPlanChange.name);
  const page = useQuery(client.staffPlan.query());
  const [changing, setChanging] = useState(false);
  const [isSending, setSending] = useState(false);
  if (page.isPending) {
    return (
      <div aria-busy="true" className="grid gap-4 md:grid-cols-2">
        <p role="status" className="sr-only">
          Loading the staff list
        </p>
        {['a', 'b'].map((key) => (
          <Skeleton key={key} shape="block" className="h-56 w-full" />
        ))}
      </div>
    );
  }
  const problem = <ReadProblem page={page} route={client.staffPlan.route} what="The staff list" />;
  if (page.isLoadingError) return problem;
  const data = page.data;
  const short = shortPlaces(data, data.plan);
  return (
    <div className="flex flex-col gap-4">
      {problem}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-foreground-muted">
          {data.changedAt === null
            ? 'The starting list: never changed.'
            : `Last change ${at(data.changedAt)} by ${who(data.changedBy, self, 'an account')}.`}
        </p>
        {canChange ? (
          <Button
            variant="secondary"
            onPress={() => {
              setChanging(true);
            }}
          >
            Change
          </Button>
        ) : null}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card id="staff-hub" title="Each hub" index={0}>
          <RoleList roles={HUB_STAFF_ROLES} counts={data.plan.hub} />
        </Card>
        <Card id="staff-warehouse" title="Each warehouse" index={1}>
          <RoleList roles={WAREHOUSE_STAFF_ROLES} counts={data.plan.warehouse} />
        </Card>
      </div>
      <p role="status" className="text-sm text-foreground-muted">
        {`${String(data.liveHubs.length)} live hubs and ${String(data.liveWarehouses.length)} live warehouses`}
        {short.length === 0 ? '.' : `; ${String(short.length)} short of this list.`}
      </p>
      <Dialog
        title="Change the staff list"
        description="The people every hub and every main warehouse needs. A place goes on only with its list full; a live one that falls short stays live with a warning."
        isOpen={changing}
        onOpenChange={(open) => {
          if (!isSending) setChanging(open);
        }}
      >
        <PlanForm
          page={data}
          onDone={() => {
            setChanging(false);
          }}
          onSending={setSending}
        />
      </Dialog>
    </div>
  );
}

/** The Areas page: the states' tab, the staff list's, the delivery settings' and the waitlist's. */
export function Areas() {
  const client = useMasterClient();
  const queryClient = useQueryClient();
  const location = useLocation();
  const asked = new URLSearchParams(location.search).get('view');
  const canWaitlist = useCan(logisticsPermissions.waitlistRead.name);
  const views = VIEWS.filter((each) => each.id !== 'waitlist' || canWaitlist);
  const view: View = views.find((each) => each.id === asked)?.id ?? 'states';
  const delivery = useDeliveryRefresh(client);
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: client.areaStates.routeKey }),
      queryClient.invalidateQueries({ queryKey: client.staffPlan.routeKey }),
      queryClient.invalidateQueries({ queryKey: client.waitlist.routeKey }),
      queryClient.invalidateQueries({ queryKey: client.waitlistDistrict.routeKey }),
      delivery.refresh(),
    ]);
  const areasFetching =
    useIsFetching({ queryKey: client.areaStates.routeKey }) +
    useIsFetching({ queryKey: client.staffPlan.routeKey }) +
    useIsFetching({ queryKey: client.waitlist.routeKey });
  const fetching = areasFetching > 0 || delivery.isFetching;
  return (
    <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Areas
        </h1>
        <p className="text-foreground-muted">
          Where orders can come from, and how they are delivered. A place goes on from the bottom,
          and is live when its own switch and every one above it are on. Each change needs a reason
          and a fresh code, and is kept in the audit trail.
        </p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choices
          label="Areas"
          items={views.map((each) => ({
            id: each.id,
            label: each.label,
            href: `/areas?view=${each.id}`,
            active: each.id === view,
          }))}
        />
        <IconButton
          variant="ghost"
          label="Refresh"
          icon={<RefreshIcon size={20} />}
          isPending={fetching}
          onPress={() => void refresh()}
        />
      </div>
      <section aria-labelledby="areas-view" className="flex flex-col gap-4">
        <h2 id="areas-view" className="sr-only">
          {views.find((each) => each.id === view)?.label}
        </h2>
        {view === 'states' ? <StatesTab /> : null}
        {view === 'staff' ? <StaffTab /> : null}
        {view === 'delivery' ? <DeliveryTab client={client} /> : null}
        {view === 'waitlist' ? <WaitlistTab /> : null}
      </section>
    </div>
  );
}
