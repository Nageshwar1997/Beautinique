import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { Alert, Button, Dialog, FieldRow, IconButton } from '@beautinique/frontend-components';
import {
  CheckboxFormField,
  DateFormField,
  ErrorSummary,
  Form,
  FormError,
  MultiSelectFormField,
  SelectFormField,
  SubmitButton,
  TextFormField,
  useZodForm,
} from '@beautinique/frontend-forms';
import { CloseIcon, PlusIcon } from '@beautinique/frontend-icons';
import {
  DELIVERY_DAYS_MAX,
  DELIVERY_FEE_MAX,
  FREE_FROM_MAX,
  HOLIDAYS_MAX,
  HOLIDAY_DAY_MAX,
  HOLIDAY_DAY_MIN,
  HOLIDAY_NAME_MAX,
  PAY_ON_DELIVERY_MAX,
  WEEKDAYS,
  deliveryPromise,
  holidayNamesFit,
  type DeliveryChange,
  type DeliverySetting,
  type DeliverySettings,
  type DeliveryTerms,
  type Holiday,
  type Weekday,
} from '@beautinique/shared-contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  useFieldArray,
  useWatch,
  type FieldValues,
  type Path,
  type UseFormReturn,
} from 'react-hook-form';
import { array, boolean, enum as enumOf, strictObject, string } from 'zod';

import {
  SETTING_TEXT,
  clockWords,
  dayWords,
  daysWords,
  holidayDayWords,
  isSameArea,
  listOf,
  moneyWords,
  weekdayWords,
  wordsNow,
  type SingleSetting,
} from './delivery-words.ts';
import { ReasonField, reasonField, useSubmitChange, type FailedRoute } from './parts.tsx';

// Changing one delivery setting of an area (D-538 rules 2 and 5): its value here, or back to the one
// above, with the reason and a fresh code. A setting that moves the promise shows the new promise as
// it is chosen, counted by the same function as the service's.

export interface ChangeDeliveryProps {
  settings: DeliverySettings;
  route: FailedRoute;
  /**
   * Sends the change with its reason and code, and tells the person: the dialog closes after it.
   * `version` is that of the settings the form was opened with, not of a later read behind it.
   */
  onChange: (change: DeliveryChange, version: number, reason: string) => Promise<void>;
}

type FormProps = ChangeDeliveryProps & {
  onDone: () => void;
  /** While a change is on its way its dialog stays: a failure must find its form. */
  onSending: (isSending: boolean) => void;
};

// --- What every form has ---------------------------------------------------------------------------

/**
 * Checks fields again when a value they are compared with changes: react-hook-form checks the changed
 * field alone, so an error that is no longer true would stay on the other one.
 */
function useCheckAgain<T extends FieldValues>(
  form: UseFormReturn<T, unknown, T>,
  /** The fields with an error that another field can end. */
  wrong: readonly Path<T>[],
  /** The values they are compared with, as one text. */
  compared: string,
) {
  const names = wrong.join(' ');
  useEffect(() => {
    if (names !== '') void form.trigger(names.split(' ') as Path<T>[]);
  }, [form, names, compared]);
}

/** The areas inside this one that keep their own value of a setting, so this change is not for them. */
function KeepTheirOwn({
  settings,
  setting,
}: {
  settings: DeliverySettings;
  setting: SingleSetting;
}) {
  const { items, total } = settings.below;
  const names = items.filter((one) => one.settings.includes(setting)).map((one) => one.area.name);
  // The answer names only the first areas, so the ones after them may have their own value too.
  const more = total > items.length;
  if (names.length === 0 && !more) return null;
  const areas = names.length === 1 ? 'area' : 'areas';
  const who = more
    ? names.length === 0
      ? 'Some areas inside it may'
      : `At least ${String(names.length)} ${areas} inside it`
    : names.length <= 3
      ? listOf(names)
      : `${String(names.length)} areas inside it`;
  return (
    <p className="text-sm text-foreground-muted">
      {who} {names.length === 1 ? 'has its' : 'have their'} own value, which stays as it is.
    </p>
  );
}

