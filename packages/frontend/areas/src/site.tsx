import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { Alert, Button, IconButton } from '@beautinique/frontend-components';
import {
  ErrorSummary,
  Form,
  FormError,
  SubmitButton,
  TextFormField,
  useZodForm,
} from '@beautinique/frontend-forms';
import { CloseIcon, PlusIcon } from '@beautinique/frontend-icons';
import {
  PINCODE,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_MAX,
  sitePincodeStand,
  type PincodePlaces,
  type PlaceRef,
  type StaffRole,
} from '@beautinique/shared-contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useFieldArray, useWatch, type UseFormReturn } from 'react-hook-form';
import { array, record, strictObject, string, type output } from 'zod';

import { LoadNewValues, useOpened } from './opened.tsx';
import { useSubmitChange, type FailedRoute, type StaffShort } from './parts.tsx';
import { useAreaRefresh, useAreasClient } from './provider.tsx';

// The record of a hub or of a main warehouse, and who works in it (D-529 rules 2 and 3): the same
// fields, each with the roles of its own staff list. The form says where the address's pincode is
// before it is saved, and the service refuses one of another state (D-537 rule 5).

/** What is filled in of a hub or a warehouse. */
export interface Site<R extends StaffRole = StaffRole> {
  name: string;
  addressLines: string[];
  pincode: string;
  phone: string;
  roster: { role: R; email: string }[];
}

/** A saved hub or warehouse, as both have it. */
export interface SavedSite<R extends StaffRole = StaffRole> extends Site<R> {
  updatedAt: string;
}

/** The place a hub or a warehouse is of, with its names: a warehouse's has no sub-district. */
export interface SiteOf {
  state: PlaceRef;
  district: PlaceRef;
  subDistrict?: PlaceRef;
}

// --- Where its pincode is ------------------------------------------------------------------------

const listWords = (names: readonly string[]) => [...new Set(names)].join(' and ');

/**
 * What to say of an address's pincode (D-537 rule 5): an error for one of another state, which does
 * not save; a warning for one of another district or sub-district, or one the data does not have;
 * nothing for one of the place itself.
 */
export function pincodeNote(
  places: PincodePlaces,
  what: 'hub' | 'warehouse',
  of: SiteOf,
): { tone: 'error' | 'warning'; text: string } | null {
  const stand = sitePincodeStand(places, {
    stateCode: of.state.code,
    districtCode: of.district.code,
    ...(of.subDistrict === undefined ? {} : { subDistrictCode: of.subDistrict.code }),
  });
  const { pincode } = places;
  const inState = places.states.find((one) => one.state.code === of.state.code)?.subDistricts ?? [];
  const check = 'Save it only if the address is right.';
  switch (stand) {
    case 'here':
      return null;
    case 'otherState':
      return {
        tone: 'error',
        text: `${pincode} is in ${listWords(places.states.map((one) => one.state.name))}. The address of this ${what} is in ${of.state.name}.`,
      };
    case 'otherDistrict':
      return {
        tone: 'warning',
        text: `The data has ${pincode} in ${listWords(inState.map((sub) => sub.district.name))}, not in ${of.district.name}. ${check}`,
      };
    case 'otherSubDistrict':
      return {
        tone: 'warning',
        text: `The data has ${pincode} in ${listWords(inState.map((sub) => sub.name))}, not in ${of.subDistrict?.name ?? 'this sub-district'}. ${check}`,
      };
    case 'unknown':
      return {
        tone: 'warning',
        text: `The data does not say where ${pincode} is. ${check}`,
      };
  }
}

/** The note under the pincode, once its six digits are in; a read that fails says nothing. */
function PincodeNote({
  pincode,
  what,
  of,
}: {
  pincode: string;
  what: 'hub' | 'warehouse';
  of: SiteOf;
}) {
  const client = useAreasClient();
  const isWhole = PINCODE.test(pincode);
  const places = useQuery({
    ...client.pincodePlaces.query({ params: { pincode } }),
    enabled: isWhole,
  });
  const note = isWhole && places.data !== undefined ? pincodeNote(places.data, what, of) : null;
  return note === null ? null : (
    <Alert tone={note.tone} live>
      {note.text}
    </Alert>
  );
}

