import { outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { Choices, ReadProblem } from '@beautinique/frontend-app-shell';
import { useDashboardAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import {
  Alert,
  Badge,
  Button,
  ComboBox,
  Dialog,
  Radio,
  TextField,
} from '@beautinique/frontend-components';
import { DataTable, type DataColumn } from '@beautinique/frontend-data-table';
import {
  Form,
  FormError,
  RadioGroupFormField,
  SubmitButton,
  useZodForm,
} from '@beautinique/frontend-forms';
import { SearchIcon } from '@beautinique/frontend-icons';
import {
  logisticsPermissions,
  type PlaceRef,
  type StatePincode,
  type SubDistrictArea,
  type UnmappedPincode,
} from '@beautinique/shared-contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useController, useWatch, type Control } from 'react-hook-form';
import { strictObject, string, type output } from 'zod';

import {
  LiveBadge,
  ReasonField,
  pincodeCount,
  reasonField,
  toLookWords,
  useSubmitChange,
} from './parts.tsx';
import { useAreaRefresh, useAreasClient } from './provider.tsx';

// A sub-district's pincodes (D-531, D-534): those of its data and those it serves, each with its
// primary sub-district and its "Needs a look"; and its state's pincodes with no sub-district yet.
// The service decides on every change; the page says beforehand what a change does.

/** A sub-district a pincode goes to: its name, and whether it is live now. */
interface Target {
  code: number;
  name: string;
  live: boolean;
}

/**
 * What a new primary means for the pincode's customers, before it is saved (D-534 rule 3): whether
 * it can still order, and from which hub.
 */
export function changeEffect(
  now: Target | null,
  next: Target,
): { tone: 'info' | 'success' | 'warning'; text: string } {
  const served = now?.live === true;
  if (next.live) {
    return served
      ? { tone: 'info', text: `Its orders go to the hub of ${next.name} from now on.` }
      : { tone: 'success', text: `It becomes available: the hub of ${next.name} serves it.` };
  }
  return served
    ? {
        tone: 'warning',
        text: `It becomes unavailable: no one there can order until ${next.name} is live.`,
      }
    : { tone: 'info', text: `It is not available now; it will be once ${next.name} is live.` };
}

function Effect({ id, now, next }: { id?: string; now: Target | null; next: Target | null }) {
  if (next === null) return null;
  const { tone, text } = changeEffect(now, next);
  return (
    <Alert id={id} tone={tone} live>
      {text}
    </Alert>
  );
}

function FormActions({
  isSubmitting,
  onDone,
  verb,
}: {
  isSubmitting: boolean;
  onDone: () => void;
  verb: string;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button variant="outline" onPress={onDone} isDisabled={isSubmitting}>
        Cancel
      </Button>
      <SubmitButton variant="primary">{verb}</SubmitButton>
    </div>
  );
}

// --- Change the primary ------------------------------------------------------------------------

const OTHER = 'other';

const changeSchema = strictObject({
  target: string().min(1, 'Choose a sub-district.'),
  /** The sub-district outside the data, with "Another sub-district". */
  other: string(),
  reason: reasonField,
}).superRefine((values, context) => {
  if (values.target === OTHER && values.other === '') {
    context.addIssue({
      code: 'custom',
      path: ['other'],
      message: 'Choose the district, then its sub-district.',
    });
  }
});
type ChangeValues = output<typeof changeSchema>;

/** Any sub-district of the state in the person's areas: its district first (D-534 rule 4). */
function AnotherSubDistrict({
  control,
  state,
  inData,
  now,
  district,
  onDistrict,
  onTarget,
}: {
  control: Control<ChangeValues, unknown, ChangeValues>;
  state: PlaceRef;
  inData: ReadonlySet<number>;
  now: number | null;
  /** The form keeps it, as it keeps the sub-district: both are there again when chosen again. */
  district: string | null;
  onDistrict: (code: string | null) => void;
  onTarget: (target: Target | null) => void;
}) {
  const client = useAreasClient();
  const { field, fieldState } = useController({ control, name: 'other' });
  const mine = useQuery(client.myAreas.query());
  const wide = mine.data?.wide === true;
  // A role of the whole state has its districts; a district's own has only those it reaches.
  const whole = useQuery({
    ...client.areaState.query({ params: { stateCode: String(state.code) } }),
    enabled: wide,
  });
  const districts = wide
    ? (whole.data?.districts ?? [])
    : [
        ...new Map(
          (mine.data?.subDistricts ?? [])
            .filter((sub) => sub.state.code === state.code)
            .map((sub) => [sub.district.code, sub.district]),
        ).values(),
      ];
  const page = useQuery({
    ...client.areaDistrict.query({ params: { districtCode: district ?? '' } }),
    enabled: district !== null,
  });
  const places = (page.data?.subDistricts ?? []).filter(
    (sub) => !sub.gaps.includes('retired') && !inData.has(sub.code) && sub.code !== now,
  );
  const failed = mine.error ?? whole.error ?? page.error;
  const message = fieldState.error?.message;
  // Two boxes for one field of the form: the one to choose in next has its message, and the focus
  // when a save is refused (DS-6.11).
  const next = {
    ref: (box: HTMLDivElement | null) => {
      field.ref(box === null ? null : { focus: () => box.querySelector('input')?.focus() });
    },
    ...(message === undefined ? {} : { errorMessage: message }),
  };
  return (
    <div className="flex flex-col gap-3 ps-8">
      {failed === null ? null : (
        <Alert tone="error" title="The places did not load">
          {toUiError(failed, client.areaDistrict.route).message}
        </Alert>
      )}
      <ComboBox
        label="District"
        placeholder="Search a district"
        options={districts.map((one) => ({ value: String(one.code), label: one.name }))}
        value={district}
        onChange={(code) => {
          onDistrict(code);
          field.onChange('');
          onTarget(null);
        }}
        isLoading={mine.isPending || (wide && whole.isPending)}
        isRequired
        {...(district === null ? next : {})}
      />
      <ComboBox
        // A new district starts a new list, with nothing chosen.
        key={district ?? 'none'}
        label="Sub-district"
        placeholder="Search a sub-district"
        options={places.map((one) => ({ value: String(one.code), label: one.name }))}
        value={field.value === '' ? null : field.value}
        onChange={(code) => {
          field.onChange(code ?? '');
          onTarget(places.find((one) => String(one.code) === code) ?? null);
        }}
        onBlur={field.onBlur}
        isDisabled={district === null}
        isLoading={district !== null && page.isPending}
        isRequired
        {...(district === null ? {} : next)}
      />
    </div>
  );
}

function ChangeForm({
  row,
  onDone,
  onSending,
}: {
  row: StatePincode;
  onDone: () => void;
  onSending: (isSending: boolean) => void;
}) {
  const client = useAreasClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const refresh = useAreaRefresh();
  const submitChange = useSubmitChange();
  const canMoveOutside = useCan(logisticsPermissions.pincodeOverride.name);
  const [district, setDistrict] = useState<string | null>(null);
  const [other, setOther] = useState<Target | null>(null);
  const form = useZodForm(changeSchema, {
    defaultValues: { target: '', other: '', reason: '' },
  });
  const target = useWatch({ control: form.control, name: 'target' });
  const now = row.primary;
  const chosen =
    target === OTHER
      ? other
      : (row.subDistricts.find((one) => String(one.code) === target) ?? null);
  return (
    <Form
      form={form}
      aria-label={`Change the sub-district of ${row.pincode}`}
      onSubmit={(values) => {
        const outside = values.target === OTHER;
        const call = outside ? client.pincodeOverride : client.pincodePrimary;
        return submitChange(form, call.route, onSending, async () => {
          await stepUp.run(
            () =>
              call({
                params: { pincode: row.pincode },
                body: {
                  stateCode: row.state.code,
                  subDistrictCode: Number(outside ? values.other : values.target),
                  reason: values.reason,
                },
              }),
            `Change the sub-district of ${row.pincode}`,
          );
          toasts.add({
            title: `${row.pincode} moved`,
            ...(chosen === null ? {} : { description: `Its sub-district is ${chosen.name} now.` }),
            tone: 'success',
          });
          // The row may leave the list, and the focus with it: the dialog closes on the new list.
          await refresh([client.areaPincodes]);
          onDone();
        });
      }}
    >
      <FormError />
      <RadioGroupFormField
        control={form.control}
        name="target"
        label="New sub-district"
        look="cards"
        isRequired
      >
        {row.subDistricts.map((one) => {
          const isNow = one.code === now?.code;
          const facts = [
            one.district.name,
            `${String(one.villages)} ${one.villages === 1 ? 'village' : 'villages'}`,
            isNow ? 'its sub-district now' : one.live ? 'live' : 'not live',
          ];
          return (
            <Radio
              key={one.code}
              value={String(one.code)}
              description={facts.join(' · ')}
              isDisabled={isNow}
            >
              {one.name}
            </Radio>
          );
        })}
        {canMoveOutside ? (
          <Radio value={OTHER} description={`Any other in ${row.state.name}, outside the data`}>
            Another sub-district
          </Radio>
        ) : null}
      </RadioGroupFormField>
      {target === OTHER ? (
        <AnotherSubDistrict
          control={form.control}
          state={row.state}
          inData={new Set(row.subDistricts.map((one) => one.code))}
          now={now?.code ?? null}
          district={district}
          onDistrict={setDistrict}
          onTarget={setOther}
        />
      ) : null}
      <Effect now={now} next={chosen} />
      <ReasonField
        control={form.control}
        description="Why it moves. It is kept with your name in the audit trail."
      />
      <FormActions isSubmitting={form.formState.isSubmitting} onDone={onDone} verb="Change" />
    </Form>
  );
}

function ChangeDialog({
  row,
  focusAfter,
  onClose,
}: {
  row: StatePincode | null;
  focusAfter: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  // The last pincode stays on the dialog while it leaves.
  const [last, setLast] = useState(row);
  if (row !== null && row !== last) setLast(row);
  const [isSending, setSending] = useState(false);
  return (
    <Dialog
      title={last === null ? 'Change the sub-district' : `Change ${last.pincode}`}
      description={
        last === null
          ? undefined
          : `Its orders in ${last.state.name} go to the hub of its sub-district: ${last.primary?.name ?? 'none'} now.`
      }
      isOpen={row !== null}
      focusAfter={focusAfter}
      onOpenChange={(open) => {
        if (!open && !isSending) onClose();
      }}
    >
      {last === null ? null : (
        <ChangeForm key={last.pincode} row={last} onDone={onClose} onSending={setSending} />
      )}
    </Dialog>
  );
}

// --- Pincodes ------------------------------------------------------------------------------------

/**
 * The two looks (D-531, D-536): "Looks right" takes "Needs a look" off, "Look again" puts it back
 * where the data has more than one sub-district to choose from.
 */
const LOOKS = {
  right: {
    route: 'pincodeLook',
    label: 'Looks right',
    name: (pincode: string) => `${pincode} looks right`,
    variant: 'secondary',
  },
  again: {
    route: 'pincodeLookAgain',
    label: 'Look again',
    name: (pincode: string) => `Look again at ${pincode}`,
    variant: 'ghost',
  },
} as const;

type Look = keyof typeof LOOKS;

/** The look a row offers now; none for one with a single place in the data. */
function lookOf(row: StatePincode): Look | null {
  if (row.review) return 'right';
  return row.subDistricts.length > 1 ? 'again' : null;
}

/** A look: one tap, no code; each row on its own, so a slow one does not hold the next. */
function LookButton({
  row,
  look: id,
  readAgain,
  statusRef,
}: {
  row: StatePincode;
  look: Look;
  /** Reads the list again, and gives its rows; `undefined` when it could not be read. */
  readAgain: () => Promise<readonly StatePincode[] | undefined>;
  statusRef: RefObject<HTMLParagraphElement | null>;
}) {
  const { route, label, name, variant } = LOOKS[id];
  const client = useAreasClient();
  const { toasts } = useDashboardAuth();
  const refresh = useAreaRefresh();
  const placeRef = useRef<HTMLSpanElement>(null);
  // The button leaves once its look is saved: a focus on it goes to the count, not to the page's top.
  useLayoutEffect(() => {
    const place = placeRef.current;
    return () => {
      if (place?.contains(document.activeElement)) statusRef.current?.focus();
    };
  }, [statusRef]);
  const look = useMutation({
    mutationFn: async () => {
      await client[route]({
        params: { pincode: row.pincode },
        body: { stateCode: row.state.code },
      });
      await refresh([client.areaPincodes]);
    },
    onError: async (error) => {
      const failure = toUiError(error, client[route].route);
      const went = await outcomeOf(failure, readAgain, (rows) => {
        const now = rows.find(({ pincode }) => pincode === row.pincode);
        return now === undefined ? undefined : now.review === (id === 'again');
      });
      // The row says it by now.
      if (went === 'done') return;
      toasts.add({
        title:
          went === 'unknown'
            ? `Not known whether ${row.pincode} was saved`
            : `${row.pincode} not saved`,
        description: failure.message,
        tone: 'error',
      });
    },
  });
  return (
    <span ref={placeRef}>
      <Button
        variant={variant}
        size="sm"
        aria-label={name(row.pincode)}
        isPending={look.isPending}
        onPress={() => {
          look.mutate();
        }}
      >
        {label}
      </Button>
    </span>
  );
}

const alsoIn = (states: readonly PlaceRef[]) =>
  states.length === 0 ? null : (
    <Badge tone="neutral">Also in {states.map((state) => state.name).join(', ')}</Badge>
  );

function PincodeCell({ pincode, children }: { pincode: string; children?: ReactNode }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-medium tabular-nums">{pincode}</span>
      {children}
    </span>
  );
}

function SearchPincode({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  return (
    <TextField
      label="Find a pincode"
      type="search"
      inputMode="numeric"
      value={value}
      onChange={onChange}
      startIcon={<SearchIcon size={20} />}
      autoComplete="off"
      className="sm:max-w-96"
    />
  );
}

export function PincodesTab({
  area,
  show,
  hrefs,
}: {
  area: SubDistrictArea;
  show: 'look' | 'all';
  /** The addresses of the filter's two choices. */
  hrefs: Readonly<Record<'look' | 'all', string>>;
}) {
  const client = useAreasClient();
  const canLook = useCan(logisticsPermissions.pincodeLook.name);
  const canChange = useCan(logisticsPermissions.pincodePrimary.name);
  const canMoveOutside = useCan(logisticsPermissions.pincodeOverride.name);
  const list = useQuery(
    client.areaPincodes.query({ params: { subDistrictCode: String(area.code) } }),
  );
  const refresh = useAreaRefresh();
  /** After a look with no answer: the rows as they are now, and the hub's count of them. */
  const readAgain = async () => {
    void refresh();
    // The list is on its way with the rest: no second read of it.
    const again = await list.refetch({ cancelRefetch: false });
    return again.isSuccess ? again.data.items : undefined;
  };
  const [search, setSearch] = useState('');
  const [changing, setChanging] = useState<StatePincode | null>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const all = list.data?.items ?? [];
  const toLook = all.filter((row) => row.review).length;
  const needle = search.trim();
  const rows = all.filter((row) => (show === 'all' || row.review) && row.pincode.includes(needle));
  /** A change has somewhere to go: another sub-district of the data, or any with the wider right. */
  const canMove = (row: StatePincode) =>
    canChange &&
    row.movable &&
    (canMoveOutside || row.subDistricts.some((one) => one.code !== row.primary?.code));
  const columns: DataColumn<StatePincode>[] = [
    {
      id: 'pincode',
      header: 'Pincode',
      isRowHeader: true,
      cell: (row) => (
        <PincodeCell pincode={row.pincode}>
          {row.review ? <Badge tone="warning">Needs a look</Badge> : null}
          {alsoIn(row.otherStates)}
        </PincodeCell>
      ),
    },
    {
      id: 'data',
      header: 'In the data',
      cell: (row) =>
        row.subDistricts.length === 0 ? (
          <span className="text-foreground-muted">None</span>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {row.subDistricts.map((one) => (
              <li key={one.code}>
                {one.name}{' '}
                <span className="text-foreground-muted">
                  {one.villages} {one.villages === 1 ? 'village' : 'villages'}
                </span>
              </li>
            ))}
          </ul>
        ),
    },
    {
      id: 'primary',
      header: 'Its sub-district',
      cell: (row) =>
        row.primary === null ? (
          <span className="text-foreground-muted">None</span>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{row.primary.name}</span>
              <LiveBadge live={row.primary.live} />
            </span>
            <span className="text-sm text-foreground-muted">
              {row.primaryBy === 'admin' ? 'Chosen by an Admin' : 'From the data'}
            </span>
          </div>
        ),
    },
    {
      id: 'actions',
      header: 'Actions',
      className: 'text-end',
      cell: (row) => {
        const look = canLook ? lookOf(row) : null;
        const button =
          look === null ? null : (
            <LookButton
              key={look}
              row={row}
              look={look}
              readAgain={readAgain}
              statusRef={statusRef}
            />
          );
        return !row.movable && row.primary !== null ? (
          <div className="flex flex-col items-end gap-2">
            {button}
            <p className="text-sm text-foreground-muted">
              {row.primary.name} serves it now: its Admin can move it.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap justify-end gap-2">
            {button}
            {canMove(row) ? (
              <Button
                variant="outline"
                size="sm"
                aria-label={`Change ${row.pincode}`}
                onPress={() => {
                  setChanging(row);
                }}
              >
                Change
              </Button>
            ) : null}
          </div>
        );
      },
    },
  ];
  const problem = <ReadProblem page={list} route={client.areaPincodes.route} what="The pincodes" />;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SearchPincode value={search} onChange={setSearch} />
        <Choices
          label="Show"
          countLabel="pincodes"
          items={[
            { id: 'all', label: 'All', href: hrefs.all, active: show === 'all' },
            {
              id: 'look',
              label: 'Needs a look',
              href: hrefs.look,
              active: show === 'look',
              count: toLook,
            },
          ]}
        />
      </div>
      {list.isLoadingError ? null : problem}
      {list.data === undefined ? null : (
        <p
          ref={statusRef}
          role="status"
          tabIndex={-1}
          className="text-sm text-foreground-muted focus:outline-none"
        >
          {pincodeCount(all.length)}.{' '}
          {toLook === 0 ? 'None needs a look.' : `${toLookWords(toLook)}.`}
        </p>
      )}
      <DataTable
        label="Pincodes"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.pincode}
        isLoading={list.isPending}
        loadingLabel="Loading the pincodes"
        {...(list.isLoadingError ? { error: problem } : {})}
        empty={
          needle !== ''
            ? 'No pincode here has these digits.'
            : show === 'look'
              ? 'Every pincode here has been looked at.'
              : 'No pincode of the data is in this sub-district.'
        }
      />
      <ChangeDialog
        row={changing}
        focusAfter={statusRef}
        onClose={() => {
          setChanging(null);
        }}
      />
    </div>
  );
}

// --- No mapping ----------------------------------------------------------------------------------

function MapForm({
  row,
  area,
  onDone,
  onSending,
}: {
  row: UnmappedPincode;
  area: SubDistrictArea;
  onDone: () => void;
  onSending: (isSending: boolean) => void;
}) {
  const client = useAreasClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const refresh = useAreaRefresh();
  const submitChange = useSubmitChange();
  const form = useZodForm(strictObject({ reason: reasonField }), { defaultValues: { reason: '' } });
  const effectId = useId();
  return (
    <Form
      form={form}
      aria-label={`Map ${row.pincode} here`}
      onSubmit={({ reason }) =>
        submitChange(form, client.pincodePrimary.route, onSending, async () => {
          await stepUp.run(
            () =>
              client.pincodePrimary({
                params: { pincode: row.pincode },
                body: { stateCode: row.state.code, subDistrictCode: area.code, reason },
              }),
            `Map ${row.pincode} to ${area.name}`,
          );
          toasts.add({
            title: `${row.pincode} mapped`,
            description: `Its sub-district is ${area.name} now.`,
            tone: 'success',
          });
          // The row leaves the list, and the focus with it: the dialog closes on the new list.
          await refresh([client.areaUnmapped]);
          onDone();
        })
      }
    >
      <FormError />
      <Effect id={effectId} now={null} next={area} />
      <ReasonField
        control={form.control}
        description="Why it belongs here. It is kept with your name in the audit trail."
        autoFocus
        describedBy={effectId}
      />
      <FormActions isSubmitting={form.formState.isSubmitting} onDone={onDone} verb="Map here" />
    </Form>
  );
}

function MapDialog({
  row,
  area,
  focusAfter,
  onClose,
}: {
  row: UnmappedPincode | null;
  area: SubDistrictArea;
  focusAfter: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const [last, setLast] = useState(row);
  if (row !== null && row !== last) setLast(row);
  const [isSending, setSending] = useState(false);
  return (
    <Dialog
      title={last === null ? 'Map here' : `Map ${last.pincode} to ${area.name}`}
      description={`The hub of ${area.name} serves it from now on.`}
      isOpen={row !== null}
      focusAfter={focusAfter}
      onOpenChange={(open) => {
        if (!open && !isSending) onClose();
      }}
    >
      {last === null ? null : (
        <MapForm
          key={last.pincode}
          row={last}
          area={area}
          onDone={onClose}
          onSending={setSending}
        />
      )}
    </Dialog>
  );
}

export function UnmappedTab({ area, state }: { area: SubDistrictArea; state: PlaceRef }) {
  const client = useAreasClient();
  const canMap = useCan(logisticsPermissions.pincodePrimary.name);
  const list = useQuery(
    client.areaUnmapped.query({ params: { subDistrictCode: String(area.code) } }),
  );
  const [search, setSearch] = useState('');
  const [mapping, setMapping] = useState<UnmappedPincode | null>(null);
  const introRef = useRef<HTMLParagraphElement>(null);
  const all = list.data?.items ?? [];
  const needle = search.trim();
  const rows = all.filter((row) => row.pincode.includes(needle));
  const retired = area.gaps.includes('retired');
  const columns: DataColumn<UnmappedPincode>[] = [
    {
      id: 'pincode',
      header: 'Pincode',
      isRowHeader: true,
      cell: (row) => <PincodeCell pincode={row.pincode}>{alsoIn(row.otherStates)}</PincodeCell>,
    },
    {
      id: 'actions',
      header: 'Actions',
      className: 'text-end',
      cell: (row) =>
        canMap && !retired ? (
          <Button
            variant="outline"
            size="sm"
            // The words on the button come first in its name (WCAG 2.5.3).
            aria-label={`Map here: ${row.pincode}`}
            onPress={() => {
              setMapping(row);
            }}
          >
            Map here
          </Button>
        ) : null,
    },
  ];
  const problem = <ReadProblem page={list} route={client.areaUnmapped.route} what="The pincodes" />;
  return (
    <div className="flex flex-col gap-4">
      <p ref={introRef} tabIndex={-1} className="text-foreground-muted focus:outline-none">
        The data has no sub-district for these pincodes of {state.name}, so no one there can order.
        Map the ones the hub of {area.name} can reach.
      </p>
      <SearchPincode value={search} onChange={setSearch} />
      {list.isLoadingError ? null : problem}
      <DataTable
        label="Pincodes with no mapping"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.pincode}
        isLoading={list.isPending}
        loadingLabel="Loading the pincodes with no mapping"
        {...(list.isLoadingError ? { error: problem } : {})}
        empty={
          needle === ''
            ? `Every pincode of ${state.name} has a sub-district.`
            : 'No pincode here has these digits.'
        }
      />
      {all.length > 0 ? (
        <p role="status" className="text-sm text-foreground-muted">
          {pincodeCount(all.length)} with no mapping in {state.name}.
        </p>
      ) : null}
      <MapDialog
        row={mapping}
        area={area}
        focusAfter={introRef}
        onClose={() => {
          setMapping(null);
        }}
      />
    </div>
  );
}