/** The form's frame: its fields, the reason, and the ways out of it. */
function ChangeForm<T extends FieldValues & { reason: string }>({
  settings,
  setting,
  form,
  toChange,
  route,
  onChange,
  onDone,
  onSending,
  children,
}: FormProps & {
  setting: DeliverySetting;
  form: UseFormReturn<T, unknown, T>;
  /** The change the form's values make. */
  toChange: (values: T) => DeliveryChange;
  children: ReactNode;
}) {
  const submitChange = useSubmitChange();
  const [goingBack, setGoingBack] = useState(false);
  const [{ version }] = useState(settings);
  const busy = form.formState.isSubmitting || goingBack;
  const own = setting !== 'holidays' && isSameArea(settings[setting].from, settings.area);
  const above = own ? settings[setting].above : null;
  const send = (change: DeliveryChange, reason: string) =>
    submitChange(form, route, onSending, async () => {
      await onChange(change, version, reason);
      onDone();
    });
  return (
    <Form
      form={form}
      aria-label={`${SETTING_TEXT[setting].label} of ${settings.area.name}`}
      onSubmit={(values) => send(toChange(values), values.reason)}
    >
      <FormError />
      {children}
      {setting === 'holidays' ? null : <KeepTheirOwn settings={settings} setting={setting} />}
      <ReasonField
        control={form.control}
        description="Why you change it. It is kept with your name and both values in the audit trail."
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
        <Button variant="outline" onPress={onDone} isDisabled={busy}>
          Cancel
        </Button>
        {above === null || setting === 'holidays' ? null : (
          <Button
            variant="secondary"
            isPending={goingBack}
            isDisabled={form.formState.isSubmitting}
            onPress={() => {
              void (async () => {
                if (!(await form.trigger('reason' as never, { shouldFocus: true }))) return;
                setGoingBack(true);
                await send({ setting, value: null }, form.getValues().reason.trim());
                setGoingBack(false);
              })();
            }}
          >
            {`Use the value of ${above.from.name}`}
          </Button>
        )}
        <SubmitButton variant="primary" isDisabled={goingBack}>
          Change
        </SubmitButton>
      </div>
    </Form>
  );
}

type PromiseTerms = Pick<DeliveryTerms, 'times' | 'deliveryDays' | 'closedDays' | 'holidays'>;

/** What an order placed now would be promised with the values in the form. */
function PromisePreview({
  settings,
  terms,
}: {
  settings: DeliverySettings;
  /** The setting as the form has it. */
  terms: Partial<PromiseTerms>;
}) {
  const { clock } = useDashboardAuth();
  // The moment the form was opened: the preview moves with the form, not with the time.
  const [now] = useState(() => clock.now());
  const next = deliveryPromise(
    {
      times: settings.times.value,
      deliveryDays: settings.deliveryDays.value,
      closedDays: settings.closedDays.value,
      holidays: settings.holidays,
      ...terms,
    },
    now,
  );
  return (
    <Alert tone={next === null ? 'warning' : 'info'}>
      <span role="status">
        {next === null
          ? 'With this, no working day comes soon enough: no order would get a day.'
          : `With this, an order placed now arrives on ${dayWords(next.deliveryDay)}.`}
      </span>
    </Alert>
  );
}

// --- The fee ---------------------------------------------------------------------------------------

const WHOLE_RUPEES = /^\d{1,9}$/;

/** An amount in whole rupees, as typed; `max` is in paise, like the contract's. */
const rupeesText = (max: number) =>
  string()
    .trim()
    .regex(WHOLE_RUPEES, 'Write whole rupees, digits only, like 499.')
    .refine((text) => Number(text) * 100 <= max, `Write ${moneyWords(max)} or less.`);

const toRupees = (amount: number) => String(amount / 100);
const toPaise = (text: string) => Number(text) * 100;

const feeForm = strictObject({
  amount: rupeesText(DELIVERY_FEE_MAX),
  freeFrom: rupeesText(FREE_FROM_MAX),
  reason: reasonField,
});

