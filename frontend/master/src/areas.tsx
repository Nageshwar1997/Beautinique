import { toUiError } from '@beautinique/frontend-api-client';
import { Card, Choices } from '@beautinique/frontend-app-shell';
import {
  DeliveryTab,
  LiveBadge,
  SwitchBadge,
  useDeliveryRefresh,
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
import { RefreshIcon, SearchIcon, WarningIcon } from '@beautinique/frontend-icons';
import {
  AREA_REASON_MAX,
  AREA_REASON_MIN,
  HUB_STAFF_ROLES,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_MAX,
  WAREHOUSE_STAFF_ROLES,
  logisticsPermissions,
  staffShortOf,
  type AreaGap,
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

import { who } from './audit-views.ts';
import { at } from './format.ts';
import { useMasterClient } from './master.tsx';

// The Areas page (D-529): the states with their switches and whether they are live, a state's
// districts in a side sheet, and the one staff list of the hubs and warehouses. A place goes on
// from the bottom and is live when every switch above it is on (D-015); the service checks each
// switch, and the page says beforehand what a place lacks.

const VIEWS = [
  { id: 'states', label: 'States' },
  { id: 'staff', label: 'Staff list' },
  { id: 'delivery', label: 'Delivery' },
] as const;
type View = (typeof VIEWS)[number]['id'];

/** What a place lacks, in a few words (the service's `gaps`). */
const GAP_WORDS: Readonly<Record<AreaGap, string>> = Object.freeze({
  retired: 'Not in the last location import',
  noHub: 'No hub yet',
  hubStaffShort: "The hub's staff list is short",
  noWarehouse: 'No main warehouse yet',
  warehouseStaffShort: "The warehouse's staff list is short",
  noSubDistrictOn: 'No sub-district is on',
  noDistrictOn: 'No district is on',
  pincodesToLook: 'Some of its pincodes need a look',
});

const gapText = (gaps: readonly AreaGap[]) => gaps.map((gap) => GAP_WORDS[gap]).join('. ');

/** "1 of 36". */
const ofWords = (part: number, whole: number) => `${String(part)} of ${String(whole)}`;

/**
 * What a place lacks: why it cannot go on yet, or, once on, a warning only (D-022). Its words and
 * an icon, never its colour alone.
 */
function Gaps({ gaps, on }: { gaps: readonly AreaGap[]; on: boolean }) {
  if (gaps.length === 0) return null;
  return (
    <p
      className={`flex items-start gap-1.5 text-xs ${on ? 'text-warning-subtle-foreground' : 'text-foreground-muted'}`}
    >
      {on ? <WarningIcon size={16} className="shrink-0" /> : null}
      <span>
        {on ? <span className="sr-only">Warning: </span> : null}
        {gapText(gaps)}
      </span>
    </p>
  );
}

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

/** Turning a state on or off: why, then a fresh code. */
function SwitchForm({ state, onDone }: { state: StateArea; onDone: () => void }) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const queryClient = useQueryClient();
  const form = useZodForm(strictObject({ reason: reasonField }), {
    defaultValues: { reason: '' },
  });
  const on = !state.switch.on;
  const verb = on ? 'Turn on' : 'Turn off';
  return (
    <Form
      form={form}
      aria-label={`${verb} ${state.name}`}
      onSubmit={async ({ reason }) => {
        try {
          const after = await stepUp.run(
            () =>
              client.areaStateSwitch({
                params: { stateCode: String(state.code) },
                body: { on, reason },
              }),
            `${verb} ${state.name}`,
          );
          toasts.add({
            title: after.switch.on ? 'State turned on' : 'State turned off',
            description: `${state.name} is ${after.live ? 'live' : 'not live'} now.`,
            tone: 'success',
          });
          await queryClient.invalidateQueries({ queryKey: client.areaStates.routeKey });
          await queryClient.invalidateQueries({ queryKey: client.areaState.routeKey });
          onDone();
        } catch (error) {
          // No code given (Cancel, Escape, a tap outside the dialog): nothing was sent, and the
          // form stays as it was, with no message.
          if (isStepUpCancelled(error)) return;
          const failure = toUiError(error, client.areaStateSwitch.route);
          applyServerErrors(form, {
            message: failure.message,
            fieldErrors: failure.fieldErrors,
            requestId: failure.requestId ?? null,
          });
        }
      }}
    >
      <FormError />
      <ReasonField
        control={form.control}
        description="Why you turn it on or off. It is kept with your name in the audit trail."
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onPress={onDone} isDisabled={form.formState.isSubmitting}>
          Cancel
        </Button>
        <SubmitButton variant={on ? 'primary' : 'destructive'}>{verb}</SubmitButton>
      </div>
    </Form>
  );
}

function SwitchDialog({ state, onClose }: { state: StateArea | null; onClose: () => void }) {
  // The last state stays on the dialog while it leaves.
  const [last, setLast] = useState(state);
  if (state !== null && state !== last) setLast(state);
  const on = last !== null && !last.switch.on;
  // A state goes on only once a district is on (D-529 rule 1): say so before the code is asked.
  const blocked = last !== null && on && last.gaps.length > 0;
  return (
    <Dialog
      title={
        last === null ? 'Turn the state on or off' : `${on ? 'Turn on' : 'Turn off'} ${last.name}`
      }
      description={
        last === null
          ? undefined
          : on
            ? 'Its districts that are on go live, with their sub-districts that are on.'
            : 'No new order comes from any of its places. The switches of its districts stay as they are.'
      }
      isOpen={state !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {last === null ? null : blocked ? (
        <div className="flex flex-col gap-4">
          <Alert tone="warning" title="Not ready to turn on">
            {gapText(last.gaps)}. A Super Admin turns a district on once its main warehouse and its
            staff are in.
          </Alert>
          <Button variant="outline" className="self-end" onPress={onClose}>
            Got it
          </Button>
        </div>
      ) : (
        <SwitchForm key={last.code} state={last} onDone={onClose} />
      )}
    </Dialog>
  );
}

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
  if (page.isError) {
    return (
      <Alert
        tone="error"
        title="The districts did not load"
        action={
          <Button variant="secondary" size="sm" onPress={() => void page.refetch()}>
            Try again
          </Button>
        }
      >
        {toUiError(page.error, client.areaState.route).message}
      </Alert>
    );
  }
  const { districts } = page.data;
  return (
    <div className="flex flex-col gap-4">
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
          <SwitchBadge on={district.switch.on} />
          <LiveBadge live={district.live} />
        </div>
      </div>
      <p className="text-sm text-foreground-muted">
        {district.warehouse ? 'Main warehouse in' : 'No main warehouse'} ·{' '}
        {ofWords(district.subDistrictsOn, district.subDistricts)} sub-districts on
      </p>
      <Gaps gaps={district.gaps} on={district.switch.on} />
    </li>
  );
}

function StatesTab() {
  const client = useMasterClient();
  const self = useStaffSession().session.accountId;
  const canSwitch = useCan(logisticsPermissions.stateSwitch.name);
  const list = useQuery(client.areaStates.query());
  const [search, setSearch] = useState('');
  const [switching, setSwitching] = useState<StateArea | null>(null);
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
          <Gaps gaps={state.gaps} on={state.switch.on} />
        </div>
      ),
    },
    { id: 'switch', header: 'Switch', cell: (state) => <SwitchBadge on={state.switch.on} /> },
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
              aria-label={`${state.switch.on ? 'Turn off' : 'Turn on'} ${state.name}`}
              onPress={() => {
                setSwitching(state);
              }}
            >
              {state.switch.on ? 'Turn off' : 'Turn on'}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];
  const live = all.filter((state) => state.live).length;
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
      <DataTable
        label="States"
        columns={columns}
        rows={rows}
        rowKey={(state) => String(state.code)}
        rowLabel={(state) => state.name}
        isLoading={list.isPending}
        loadingLabel="Loading the states"
        {...(list.isError
          ? {
              error: (
                <Alert
                  tone="error"
                  title="The states did not load"
                  action={
                    <Button variant="secondary" size="sm" onPress={() => void list.refetch()}>
                      Try again
                    </Button>
                  }
                >
                  {toUiError(list.error, client.areaStates.route).message}
                </Alert>
              ),
            }
          : {})}
        empty={
          all.length === 0
            ? 'No state yet: import the location master on the Locations page first.'
            : 'No state has that name.'
        }
      />
      {list.isSuccess ? (
        <p role="status" className="text-sm text-foreground-muted">
          {ofWords(live, all.length)} states live.
        </p>
      ) : null}
      <SwitchDialog
        state={switching}
        onClose={() => {
          setSwitching(null);
        }}
      />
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