// --- The form ------------------------------------------------------------------------------------

const line = (empty: string) =>
  string().trim().min(1, empty).max(120, 'Write 120 characters or less.');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The people of one role; a line left empty is no one. */
const people = array(
  strictObject({
    email: string()
      .trim()
      .toLowerCase()
      .max(254, 'Write 254 characters or less.')
      .refine((text) => text === '' || EMAIL.test(text), 'Write a whole email address.'),
  }),
)
  .max(STAFF_ROLE_MAX, `One role has at most ${String(STAFF_ROLE_MAX)} people.`)
  .superRefine((seats, context) => {
    const seen = new Set<string>();
    for (const [index, { email }] of seats.entries()) {
      if (email !== '' && seen.has(email)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'email'],
          message: 'This person is in this role already.',
        });
      }
      seen.add(email);
    }
  });

const siteForm = strictObject({
  name: line('Write the name.'),
  line1: line('Write the address.'),
  line2: string().trim().max(120, 'Write 120 characters or less.'),
  line3: string().trim().max(120, 'Write 120 characters or less.'),
  pincode: string().trim().regex(PINCODE, 'Write the six digits of the pincode.'),
  phone: string()
    .trim()
    .regex(/^\d{10,11}$/, 'Write the 10 or 11 digits, with no spaces.'),
  /** Each role's people, by role. */
  people: record(string(), people),
});
type SiteValues = output<typeof siteForm>;

const seatsOf = (site: Site | null, role: StaffRole) => {
  const seats = (site?.roster ?? [])
    .filter((seat) => seat.role === role)
    .map(({ email }) => ({ email }));
  return seats.length === 0 ? [{ email: '' }] : seats;
};

const changeOf = (site: SavedSite | null) => site?.updatedAt ?? null;

const valuesOf = (site: Site | null, roles: readonly StaffRole[]): SiteValues => ({
  name: site?.name ?? '',
  line1: site?.addressLines[0] ?? '',
  line2: site?.addressLines[1] ?? '',
  line3: site?.addressLines[2] ?? '',
  pincode: site?.pincode ?? '',
  phone: site?.phone ?? '',
  people: Object.fromEntries(roles.map((role) => [role, seatsOf(site, role)])),
});

/** The people of one role: an email a line, one more with "Add". */
function RoleFields({
  form,
  role,
}: {
  form: UseFormReturn<SiteValues, unknown, SiteValues>;
  role: StaffRole;
}) {
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: `people.${role}`,
  });
  const label = STAFF_ROLE_LABELS[role];
  // A removed line takes its button with it: the focus goes to "Add", not to the sheet's "Close".
  const add = useRef<HTMLButtonElement>(null);
  const removed = useRef(false);
  useEffect(() => {
    if (removed.current) add.current?.focus();
    removed.current = false;
  }, [fields.length]);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 font-medium">{label}</legend>
      {fields.map((field, index) => (
        <div key={field.id} className="flex items-end gap-2">
          <TextFormField
            control={form.control}
            name={`people.${role}.${String(index) as `${number}`}.email`}
            label={`${label} ${String(index + 1)}: email`}
            type="email"
            autoComplete="off"
            className="flex-1"
          />
          <IconButton
            variant="ghost"
            label={`Remove ${label} ${String(index + 1)}`}
            icon={<CloseIcon size={20} />}
            onPress={() => {
              removed.current = true;
              remove(index);
            }}
          />
        </div>
      ))}
      {fields.length >= STAFF_ROLE_MAX ? null : (
        <Button
          ref={add}
          variant="outline"
          size="sm"
          className="self-start"
          startIcon={<PlusIcon size={16} />}
          onPress={() => {
            append({ email: '' });
          }}
        >
          Add {label}
        </Button>
      )}
    </fieldset>
  );
}