function FeeForm(props: FormProps) {
  const { amount, freeFrom } = props.settings.fee.value;
  const form = useZodForm(feeForm, {
    defaultValues: { amount: toRupees(amount), freeFrom: toRupees(freeFrom), reason: '' },
  });
  return (
    <ChangeForm
      {...props}
      setting="fee"
      form={form}
      toChange={(values) => ({
        setting: 'fee',
        value: { amount: toPaise(values.amount), freeFrom: toPaise(values.freeFrom) },
      })}
    >
      <FieldRow className="sm:grid-cols-2">
        <TextFormField
          control={form.control}
          name="amount"
          label="Fee in ₹"
          description="0 is free for every order."
          inputMode="numeric"
          autoComplete="off"
          isRequired
        />
        <TextFormField
          control={form.control}
          name="freeFrom"
          label="Free from an order of ₹"
          description="An order of this amount or more pays no fee."
          inputMode="numeric"
          autoComplete="off"
          isRequired
        />
      </FieldRow>
    </ChangeForm>
  );
}

// --- The cut-off and the trip ----------------------------------------------------------------------

const HALF_HOURS = Array.from(
  { length: 48 },
  (_, index) =>
    `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 === 0 ? '00' : '30'}`,
);

/** Every half hour of the day, and the value now if it is not one of them. */
const timeOptions = (now: string) =>
  (HALF_HOURS.includes(now) ? HALF_HOURS : [...HALF_HOURS, now].sort()).map((time) => ({
    value: time,
    label: clockWords(time),
  }));

const timesForm = strictObject({
  cutOff: string('Choose the cut-off.'),
  trip: string('Choose when the trip leaves.'),
  reason: reasonField,
}).refine(({ cutOff, trip }) => cutOff <= trip, {
  path: ['trip'],
  error: 'The trip leaves at the cut-off or after it.',
});

function TimesForm(props: FormProps) {
  const { value } = props.settings.times;
  const form = useZodForm(timesForm, { defaultValues: { ...value, reason: '' } });
  const [cutOff, trip] = useWatch({ control: form.control, name: ['cutOff', 'trip'] });
  useCheckAgain(form, form.formState.errors.trip === undefined ? [] : ['trip'], cutOff);
  return (
    <ChangeForm
      {...props}
      setting="times"
      form={form}
      toChange={(values) => ({
        setting: 'times',
        value: { cutOff: values.cutOff, trip: values.trip },
      })}
    >
      <FieldRow className="sm:grid-cols-2">
        <SelectFormField
          control={form.control}
          name="cutOff"
          label="Cut-off"
          description="An order before it goes the same day."
          options={timeOptions(value.cutOff)}
          isRequired
        />
        <SelectFormField
          control={form.control}
          name="trip"
          label="Trip leaves at"
          description="From the warehouse to the hubs."
          options={timeOptions(value.trip)}
          isRequired
        />
      </FieldRow>
      <PromisePreview settings={props.settings} terms={{ times: { cutOff, trip } }} />
    </ChangeForm>
  );
}

// --- The days to deliver ---------------------------------------------------------------------------

const DAY_OPTIONS = Array.from({ length: DELIVERY_DAYS_MAX + 1 }, (_, days) => ({
  value: String(days),
  label: daysWords(days),
}));

const daysForm = strictObject({ days: string('Choose the days.'), reason: reasonField });

function DaysForm(props: FormProps) {
  const form = useZodForm(daysForm, {
    defaultValues: { days: String(props.settings.deliveryDays.value), reason: '' },
  });
  const days = useWatch({ control: form.control, name: 'days' });
  return (
    <ChangeForm
      {...props}
      setting="deliveryDays"
      form={form}
      toChange={(values) => ({ setting: 'deliveryDays', value: Number(values.days) })}
    >
      <SelectFormField
        control={form.control}
        name="days"
        label="An order arrives"
        options={DAY_OPTIONS}
        isRequired
      />
      <PromisePreview settings={props.settings} terms={{ deliveryDays: Number(days) }} />
    </ChangeForm>
  );
}

