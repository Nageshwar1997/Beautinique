import { useStaffAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import { Card } from '@beautinique/frontend-app-shell';
import { Alert, Button, Dialog, IconButton, Link, Sheet } from '@beautinique/frontend-components';
import {
  Form,
  FormError,
  SubmitButton,
  TextFormField,
  useZodForm,
} from '@beautinique/frontend-forms';
import { CloseIcon, PlusIcon, SuccessIcon, WarningIcon } from '@beautinique/frontend-icons';
import {
  HUB_STAFF_ROLES,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_MAX,
  logisticsPermissions,
  type Hub,
  type HubStaffRole,
  type SubDistrictArea,
} from '@beautinique/shared-contracts';
import { useState } from 'react';
import { useFieldArray, type UseFormReturn } from 'react-hook-form';
import { array, strictObject, string, type output } from 'zod';

import { useAdminClient } from './admin.tsx';
import {
  LiveBadge,
  ReasonField,
  SwitchBadge,
  gapLines,
  reasonField,
  submitChange,
  useAreaRefresh,
} from './area-parts.tsx';

// The hub of a sub-district (D-534 rule 2): its switch, whether it is live, what it lacks, its
// record and its staff. The switch goes on only once nothing is missing; the service checks it
// again. A hub that is on and falls short stays on, with a warning (D-022).

// --- The switch --------------------------------------------------------------------------------

function SwitchForm({ area, onDone }: { area: SubDistrictArea; onDone: () => void }) {
  const client = useAdminClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const refresh = useAreaRefresh();
  const form = useZodForm(strictObject({ reason: reasonField }), { defaultValues: { reason: '' } });
  const on = !area.switch.on;
  const verb = on ? 'Turn on' : 'Turn off';
  return (
    <Form
      form={form}
      aria-label={`${verb} ${area.name}`}
      onSubmit={({ reason }) =>
        submitChange(form, client.areaSwitch.route, async () => {
          const after = await stepUp.run(
            () =>
              client.areaSwitch({
                params: { subDistrictCode: String(area.code) },
                body: { on, reason },
              }),
            `${verb} ${area.name}`,
          );
          toasts.add({
            title: after.switch.on ? 'Sub-district turned on' : 'Sub-district turned off',
            description: `${area.name} is ${after.live ? 'live' : 'not live'} now.`,
            tone: 'success',
          });
          await refresh();
          onDone();
        })
      }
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

function SwitchDialog({
  area,
  hub,
  isOpen,
  onOpenChange,
}: {
  area: SubDistrictArea;
  hub: Hub | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const on = !area.switch.on;
  const lacks = gapLines(area, hub);
  const close = () => {
    onOpenChange(false);
  };
  return (
    <Dialog
      title={`${on ? 'Turn on' : 'Turn off'} ${area.name}`}
      description={
        on
          ? 'It goes live when its district and its state are on too: then its pincodes can order.'
          : 'No new order comes from the pincodes it serves until it is on again.'
      }
      isOpen={isOpen}
      onOpenChange={onOpenChange}
    >
      {on && lacks.length > 0 ? (
        <div className="flex flex-col gap-4">
          <Alert tone="warning" title="Not ready to turn on">
            <ul className="list-disc ps-5">
              {lacks.map(({ gap, text }) => (
                <li key={gap}>{text}</li>
              ))}
            </ul>
          </Alert>
          <Button variant="outline" className="self-end" onPress={close}>
            Got it
          </Button>
        </div>
      ) : (
        <SwitchForm area={area} onDone={close} />
      )}
    </Dialog>
  );
}

// --- The record and the staff --------------------------------------------------------------------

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

const hubForm = strictObject({
  name: line('Write the name of the hub.'),
  line1: line('Write the address.'),
  line2: string().trim().max(120, 'Write 120 characters or less.'),
  line3: string().trim().max(120, 'Write 120 characters or less.'),
  pincode: string()
    .trim()
    .regex(/^[1-9]\d{5}$/, 'Write the six digits of the pincode.'),
  phone: string()
    .trim()
    .regex(/^\d{10,11}$/, 'Write the 10 or 11 digits, with no spaces.'),
  hubManager: people,
  hubOperations: people,
  deliveryPartner: people,
});
type HubValues = output<typeof hubForm>;

const seatsOf = (hub: Hub | null, role: HubStaffRole) => {
  const seats = (hub?.roster ?? [])
    .filter((seat) => seat.role === role)
    .map(({ email }) => ({ email }));
  return seats.length === 0 ? [{ email: '' }] : seats;
};

/** The people of one role: an email a line, one more with "Add". */
function RoleFields({
  form,
  role,
}: {
  form: UseFormReturn<HubValues, unknown, HubValues>;
  role: HubStaffRole;
}) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: role });
  const label = STAFF_ROLE_LABELS[role];
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 font-medium">{label}</legend>
      {fields.map((field, index) => (
        <div key={field.id} className="flex items-end gap-2">
          <TextFormField
            control={form.control}
            name={`${role}.${String(index) as `${number}`}.email`}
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
              remove(index);
            }}
          />
        </div>
      ))}
      {fields.length >= STAFF_ROLE_MAX ? null : (
        <Button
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

function HubForm({
  area,
  hub,
  onDone,
}: {
  area: SubDistrictArea;
  hub: Hub | null;
  onDone: () => void;
}) {
  const client = useAdminClient();
  const { toasts } = useStaffAuth();
  const refresh = useAreaRefresh();
  const form = useZodForm(hubForm, {
    defaultValues: {
      name: hub?.name ?? '',
      line1: hub?.addressLines[0] ?? '',
      line2: hub?.addressLines[1] ?? '',
      line3: hub?.addressLines[2] ?? '',
      pincode: hub?.pincode ?? '',
      phone: hub?.phone ?? '',
      hubManager: seatsOf(hub, 'hubManager'),
      hubOperations: seatsOf(hub, 'hubOperations'),
      deliveryPartner: seatsOf(hub, 'deliveryPartner'),
    },
  });
  return (
    <Form
      form={form}
      aria-label={`The hub of ${area.name}`}
      onSubmit={(values) =>
        submitChange(form, client.hubSave.route, async () => {
          const saved = await client.hubSave({
            params: { subDistrictCode: String(area.code) },
            body: {
              name: values.name,
              addressLines: [values.line1, values.line2, values.line3].filter(
                (text) => text !== '',
              ),
              pincode: values.pincode,
              phone: values.phone,
              roster: HUB_STAFF_ROLES.flatMap((role) =>
                values[role]
                  .filter(({ email }) => email !== '')
                  .map(({ email }) => ({ role, email })),
              ),
            },
          });
          toasts.add({
            title: 'Hub saved',
            ...(saved.short.length === 0 ? {} : { description: 'Its staff list is still short.' }),
            tone: 'success',
          });
          await refresh();
          onDone();
        })
      }
    >
      <FormError />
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
      {HUB_STAFF_ROLES.map((role) => (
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

/** A hub's record and its people, read only. */
function HubRecord({ hub }: { hub: Hub }) {
  const facts = [
    { term: 'Name', value: hub.name },
    { term: 'Address', value: [...hub.addressLines, hub.pincode].join(', ') },
    { term: 'Phone', value: hub.phone },
    ...HUB_STAFF_ROLES.map((role) => {
      const emails = hub.roster.filter((seat) => seat.role === role).map((seat) => seat.email);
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

/** What stands between the hub and going live, each with its way out where the page has one. */
function Readiness({
  area,
  hub,
  lookHref,
}: {
  area: SubDistrictArea;
  hub: Hub | null;
  lookHref: string;
}) {
  const lacks = gapLines(area, hub);
  const { on } = area.switch;
  if (lacks.length === 0) {
    const text = area.live
      ? 'Orders come in from the pincodes it serves.'
      : on
        ? 'It goes live when its district and its state are on too.'
        : 'Everything is in place: it can be turned on.';
    return (
      <p className="flex items-start gap-2 text-sm">
        <SuccessIcon size={20} className="shrink-0 text-success-subtle-foreground" />
        {text}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className={on ? 'text-warning-subtle-foreground' : 'text-foreground-muted'}>
        {on ? 'It stays on, but it falls short:' : 'Before it can be turned on:'}
      </p>
      <ul className="flex flex-col gap-1.5">
        {lacks.map(({ gap, text }) => (
          <li key={gap} className="flex items-start gap-2">
            <WarningIcon size={20} className="shrink-0 text-warning-subtle-foreground" />
            {gap === 'pincodesToLook' ? <Link href={lookHref}>{text}</Link> : <span>{text}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HubCard({
  area,
  hub,
  lookHref,
}: {
  area: SubDistrictArea;
  hub: Hub | null;
  /** The page's list of the pincodes that need a look. */
  lookHref: string;
}) {
  const canSwitch = useCan(logisticsPermissions.subDistrictSwitch.name);
  const canManage = useCan(logisticsPermissions.hubManage.name);
  const [switching, setSwitching] = useState(false);
  const [editing, setEditing] = useState(false);
  const retired = area.gaps.includes('retired');
  const editLabel = hub === null ? 'Set up the hub' : 'Edit';
  return (
    <Card
      title="Hub"
      index={0}
      headingLevel={2}
      aside={
        <span className="flex gap-1.5">
          <SwitchBadge on={area.switch.on} />
          <LiveBadge live={area.live} />
        </span>
      }
    >
      <Readiness area={area} hub={hub} lookHref={lookHref} />
      {hub === null ? null : <HubRecord hub={hub} />}
      <div className="flex flex-wrap gap-2">
        {canSwitch ? (
          <Button
            // The page's next step is the filled button: the hub first, then its switch.
            variant={area.switch.on || area.gaps.length > 0 ? 'outline' : 'primary'}
            onPress={() => {
              setSwitching(true);
            }}
          >
            {area.switch.on ? 'Turn off' : 'Turn on'}
          </Button>
        ) : null}
        {canManage && !retired ? (
          <Button
            variant={hub === null ? 'primary' : 'outline'}
            onPress={() => {
              setEditing(true);
            }}
          >
            {editLabel}
          </Button>
        ) : null}
      </div>
      <SwitchDialog area={area} hub={hub} isOpen={switching} onOpenChange={setSwitching} />
      <Sheet
        title={hub === null ? 'Set up the hub' : 'Edit the hub'}
        description="Where it is, and who works in it. Each person signs in with their own email."
        isOpen={editing}
        onOpenChange={setEditing}
      >
        <HubForm
          area={area}
          hub={hub}
          onDone={() => {
            setEditing(false);
          }}
        />
      </Sheet>
    </Card>
  );
}