export interface SiteFormProps<R extends StaffRole> {
  what: 'hub' | 'warehouse';
  of: SiteOf;
  /** The saved one, to edit; null to set one up. */
  site: SavedSite<R> | null;
  /** The roles of its staff list, in the order they show. */
  roles: readonly R[];
  route: FailedRoute;
  /**
   * Sends the record, with the last change it was opened with, and puts the answer in the page: the
   * form closes on it, and does not wait for the reads. What its staff list still asks for comes
   * back.
   */
  save: (
    site: Site<R> & { seen: string | null | undefined },
  ) => Promise<{ short: readonly StaffShort[] }>;
  onDone: () => void;
  /** While the record is on its way its sheet must stay: a failure must find its form. */
  onSending: (isSending: boolean) => void;
}

/** Makes or changes a hub or a warehouse: its address, its phone and its people. */
export function SiteForm<R extends StaffRole>({
  what,
  of,
  site,
  roles,
  route,
  save,
  onDone,
  onSending,
}: SiteFormProps<R>) {
  const { toasts } = useDashboardAuth();
  const client = useAreasClient();
  const refresh = useAreaRefresh();
  const submitChange = useSubmitChange();
  const form = useZodForm(siteForm, { defaultValues: valuesOf(site, roles) });
  const opened = useOpened({
    form,
    record: site,
    changeOf,
    valuesOf: (now) => valuesOf(now, roles),
    first: 'name',
    readAgain: () => refresh([client.area, client.areaDistrict]),
  });
  const pincode = useWatch({ control: form.control, name: 'pincode' });
  return (
    <Form
      form={form}
      aria-label={`The ${what} of ${(of.subDistrict ?? of.district).name}`}
      onSubmit={(values) =>
        submitChange(form, route, onSending, async () => {
          const saved = await opened.send((seen) =>
            save({
              name: values.name,
              addressLines: [values.line1, values.line2, values.line3].filter(
                (text) => text !== '',
              ),
              pincode: values.pincode,
              phone: values.phone,
              roster: roles.flatMap((role) =>
                (values.people[role] ?? [])
                  .filter(({ email }) => email !== '')
                  .map(({ email }) => ({ role, email })),
              ),
              seen,
            }),
          );
          toasts.add({
            title: what === 'hub' ? 'Hub saved' : 'Warehouse saved',
            ...(saved.short.length === 0 ? {} : { description: 'Its staff list is still short.' }),
            tone: 'success',
          });
          void refresh();
          onDone();
        })
      }
    >
      <ErrorSummary />
      <FormError />
      <LoadNewValues load={opened.load} />
      <TextFormField
        control={form.control}
        name="name"
        label="Name"
        autoComplete="off"
        isRequired
      />
      <TextFormField
        control={form.control}
        name="line1"
        label="Address line 1"
        autoComplete="off"
        isRequired
      />
      <TextFormField
        control={form.control}
        name="line2"
        label="Address line 2"
        autoComplete="off"
      />
      <TextFormField
        control={form.control}
        name="line3"
        label="Address line 3"
        autoComplete="off"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextFormField
          control={form.control}
          name="pincode"
          label="Pincode"
          inputMode="numeric"
          autoComplete="off"
          isRequired
        />
        <TextFormField
          control={form.control}
          name="phone"
          label="Phone"
          inputMode="numeric"
          autoComplete="off"
          isRequired
        />
      </div>
      <PincodeNote pincode={pincode.trim()} what={what} of={of} />
      {roles.map((role) => (
        <RoleFields key={role} form={form} role={role} />
      ))}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onPress={onDone} isDisabled={form.formState.isSubmitting}>
          Cancel
        </Button>
        <SubmitButton variant="primary">Save</SubmitButton>
      </div>
    </Form>
  );
}

/** A hub's or a warehouse's record and its people, read only. */
export function SiteRecord<R extends StaffRole>({
  site,
  roles,
}: {
  site: Site<R>;
  roles: readonly R[];
}) {
  const facts = [
    { term: 'Name', value: site.name },
    { term: 'Address', value: [...site.addressLines, site.pincode].join(', ') },
    { term: 'Phone', value: site.phone },
    ...roles.map((role) => {
      const emails = site.roster.filter((seat) => seat.role === role).map((seat) => seat.email);
      return {
        term: STAFF_ROLE_LABELS[role],
        value: emails.length === 0 ? 'No one yet' : emails.join(', '),
      };
    }),
  ];
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {facts.map(({ term, value }) => (
        <div key={term} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-sm text-foreground-muted">{term}</dt>
          <dd className="wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