// --- The closed days -------------------------------------------------------------------------------

const WEEKDAY_OPTIONS = WEEKDAYS.map((day) => ({ value: day, label: weekdayWords(day) }));

const closedForm = strictObject({
  closed: array(enumOf(WEEKDAYS)).max(
    WEEKDAYS.length - 1,
    'Leave at least one day of the week open.',
  ),
  reason: reasonField,
});

/** In the order of the week, whatever the order they were chosen in. */
const inWeekOrder = (days: readonly Weekday[]) => WEEKDAYS.filter((day) => days.includes(day));

function ClosedDaysForm(props: FormProps) {
  const form = useZodForm(closedForm, {
    defaultValues: { closed: [...props.settings.closedDays.value], reason: '' },
  });
  const closed = useWatch({ control: form.control, name: 'closed' });
  return (
    <ChangeForm
      {...props}
      setting="closedDays"
      form={form}
      toChange={(values) => ({ setting: 'closedDays', value: inWeekOrder(values.closed) })}
    >
      <MultiSelectFormField
        control={form.control}
        name="closed"
        label="Closed every"
        description="With none chosen, every day of the week is open."
        placeholder="No day"
        options={WEEKDAY_OPTIONS}
      />
      <PromisePreview settings={props.settings} terms={{ closedDays: closed }} />
    </ChangeForm>
  );
}

// --- Paying on delivery ----------------------------------------------------------------------------

/** The number of an amount as typed, to compare; one that is none has its own error, and is NaN. */
const rupeesOf = (text: string) => (WHOLE_RUPEES.test(text) ? Number(text) : Number.NaN);

const payForm = strictObject({
  on: boolean(),
  max: rupeesText(PAY_ON_DELIVERY_MAX),
  firstOrderMax: rupeesText(PAY_ON_DELIVERY_MAX),
  reason: reasonField,
})
  .refine(({ max, firstOrderMax }) => !(rupeesOf(firstOrderMax) > rupeesOf(max)), {
    path: ['firstOrderMax'],
    error: 'A first order is not allowed more than the others.',
  })
  .refine(({ on, max }) => !on || rupeesOf(max) !== 0, {
    path: ['max'],
    error: 'Write more than 0, or take the tick away.',
  });

function PayForm(props: FormProps) {
  const { on, max, firstOrderMax } = props.settings.payOnDelivery.value;
  const form = useZodForm(payForm, {
    defaultValues: {
      on,
      max: toRupees(max),
      firstOrderMax: toRupees(firstOrderMax),
      reason: '',
    },
  });
  const { errors } = form.formState;
  const [isOn, most] = useWatch({ control: form.control, name: ['on', 'max'] });
  useCheckAgain(
    form,
    [
      ...(errors.max === undefined ? [] : (['max'] as const)),
      ...(errors.firstOrderMax === undefined ? [] : (['firstOrderMax'] as const)),
    ],
    `${String(isOn)} ${most}`,
  );
  return (
    <ChangeForm
      {...props}
      setting="payOnDelivery"
      form={form}
      toChange={(values) => ({
        setting: 'payOnDelivery',
        value: {
          on: values.on,
          max: toPaise(values.max),
          firstOrderMax: toPaise(values.firstOrderMax),
        },
      })}
    >
      <CheckboxFormField control={form.control} name="on">
        Customers can pay by UPI at the door
      </CheckboxFormField>
      <FieldRow className="sm:grid-cols-2">
        <TextFormField
          control={form.control}
          name="max"
          label="An order of up to ₹"
          description="A bigger order is paid online."
          inputMode="numeric"
          autoComplete="off"
          isRequired
        />
        <TextFormField
          control={form.control}
          name="firstOrderMax"
          label="A new customer's first, up to ₹"
          description="Until one order has reached them."
          inputMode="numeric"
          autoComplete="off"
          isRequired
        />
      </FieldRow>
    </ChangeForm>
  );
}

// --- The holidays ----------------------------------------------------------------------------------

const monthDay = (day: string) => day.slice(5);

