import { outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { ConfirmDialog, dayWords, useSubmitChange } from '@beautinique/frontend-areas';
import { isStepUpCancelled, useDashboardAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import { Button, Dialog } from '@beautinique/frontend-components';
import {
  ComboBoxFormField,
  DateFormField,
  Form,
  FormError,
  SubmitButton,
  useZodForm,
} from '@beautinique/frontend-forms';
import { AREA_ROLE_LEVELS } from '@beautinique/shared-contracts';
import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode, type RefObject } from 'react';
import { strictObject } from 'zod';

import {
  aRole,
  lastDayField,
  lastDayMax,
  nameOf,
  placeCodeField,
  placeWords,
  type PlaceRole,
  type StaffGrant,
  type StaffMember,
} from './parts.ts';
import { PlaceFields } from './place-fields.tsx';
import { useReadPageAgain, useStaffClient } from './provider.tsx';

// The dialogs of one person on the Staff page (D-545): one more place, another last day, and a place
// taken away.

/** What a dialog of the list is open for; one is open at a time. */
export type Asked =
  | { what: 'give'; member: StaffMember; role: PlaceRole }
  | { what: 'move' | 'remove'; member: StaffMember; grant: StaffGrant };

const giveSchema = (today: string) =>
  strictObject({ placeCode: placeCodeField, lastDay: lastDayField(today) });
const moveSchema = (today: string) => strictObject({ lastDay: lastDayField(today) });

interface FormProps {
  today: string;
  onSending: (isSending: boolean) => void;
  onDone: () => void;
}

function FormButtons({
  isBusy,
  onCancel,
  children,
}: {
  isBusy: boolean;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button variant="outline" onPress={onCancel} isDisabled={isBusy}>
        Cancel
      </Button>
      {children}
    </div>
  );
}

function GiveForm({
  member,
  role,
  today,
  onSending,
  onDone,
}: FormProps & { member: StaffMember; role: PlaceRole }) {
  const client = useStaffClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const readPageAgain = useReadPageAgain();
  const submitChange = useSubmitChange();
  const form = useZodForm(giveSchema(today), {
    defaultValues: { placeCode: '', lastDay: lastDayMax(today) },
  });
  return (
    <Form
      form={form}
      aria-label={`Give ${nameOf(member)} a place`}
      onSubmit={({ placeCode, lastDay }) =>
        submitChange(form, client.roleGive.route, onSending, async () => {
          const given = await stepUp.run(
            () =>
              client.roleGive({
                params: { accountId: member.accountId },
                body: { placeCode: Number(placeCode), lastDay },
              }),
            `Give ${nameOf(member)} one more place as ${aRole(role)}`,
          );
          toasts.add({
            title: `${nameOf(member)} is ${aRole(role)} of ${placeWords(given.place)}`,
            description: `Until the end of ${dayWords(given.lastDay)}.`,
            tone: 'success',
          });
          await readPageAgain();
          onDone();
        })
      }
    >
      <FormError />
      <PlaceFields
        level={AREA_ROLE_LEVELS[role.base]}
        onAbove={() => {
          form.setValue('placeCode', '');
        }}
      >
        {(field) => <ComboBoxFormField control={form.control} name="placeCode" {...field} />}
      </PlaceFields>
      <DateFormField
        control={form.control}
        name="lastDay"
        label="Last day"
        description="A year away at most."
        minValue={today}
        maxValue={lastDayMax(today)}
        isRequired
      />
      <FormButtons isBusy={form.formState.isSubmitting} onCancel={onDone}>
        <SubmitButton variant="primary">Give the place</SubmitButton>
      </FormButtons>
    </Form>
  );
}

function MoveForm({
  member,
  grant,
  today,
  onSending,
  onDone,
}: FormProps & { member: StaffMember; grant: StaffGrant }) {
  const client = useStaffClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const readPageAgain = useReadPageAgain();
  const submitChange = useSubmitChange();
  const form = useZodForm(moveSchema(today), { defaultValues: { lastDay: grant.lastDay } });
  return (
    <Form
      form={form}
      aria-label={`Change the last day of ${nameOf(member)}`}
      onSubmit={({ lastDay }) =>
        submitChange(form, client.roleChange.route, onSending, async () => {
          const changed = await stepUp.run(
            () =>
              client.roleChange({
                params: { accountId: member.accountId, grantId: grant.id },
                body: { lastDay },
              }),
            `Change the last day of ${nameOf(member)}`,
          );
          toasts.add({
            title: 'Last day changed',
            description: `${nameOf(member)}, ${placeWords(grant.place)}: ${dayWords(changed.lastDay)}.`,
            tone: 'success',
          });
          await readPageAgain();
          onDone();
        })
      }
    >
      <FormError />
      <DateFormField
        control={form.control}
        name="lastDay"
        label="Last day"
        description="From today to a year away."
        minValue={today}
        maxValue={lastDayMax(today)}
        isRequired
      />
      <FormButtons isBusy={form.formState.isSubmitting} onCancel={onDone}>
        <SubmitButton variant="primary">Change</SubmitButton>
      </FormButtons>
    </Form>
  );
}

/** The dialog of a form: while its change is on its way it stays, since a failure must find it. */
export function FormDialog({
  asked,
  today,
  onClose,
}: {
  asked: Asked | null;
  today: string;
  onClose: () => void;
}) {
  const open = asked?.what === 'give' || asked?.what === 'move' ? asked : null;
  // The last one stays on the dialog while it leaves.
  const [last, setLast] = useState(open);
  if (open !== null && open !== last) setLast(open);
  const [isSending, setSending] = useState(false);
  const props = { today, onSending: setSending, onDone: onClose };
  return (
    <Dialog
      title={
        last?.what === 'give' ? `One more place for ${nameOf(last.member)}` : 'Change the last day'
      }
      description={
        last === null
          ? undefined
          : last.what === 'give'
            ? `As ${aRole(last.role)}, the role they have.`
            : `${nameOf(last.member)}, ${placeWords(last.grant.place)}.`
      }
      isOpen={open !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen && !isSending) onClose();
      }}
    >
      {last === null ? null : last.what === 'give' ? (
        <GiveForm key={last.member.accountId} member={last.member} role={last.role} {...props} />
      ) : (
        <MoveForm key={last.grant.id} member={last.member} grant={last.grant} {...props} />
      )}
    </Dialog>
  );
}

