import { toUiError } from '@beautinique/frontend-api-client';
import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { LoadNewValues, lastChange, useOpened } from '@beautinique/frontend-areas';
import { useStaffAuth, useStaffSession } from '@beautinique/frontend-auth-ui';
import {
  Badge,
  Button,
  Dialog,
  Radio,
  Skeleton,
  TextArea,
  type BadgeTone,
} from '@beautinique/frontend-components';
import {
  DateFormField,
  Form,
  FormError,
  RadioGroupFormField,
  SelectFormField,
  SubmitButton,
  TextFormField,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { PlusIcon } from '@beautinique/frontend-icons';
import { formatDate } from '@beautinique/shared-clock';
import {
  LEGAL_DAY_MAX,
  LEGAL_DAY_MIN,
  LEGAL_NAME_MAX,
  LEGAL_NOTE_MAX,
  LEGAL_NUMBER_MAX,
  LEGAL_STATUSES,
  type LegalChecklist,
  type LegalItem,
  type LegalStatus,
} from '@beautinique/shared-contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import {
  useController,
  useFormState,
  type Control,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form';
import { enum as enumOf, strictObject, string } from 'zod';

import { useSuperAdminClient } from './super-admin.tsx';

// A state's legal checklist (D-134, D-541 rule 8): what is asked before a state works for real, as
// dummy records. It stops no switch, needs no code, and every change is in the audit trail.

const STATUS: Readonly<Record<LegalStatus, { label: string; tone: BadgeTone }>> = Object.freeze({
  notStarted: { label: 'Not started', tone: 'neutral' },
  applied: { label: 'Applied', tone: 'info' },
  done: { label: 'Done', tone: 'success' },
});

type Failed = Parameters<typeof toUiError>[1];

/** Runs a change of the checklist; a failure of the server goes to its form. */
async function send<T extends FieldValues>(
  form: UseFormReturn<T, unknown, T>,
  route: Failed,
  onSending: (isSending: boolean) => void,
  work: () => Promise<void>,
) {
  onSending(true);
  try {
    await work();
  } catch (error) {
    const failure = toUiError(error, route);
    applyServerErrors(form, {
      message: failure.message,
      fieldErrors: failure.fieldErrors,
      requestId: failure.requestId ?? null,
    });
  } finally {
    onSending(false);
  }
}

function Buttons({ save, onCancel }: { save: string; onCancel: () => void }) {
  const { isSubmitting } = useFormState();
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button variant="outline" onPress={onCancel} isDisabled={isSubmitting}>
        Cancel
      </Button>
      <SubmitButton variant="primary">{save}</SubmitButton>
    </div>
  );
}

interface FormProps {
  code: string;
  onDone: () => void;
  onSending: (isSending: boolean) => void;
}

/** What every change of the checklist does once it is saved: the answer is the whole list. */
function useSaved(code: string) {
  const client = useSuperAdminClient();
  const queryClient = useQueryClient();
  const { toasts } = useStaffAuth();
  return (after: LegalChecklist, title: string, description: string) => {
    queryClient.setQueryData(client.legal.query({ params: { stateCode: code } }).queryKey, after);
    toasts.add({ title, description, tone: 'success' });
  };
}

// --- An item ---------------------------------------------------------------------------------------

const itemSchema = strictObject({
  status: enumOf(LEGAL_STATUSES, 'Choose one.'),
  number: string()
    .trim()
    .max(LEGAL_NUMBER_MAX, `The number is ${String(LEGAL_NUMBER_MAX)} characters or less.`),
  validUntil: string()
    // A year typed as 27 is the year 27: long over before it is saved.
    .refine((day) => day >= '1000', 'Write the year in full, like 2027.')
    .refine(
      (day) => day < '1000' || (day >= LEGAL_DAY_MIN && day <= LEGAL_DAY_MAX),
      `Choose a day from ${LEGAL_DAY_MIN.slice(0, 4)} to ${LEGAL_DAY_MAX.slice(0, 4)}.`,
    )
    .nullable(),
  note: string()
    .trim()
    .max(LEGAL_NOTE_MAX, `The note is ${String(LEGAL_NOTE_MAX)} characters or less.`),
});
type ItemValues = (typeof itemSchema)['_output'];

function NoteField({ control }: { control: Control<ItemValues, unknown, ItemValues> }) {
  const { field, fieldState } = useController({ control, name: 'note' });
  return (
    <TextArea
      label="Note"
      maxLength={LEGAL_NOTE_MAX}
      name={field.name}
      value={field.value}
      onChange={field.onChange}
      onBlur={field.onBlur}
      textAreaRef={field.ref}
      {...(fieldState.error?.message === undefined
        ? {}
        : { errorMessage: fieldState.error.message })}
    />
  );
}