const holidaysForm = strictObject({
  holidays: array(
    strictObject({
      name: string()
        .trim()
        .min(1, 'Write its name.')
        .max(HOLIDAY_NAME_MAX, `Write ${String(HOLIDAY_NAME_MAX)} characters or less.`),
      date: string('Choose the day.')
        .min(1, 'Choose the day.')
        // A year typed as 26 is the year 26: a day that never comes.
        .refine((day) => day === '' || day >= '1000', 'Write the year in full, like 2026.')
        .refine(
          (day) => day < '1000' || (day >= HOLIDAY_DAY_MIN && day <= HOLIDAY_DAY_MAX),
          `Choose a day from ${HOLIDAY_DAY_MIN.slice(0, 4)} to ${HOLIDAY_DAY_MAX.slice(0, 4)}.`,
        ),
      yearly: boolean(),
    }),
  )
    .max(HOLIDAYS_MAX, `One area has at most ${String(HOLIDAYS_MAX)} holidays.`)
    .superRefine((holidays, context) => {
      if (!holidayNamesFit(holidays)) {
        context.addIssue({
          code: 'custom',
          path: [holidays.length - 1, 'name'],
          message: 'The names are too long together. Make some of them shorter.',
        });
      }
      // The same day twice, as the contract's `hasHolidayTwice` says it, told at the later row.
      const everyYear = new Set<string>();
      const once = new Set<string>();
      const onceDays = new Set<string>();
      for (const [index, { date, yearly }] of holidays.entries()) {
        if (date === '') continue;
        const day = monthDay(date);
        if (everyYear.has(day) || (yearly ? onceDays.has(day) : once.has(date))) {
          context.addIssue({
            code: 'custom',
            path: [index, 'date'],
            message: 'This day is in the list already.',
          });
        }
        if (yearly) everyYear.add(day);
        else {
          once.add(date);
          onceDays.add(day);
        }
      }
    }),
  reason: reasonField,
});

/** An area's own holidays: those of the areas above are not its to change. */
export const ownHolidays = ({ holidays, area }: DeliverySettings): Holiday[] =>
  holidays
    .filter((holiday) => isSameArea(holiday.from, area))
    .map(({ name, date, yearly }) => ({ name, date, yearly }));

