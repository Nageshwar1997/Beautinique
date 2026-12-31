import { dayWords, useSubmitChange } from '@beautinique/frontend-areas';
import { useDashboardAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import {
  ComboBoxFormField,
  Form,
  FormError,
  SubmitButton,
  useZodForm,
} from '@beautinique/frontend-forms';
import { AREA_ROLE_LEVELS, isNationalRole } from '@beautinique/shared-contracts';
import type { RefObject } from 'react';
import { strictObject, string } from 'zod';

import { FormButtons, FormDialog, TakeAwayDialog, useLast } from './dialogs.tsx';
import {
  aRole,
  lastDayField,
  lastDayMax,
  nameOf,
  placeCodeField,
  placeWords,
  takenWords,
  type GivenRole,
  type StaffGrant,
  type StaffMember,
} from './parts.ts';
import { LastDayField } from './person-fields.tsx';
import { PlaceFields } from './place-fields.tsx';
import { useReadPageAgain, useStaffClient } from './provider.tsx';

// The dialogs of one person on the Staff page (D-545): one more place, or the role for all of India
// again (D-553), another last day, and a place taken away.

/** What a dialog of the list is open for; one is open at a time. */
export type Asked =
  | { what: 'give'; member: StaffMember; role: GivenRole }
  | { what: 'move' | 'remove'; member: StaffMember; grant: StaffGrant };

const giveSchema = (today: string, { base }: GivenRole) =>
  strictObject({
    placeCode: isNationalRole(base) ? string() : placeCodeField,
    lastDay: lastDayField(today),
  });
const moveSchema = (today: string) => strictObject({ lastDay: lastDayField(today) });

interface FormProps {
  today: string;
  onSending: (isSending: boolean) => void;
  onDone: () => void;
}

function GiveForm({
  member,
  role,
  today,
  onSending,
  onDone,
}: FormProps & { member: StaffMember; role: GivenRole }) {
  const client = useStaffClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const readPageAgain = useReadPageAgain();
  const submitChange = useSubmitChange();
  const { base } = role;
  const isNational = isNationalRole(base);
  const form = useZodForm(giveSchema(today, role), {
    defaultValues: { placeCode: '', lastDay: lastDayMax(today) },
  });
  return (
    <Form
      form={form}
      aria-label={isNational ? `Give ${nameOf(member)} the role` : `Give ${nameOf(member)} a place`}
      onSubmit={({ placeCode, lastDay }) =>
        submitChange(form, client.roleGive.route, onSending, async () => {
          const given = await stepUp.run(
            () =>
              client.roleGive({
                params: { accountId: member.accountId },
                body: { placeCode: isNational ? null : Number(placeCode), lastDay },
              }),
            isNational
              ? `Make ${nameOf(member)} ${aRole(role)} again`
              : `Give ${nameOf(member)} one more place as ${aRole(role)}`,
          );
          toasts.add({
            title: isNational
              ? `${nameOf(member)} is ${aRole(role)} again`
              : `${nameOf(member)} is ${aRole(role)} of ${placeWords(given.place)}`,
            description: `Until the end of ${dayWords(given.lastDay)}.`,
            tone: 'success',
          });
          await readPageAgain();
          onDone();
        })
      }
    >
      <FormError />
      {isNationalRole(base) ? null : (
        <PlaceFields
          level={AREA_ROLE_LEVELS[base]}
          onAbove={() => {
            form.setValue('placeCode', '');
          }}
        >
          {(field) => <ComboBoxFormField control={form.control} name="placeCode" {...field} />}
        </PlaceFields>
      )}
      <LastDayField today={today} description="A year away at most." />
      <FormButtons isBusy={form.formState.isSubmitting} onCancel={onDone}>
        <SubmitButton variant="primary">
          {isNational ? 'Give the role' : 'Give the place'}
        </SubmitButton>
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
      <LastDayField today={today} description="From today to a year away." />
      <FormButtons isBusy={form.formState.isSubmitting} onCancel={onDone}>
        <SubmitButton variant="primary">Change</SubmitButton>
      </FormButtons>
    </Form>
  );
}

/** What the dialog that gives is about: one more place, or the role for all of India again. */
const giveWords = ({ member, role }: Extract<Asked, { what: 'give' }>) =>
  isNationalRole(role.base)
    ? {
        title: `Give the role to ${nameOf(member)} again`,
        about: `As ${aRole(role)}, for all of India.`,
      }
    : {
        title: `One more place for ${nameOf(member)}`,
        about: `As ${aRole(role)}, the role they have.`,
      };

/** The dialog of a person's form: another place, or another last day. */
export function MemberDialog({
  asked,
  today,
  focusAfter,
  onClose,
}: {
  asked: Asked | null;
  today: string;
  focusAfter: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const open = asked?.what === 'give' || asked?.what === 'move' ? asked : null;
  const last = useLast(open);
  return (
    <FormDialog
      title={last?.what === 'give' ? giveWords(last).title : 'Change the last day'}
      description={
        last === null
          ? undefined
          : last.what === 'give'
            ? giveWords(last).about
            : `${nameOf(last.member)}, ${placeWords(last.grant.place)}.`
      }
      isOpen={open !== null}
      focusAfter={focusAfter}
      onClose={onClose}
    >
      {(onSending) => {
        const props = { today, onSending, onDone: onClose };
        if (last === null) return null;
        return last.what === 'give' ? (
          <GiveForm key={last.member.accountId} member={last.member} role={last.role} {...props} />
        ) : (
          <MoveForm key={last.grant.id} member={last.member} grant={last.grant} {...props} />
        );
      }}
    </FormDialog>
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
  const client = useStaffClient();
  const refresh = useReadPageAgain();
  return (
    <TakeAwayDialog
      asked={asked?.what === 'remove' ? asked : null}
      title={({ member, grant }) => `Take ${takenWords(grant.place)} away from ${nameOf(member)}?`}
      confirm="Take away"
      route={client.roleRemove.route}
      send={({ member, grant }) =>
        client.roleRemove({ params: { accountId: member.accountId, grantId: grant.id } })
      }
      action={({ member, grant }) => `Take ${takenWords(grant.place)} away from ${nameOf(member)}`}
      done={({ member, grant }) => `${nameOf(member)} no longer has ${takenWords(grant.place)}`}
      failed={{ notDone: 'Not taken away', unknown: 'Not known whether it was taken away' }}
      readAgain={readAgain}
      isDone={(staff, { member, grant }) => {
        const now = staff.find(({ accountId }) => accountId === member.accountId);
        return now === undefined ? undefined : !now.grants.some(({ id }) => id === grant.id);
      }}
      refresh={refresh}
      focusAfter={focusAfter}
      onSent={onSent}
      onClose={onClose}
    >
      {({ member, grant }) => (
        <>
          <p>It works at once.</p>
          {member.grants.length === 1 && member.elsewhere !== true ? (
            <p>
              {grant.place === null
                ? 'They are signed out and cannot sign in until they have the role again.'
                : 'This is their only place: they are signed out and cannot sign in until they have one.'}
            </p>
          ) : null}
        </>
      )}
    </TakeAwayDialog>
  );
}