const changeOf = (item: LegalItem) => item.changedAt;

const valuesOf = (item: LegalItem): ItemValues => ({
  status: item.status,
  number: item.number ?? '',
  validUntil: item.validUntil,
  note: item.note ?? '',
});

const orNull = (text: string) => (text === '' ? null : text);

function ItemForm({ code, item, onDone, onSending }: FormProps & { item: LegalItem }) {
  const client = useSuperAdminClient();
  const queryClient = useQueryClient();
  const saved = useSaved(code);
  const form = useZodForm(itemSchema, { defaultValues: valuesOf(item) });
  const opened = useOpened({
    form,
    record: item,
    changeOf,
    valuesOf,
    first: 'number',
    readAgain: () => queryClient.invalidateQueries({ queryKey: client.legal.routeKey }),
  });
  return (
    <Form
      form={form}
      aria-label={`Fill in ${item.name}`}
      onSubmit={({ status, number, validUntil, note }) =>
        send(form, client.legalChange.route, onSending, async () => {
          const after = await opened.send(() =>
            client.legalChange({
              params: { stateCode: code, itemId: item.id },
              body: {
                status,
                number: orNull(number),
                validUntil,
                note: orNull(note),
                seen: opened.seen,
              },
            }),
          );
          saved(after, 'Checklist saved', `${item.name}: ${STATUS[status].label}.`);
          onDone();
        })
      }
    >
      <FormError />
      <LoadNewValues load={opened.load} />
      <RadioGroupFormField control={form.control} name="status" label="Status">
        {LEGAL_STATUSES.map((status) => (
          <Radio key={status} value={status}>
            {STATUS[status].label}
          </Radio>
        ))}
      </RadioGroupFormField>
      <TextFormField
        control={form.control}
        name="number"
        label="Number"
        description="A dummy one, never the number of a real registration."
        autoComplete="off"
      />
      <DateFormField control={form.control} name="validUntil" label="Valid until" />
      <NoteField control={form.control} />
      <Buttons save="Save" onCancel={onDone} />
    </Form>
  );
}

function Item({
  item,
  self,
  onEdit,
  onRemove,
}: {
  item: LegalItem;
  self: string;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { label, tone } = STATUS[item.status];
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium">{item.name}</h4>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={tone} dot>
            {label}
          </Badge>
          <Button variant="outline" size="sm" aria-label={`Fill in ${item.name}`} onPress={onEdit}>
            Fill in
          </Button>
          {item.added ? (
            <Button variant="ghost" size="sm" aria-label={`Remove ${item.name}`} onPress={onRemove}>
              Remove
            </Button>
          ) : null}
        </div>
      </div>
      {item.number === null && item.validUntil === null ? null : (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {item.number === null ? null : (
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="break-all">{item.number}</span>
              <Badge tone="warning">DUMMY</Badge>
            </span>
          )}
          {item.validUntil === null ? null : (
            <span className="text-foreground-muted">
              Valid until {formatDate(new Date(`${item.validUntil}T00:00:00+05:30`))}
            </span>
          )}
        </p>
      )}
      {item.note === null ? null : (
        <p className="text-sm break-words whitespace-pre-line">{item.note}</p>
      )}
      <p className="text-xs text-foreground-muted">{lastChange(item, self)}</p>
    </li>
  );
}

// --- An item of the state's own people -------------------------------------------------------------

/** The choice that is the state itself; a district's is its LGD code. */
const OF_STATE = 'state';

const addSchema = strictObject({
  name: string()
    .trim()
    .min(1, 'Write a name.')
    .max(LEGAL_NAME_MAX, `The name is ${String(LEGAL_NAME_MAX)} characters or less.`),
  of: string(),
});