function HolidaysForm(props: FormProps) {
  const { settings } = props;
  const form = useZodForm(holidaysForm, {
    defaultValues: { holidays: ownHolidays(settings), reason: '' },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'holidays' });
  const watched = useWatch({ control: form.control, name: 'holidays' });
  const { errors } = form.formState;
  useCheckAgain(
    form,
    fields.flatMap((_, index) =>
      (['name', 'date'] as const)
        .filter((part) => errors.holidays?.[index]?.[part] !== undefined)
        .map((part) => `holidays.${String(index) as `${number}`}.${part}` as const),
    ),
    JSON.stringify(watched),
  );
  // A removed row takes its focused button with it: the focus goes on to the next row's, else to the
  // one before, else to "Add a holiday".
  const rows = useRef<HTMLDivElement>(null);
  const removed = useRef<number | null>(null);
  useEffect(() => {
    if (removed.current === null) return;
    const buttons = rows.current?.querySelectorAll<HTMLElement>('[data-remove]') ?? [];
    const next = buttons[Math.min(removed.current, buttons.length - 1)];
    (next ?? rows.current?.querySelector<HTMLElement>('[data-add]'))?.focus();
    removed.current = null;
  }, [fields.length]);
  const above = settings.holidays.filter((holiday) => !isSameArea(holiday.from, settings.area));
  return (
    <ChangeForm
      {...props}
      setting="holidays"
      form={form}
      toChange={(values) => ({ setting: 'holidays', value: values.holidays })}
    >
      <ErrorSummary />
      {above.length === 0 ? null : (
        <p className="text-sm text-foreground-muted">
          Closed here too:{' '}
          {listOf(
            above.map(
              (holiday) =>
                `${holiday.name} (${holidayDayWords(holiday)}, from ${holiday.from.name})`,
            ),
          )}
          .
        </p>
      )}
      {fields.length === 0 ? (
        <p className="text-sm text-foreground-muted">
          {settings.area.name} has no holiday of its own.
        </p>
      ) : null}
      <div ref={rows} className="flex flex-col gap-5">
        {fields.map((field, index) => {
          const number = String(index + 1);
          const row = `holidays.${String(index) as `${number}`}` as const;
          return (
            <fieldset
              key={field.id}
              className="flex flex-col gap-3 rounded-lg border border-border p-4"
            >
              <legend className="px-1 text-sm font-medium">Holiday {number}</legend>
              <FieldRow className="sm:grid-cols-2">
                <TextFormField
                  control={form.control}
                  name={`${row}.name`}
                  label="Name"
                  autoComplete="off"
                  isRequired
                />
                <DateFormField control={form.control} name={`${row}.date`} label="Day" isRequired />
              </FieldRow>
              <div className="flex items-center justify-between gap-3">
                <CheckboxFormField control={form.control} name={`${row}.yearly`}>
                  On this day every year
                </CheckboxFormField>
                <IconButton
                  variant="ghost"
                  label={`Remove holiday ${number}`}
                  icon={<CloseIcon size={20} />}
                  data-remove=""
                  onPress={() => {
                    removed.current = index;
                    remove(index);
                  }}
                />
              </div>
            </fieldset>
          );
        })}
        {fields.length >= HOLIDAYS_MAX ? null : (
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            startIcon={<PlusIcon size={16} />}
            data-add=""
            onPress={() => {
              append({ name: '', date: '', yearly: false });
            }}
          >
            Add a holiday
          </Button>
        )}
      </div>
      <PromisePreview
        settings={settings}
        terms={{
          // A row with no day yet closes nothing.
          holidays: [...above, ...watched.filter((holiday) => Boolean(holiday.date))],
        }}
      />
    </ChangeForm>
  );
}

// --- The dialog ------------------------------------------------------------------------------------

const FORMS: Readonly<Record<DeliverySetting, (props: FormProps) => ReactNode>> = {
  fee: FeeForm,
  times: TimesForm,
  deliveryDays: DaysForm,
  closedDays: ClosedDaysForm,
  payOnDelivery: PayForm,
  holidays: HolidaysForm,
};

/** What is in force now, and what a change of it here means. */
function describe(settings: DeliverySettings, setting: DeliverySetting): string {
  const { area } = settings;
  if (setting === 'holidays') {
    return area.level === 'india'
      ? 'No trip and no delivery on these days, all over India.'
      : `Days closed in ${area.name}, on top of those of the areas above it.`;
  }
  const { from } = settings[setting];
  const now = `Now: ${wordsNow(settings, setting)}`;
  if (area.level === 'india') return `${now}. In force wherever an area has no value of its own.`;
  return isSameArea(from, area)
    ? `${now}. Set for ${area.name}.`
    : `${now}, from ${from.name}. A change here is for ${area.name} alone.`;
}

/** Changes one setting of an area; closed with `setting` null. */
export function ChangeDeliveryDialog({
  setting,
  onClose,
  ...props
}: ChangeDeliveryProps & { setting: DeliverySetting | null; onClose: () => void }) {
  // The last setting stays on the dialog while it leaves.
  const [last, setLast] = useState(setting);
  if (setting !== null && setting !== last) setLast(setting);
  const [isSending, setSending] = useState(false);
  const Fields = last === null ? null : FORMS[last];
  return (
    <Dialog
      title={
        last === null
          ? 'Change a delivery setting'
          : `${SETTING_TEXT[last].label}: ${props.settings.area.name}`
      }
      description={last === null ? undefined : describe(props.settings, last)}
      size={last === 'holidays' ? 'lg' : 'md'}
      isOpen={setting !== null}
      onOpenChange={(open) => {
        if (!open && !isSending) onClose();
      }}
    >
      {Fields === null ? null : (
        <Fields key={last} {...props} onDone={onClose} onSending={setSending} />
      )}
    </Dialog>
  );
}