function PlanForm({ page, onDone }: { page: StaffPlanPage; onDone: () => void }) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const queryClient = useQueryClient();
  const now = page.plan;
  const form = useZodForm(planSchema, {
    defaultValues: {
      ...(Object.fromEntries([
        ...HUB_STAFF_ROLES.map((role) => [role, String(now.hub[role])]),
        ...WAREHOUSE_STAFF_ROLES.map((role) => [role, String(now.warehouse[role])]),
      ]) as Record<StaffRole, string>),
      reason: '',
    },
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
        try {
          await stepUp.run(
            () => client.staffPlanChange({ body: { plan: planOf(values), reason: values.reason } }),
            'Change the staff list',
          );
          toasts.add({ title: 'Staff list changed', tone: 'success' });
          await queryClient.invalidateQueries({ queryKey: client.staffPlan.routeKey });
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
        }
      }}
    >
      <FormError />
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
  if (page.isError) {
    return (
      <Alert
        tone="error"
        title="The staff list did not load"
        action={
          <Button variant="secondary" size="sm" onPress={() => void page.refetch()}>
            Try again
          </Button>
        }
      >
        {toUiError(page.error, client.staffPlan.route).message}
      </Alert>
    );
  }
  const data = page.data;
  const short = shortPlaces(data, data.plan);
  return (
    <div className="flex flex-col gap-4">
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
        onOpenChange={setChanging}
      >
        <PlanForm
          page={data}
          onDone={() => {
            setChanging(false);
          }}
        />
      </Dialog>
    </div>
  );
}

/** The Areas page: the states' tab, the staff list's and the delivery settings' (D-538). */
export function Areas() {
  const client = useMasterClient();
  const queryClient = useQueryClient();
  const location = useLocation();
  const asked = new URLSearchParams(location.search).get('view');
  const view: View = VIEWS.find((each) => each.id === asked)?.id ?? 'states';
  const delivery = useDeliveryRefresh(client);
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: client.areaStates.routeKey }),
      queryClient.invalidateQueries({ queryKey: client.staffPlan.routeKey }),
      delivery.refresh(),
    ]);
  const areasFetching =
    useIsFetching({ queryKey: client.areaStates.routeKey }) +
    useIsFetching({ queryKey: client.staffPlan.routeKey });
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
          items={VIEWS.map((each) => ({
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
          {VIEWS.find((each) => each.id === view)?.label}
        </h2>
        {view === 'states' ? <StatesTab /> : null}
        {view === 'staff' ? <StaffTab /> : null}
        {view === 'delivery' ? <DeliveryTab client={client} /> : null}
      </section>
    </div>
  );
}