function AddForm({
  code,
  checklist,
  onDone,
  onSending,
}: FormProps & { checklist: LegalChecklist }) {
  const client = useSuperAdminClient();
  const saved = useSaved(code);
  const form = useZodForm(addSchema, { defaultValues: { name: '', of: OF_STATE } });
  const options = checklist.areas.map(({ district }) =>
    district === null
      ? { value: OF_STATE, label: `The whole of ${checklist.state.name}` }
      : { value: String(district.code), label: district.name },
  );
  return (
    <Form
      form={form}
      aria-label="Add an item"
      onSubmit={({ name, of }) =>
        send(form, client.legalAdd.route, onSending, async () => {
          const after = await client.legalAdd({
            params: { stateCode: code },
            body: { name, districtCode: of === OF_STATE ? null : Number(of) },
          });
          saved(after, 'Item added', `${name} is on the checklist.`);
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
      <SelectFormField
        control={form.control}
        name="of"
        label="Of"
        description="The state, or one of its districts with a warehouse."
        options={options}
        isRequired
      />
      <Buttons save="Add" onCancel={onDone} />
    </Form>
  );
}

const removeSchema = strictObject({});

function RemoveForm({ code, item, onDone, onSending }: FormProps & { item: LegalItem }) {
  const client = useSuperAdminClient();
  const saved = useSaved(code);
  const form = useZodForm(removeSchema, { defaultValues: {} });
  return (
    <Form
      form={form}
      aria-label={`Remove ${item.name}`}
      onSubmit={() =>
        send(form, client.legalRemove.route, onSending, async () => {
          const after = await client.legalRemove({ params: { stateCode: code, itemId: item.id } });
          saved(after, 'Item removed', `${item.name} is off the checklist.`);
          onDone();
        })
      }
    >
      <FormError />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onPress={onDone} isDisabled={form.formState.isSubmitting}>
          Cancel
        </Button>
        <SubmitButton variant="destructive">Remove</SubmitButton>
      </div>
    </Form>
  );
}

// --- The tab ---------------------------------------------------------------------------------------

type Open = { kind: 'add' } | { kind: 'edit' | 'remove'; item: LegalItem };

const titleOf = (open: Open) =>
  open.kind === 'add'
    ? 'Add an item'
    : open.kind === 'edit'
      ? open.item.name
      : `Remove ${open.item.name}`;

const ABOUT: Readonly<Record<Open['kind'], string>> = {
  add: 'Something more to have in place, for the state or for one of its districts.',
  edit: 'A dummy record: nothing is filed with anyone. It is kept with your name in the audit trail.',
  remove: 'It goes off the checklist with what was filled in.',
};

/** A state's legal checklist: the state's own items, then those of its districts with a warehouse. */
export function LegalTab({ code }: { code: string }) {
  const client = useSuperAdminClient();
  const self = useStaffSession().session.accountId;
  const page = useQuery(client.legal.query({ params: { stateCode: code } }));
  // The last one stays on the dialog while it leaves.
  const [shown, setShown] = useState<Open>({ kind: 'add' });
  const [isOpen, setOpen] = useState(false);
  const [isSending, setSending] = useState(false);
  const count = useRef<HTMLParagraphElement>(null);
  if (page.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4">
        <p role="status" className="sr-only">
          Loading the legal checklist
        </p>
        {['a', 'b'].map((key) => (
          <Skeleton key={key} shape="block" className="h-48 w-full" />
        ))}
      </div>
    );
  }
  const problem = <ReadProblem page={page} route={client.legal.route} what="The legal checklist" />;
  if (page.isLoadingError) return problem;
  const checklist = page.data;
  const show = (open: Open) => {
    setShown(open);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
  };
  const props = { code, onDone: close, onSending: setSending };
  /** The item as the checklist has it now; the one that was shown once it is off the list. */
  const latest = (item: LegalItem) =>
    checklist.areas.flatMap(({ items }) => items).find(({ id }) => id === item.id) ?? item;
  return (
    <div className="flex flex-col gap-4">
      {problem}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p ref={count} role="status" tabIndex={-1} className="font-medium focus:outline-none">
            {String(checklist.done)} of {String(checklist.total)} done
          </p>
          <p className="text-sm text-foreground-muted">
            Dummy records: they stop no switch, and nothing here is a real registration.
          </p>
        </div>
        <Button
          variant="secondary"
          startIcon={<PlusIcon size={20} />}
          onPress={() => {
            show({ kind: 'add' });
          }}
        >
          Add an item
        </Button>
      </div>
      {checklist.areas.map(({ district, items }, index) => (
        <Card
          key={district?.code ?? OF_STATE}
          title={district?.name ?? checklist.state.name}
          index={index}
          aside={<Badge tone="neutral">{district === null ? 'State' : 'District'}</Badge>}
        >
          <ul className="flex flex-col divide-y divide-border">
            {items.map((item) => (
              <Item
                key={item.id}
                item={item}
                self={self}
                onEdit={() => {
                  show({ kind: 'edit', item });
                }}
                onRemove={() => {
                  show({ kind: 'remove', item });
                }}
              />
            ))}
          </ul>
        </Card>
      ))}
      <Dialog
        title={titleOf(shown)}
        description={ABOUT[shown.kind]}
        isOpen={isOpen}
        // A removed item takes its "Remove" with it.
        focusAfter={count}
        onOpenChange={(open) => {
          if (!isSending) setOpen(open);
        }}
      >
        {shown.kind === 'add' ? <AddForm {...props} checklist={checklist} /> : null}
        {shown.kind === 'edit' ? (
          <ItemForm key={shown.item.id} {...props} item={latest(shown.item)} />
        ) : null}
        {shown.kind === 'remove' ? <RemoveForm {...props} item={shown.item} /> : null}
      </Dialog>
    </div>
  );
}