export function RemoveDialog({
  asked,
  focusAfter,
  readAgain,
  onSent,
  onClose,
}: {
  asked: Asked | null;
  focusAfter: RefObject<HTMLElement | null>;
  readAgain: () => Promise<readonly StaffMember[] | undefined>;
  onSent: () => void;
  onClose: () => void;
}) {
  const open = asked?.what === 'remove' ? asked : null;
  const [last, setLast] = useState(open);
  if (open !== null && open !== last) setLast(open);
  const client = useStaffClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const readPageAgain = useReadPageAgain();
  type Taken = NonNullable<typeof open>;
  const taken = ({ member, grant }: Taken) => {
    toasts.add({
      title: `${nameOf(member)} no longer has ${placeWords(grant.place)}`,
      tone: 'success',
    });
  };
  const remove = useMutation({
    mutationFn: ({ member, grant }: Taken) =>
      stepUp.run(
        () => client.roleRemove({ params: { accountId: member.accountId, grantId: grant.id } }),
        `Take ${placeWords(grant.place)} away from ${nameOf(member)}`,
      ),
    onSuccess: (_answer, what) => {
      taken(what);
    },
    onError: async (error, what) => {
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, client.roleRemove.route);
      const went = await outcomeOf(failure, readAgain, (staff) => {
        const now = staff.find(({ accountId }) => accountId === what.member.accountId);
        return now === undefined ? undefined : !now.grants.some(({ id }) => id === what.grant.id);
      });
      if (went === 'done') {
        taken(what);
        return;
      }
      toasts.add({
        title: went === 'unknown' ? 'Not known whether it was taken away' : 'Not taken away',
        description: failure.message,
        tone: 'error',
      });
    },
    onSettled: async () => {
      onSent();
      onClose();
      await readPageAgain();
    },
  });
  return (
    <ConfirmDialog
      title={
        last === null
          ? 'Take the place away?'
          : `Take ${placeWords(last.grant.place)} away from ${nameOf(last.member)}?`
      }
      isOpen={open !== null}
      focusAfter={focusAfter}
      isPending={remove.isPending}
      confirm="Take away"
      destructive
      onConfirm={() => {
        if (open !== null) remove.mutate(open);
      }}
      onClose={onClose}
    >
      <p>It works at once.</p>
      {last?.member.grants.length === 1 && last.member.elsewhere !== true ? (
        <p>This is their only place: they are signed out and cannot sign in until they have one.</p>
      ) : null}
    </ConfirmDialog>
  );
}
