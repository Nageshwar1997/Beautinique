import { dayWords, useSubmitChange } from '@beautinique/frontend-areas';
import { isStepUpCancelled, useDashboardAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import {
  Form,
  FormError,
  LoadNewValues,
  SubmitButton,
  useOpened,
  useZodForm,
} from '@beautinique/frontend-forms';
import {
  FormButtons,
  FormDialog,
  LastDayField,
  lastDayField,
  lastDayMax,
  RoleField,
  TakeAwayDialog,
  useLast,
} from '@beautinique/frontend-staff';
import {
  needsAuthenticator,
  STORE_ROLE_NAMES,
  STORE_ROLES,
  STORE_STAFF_KEPT_DAYS,
  type StoreRole,
} from '@beautinique/shared-contracts';
import type { RefObject } from 'react';
import { useWatch } from 'react-hook-form';
import { enum as enumOf, strictObject } from 'zod';

import { useSellerClient } from '../seller.tsx';
import {
  hasEnded,
  ROLE_OPTIONS,
  useReadStaffAgain,
  useStoreStaff,
  type StoreMember,
  type StoreStaff,
} from './store-staff.ts';

// The dialogs of one person of the store (D-554): another role or last day, a role again, and the
// role taken away.

/** What a dialog of the list is open for; one is open at a time. */
export interface Asked {
  what: 'change' | 'give' | 'remove';
  member: StoreMember;
}

const roleSchema = (today: string) =>
  strictObject({ role: enumOf(STORE_ROLES), lastDay: lastDayField(today) });

/** Sends a change with a fresh code. A refused one reads the list again: it shows what was there first. */
function useSend() {
  const stepUp = useStepUp();
  const readAgain = useReadStaffAgain();
  return async <A,>(send: () => Promise<A>, action: string): Promise<A> => {
    try {
      return await stepUp.run(send, action);
    } catch (error) {
      if (!isStepUpCancelled(error)) void readAgain();
      throw error;
    }
  };
}

/** What a role asks of someone who signs in with a password alone. */
const NewAuthenticator = ({ role, member }: { role: StoreRole; member: StoreMember }) =>
  needsAuthenticator(role) && !member.authenticator ? (
    <p className="text-sm text-foreground-muted">
      This role needs an authenticator app: they set one up when they sign in next.
    </p>
  ) : null;

interface FormProps {
  member: StoreMember;
  today: string;
  onSending: (isSending: boolean) => void;
  onDone: () => void;
}

const valuesOf = ({ role, lastDay }: StoreMember) => ({ role, lastDay });

function ChangeForm({ member: asked, today, onSending, onDone }: FormProps) {
  const client = useSellerClient();
  const send = useSend();
  const { toasts } = useDashboardAuth();
  const submitChange = useSubmitChange();
  const readAgain = useReadStaffAgain();
  // As the list has it now, not as it was when the dialog opened: a refused save reads it again.
  const people = useStoreStaff().data?.people;
  const member = people?.find(({ accountId }) => accountId === asked.accountId) ?? asked;
  const form = useZodForm(roleSchema(today), { defaultValues: valuesOf(member) });
  const opened = useOpened({
    form,
    record: member,
    changeOf: ({ updatedAt }) => updatedAt,
    valuesOf,
    first: 'role',
    readAgain,
  });
  const role = useWatch({ control: form.control, name: 'role' });
  return (
    <Form
      form={form}
      aria-label={`Change the role of ${member.name}`}
      onSubmit={(values) =>
        submitChange(form, client.storeStaffChange.route, onSending, async () => {
          const changed = await opened.send((seen) =>
            send(
              () =>
                client.storeStaffChange({
                  params: { accountId: member.accountId },
                  body: { ...values, seen: seen ?? member.updatedAt },
                }),
              `Change the role of ${member.name}`,
            ),
          );
          toasts.add({
            title: `${changed.name}: ${STORE_ROLE_NAMES[changed.role]}`,
            description: `Until the end of ${dayWords(changed.lastDay)}.`,
            tone: 'success',
          });
          await readAgain();
          onDone();
        })
      }
    >
      <FormError />
      <LoadNewValues load={opened.load} />
      <RoleField roles={ROLE_OPTIONS} />
      <NewAuthenticator role={role} member={member} />
      <LastDayField today={today} description="From today to a year away." />
      {role === member.role ? null : (
        <p className="text-sm text-foreground-muted">
          Another role signs them out: they sign in again to work in it.
        </p>
      )}
      <FormButtons isBusy={form.formState.isSubmitting} onCancel={onDone}>
        <SubmitButton variant="primary">Change</SubmitButton>
      </FormButtons>
    </Form>
  );
}

function GiveForm({ member, today, onSending, onDone }: FormProps) {
  const client = useSellerClient();
  const send = useSend();
  const { toasts } = useDashboardAuth();
  const submitChange = useSubmitChange();
  const readAgain = useReadStaffAgain();
  const form = useZodForm(roleSchema(today), {
    defaultValues: { role: member.role, lastDay: lastDayMax(today) },
  });
  const role = useWatch({ control: form.control, name: 'role' });
  return (
    <Form
      form={form}
      aria-label={`Give a role again to ${member.name}`}
      onSubmit={(body) =>
        submitChange(form, client.storeStaffGiveAgain.route, onSending, async () => {
          const given = await send(
            () => client.storeStaffGiveAgain({ params: { accountId: member.accountId }, body }),
            `Give a role again to ${member.name}`,
          );
          toasts.add({
            title: `${given.name} is back: ${STORE_ROLE_NAMES[given.role]}`,
            description: `Until the end of ${dayWords(given.lastDay)}.`,
            tone: 'success',
          });
          await readAgain();
          onDone();
        })
      }
    >
      <FormError />
      <RoleField roles={ROLE_OPTIONS} />
      <NewAuthenticator role={role} member={member} />
      <LastDayField today={today} description="A year away at most." />
      <FormButtons isBusy={form.formState.isSubmitting} onCancel={onDone}>
        <SubmitButton variant="primary">Give the role</SubmitButton>
      </FormButtons>
    </Form>
  );
}

/** The dialog of a person's form: another role or last day, or a role again. */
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
  const open = asked === null || asked.what === 'remove' ? null : asked;
  const last = useLast(open);
  const name = last?.member.name ?? '';
  return (
    <FormDialog
      title={last?.what === 'give' ? `Give a role again to ${name}` : `Change the role of ${name}`}
      description={
        last === null
          ? undefined
          : last.what === 'give'
            ? `They were ${STORE_ROLE_NAMES[last.member.role]}. They sign in as before.`
            : `Now ${STORE_ROLE_NAMES[last.member.role]}, until ${dayWords(last.member.lastDay)}.`
      }
      isOpen={open !== null}
      focusAfter={focusAfter}
      onClose={onClose}
    >
      {(onSending) => {
        if (last === null) return null;
        const TheForm = last.what === 'give' ? GiveForm : ChangeForm;
        return (
          <TheForm
            key={last.member.accountId}
            member={last.member}
            today={today}
            onSending={onSending}
            onDone={onClose}
          />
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
  readAgain: () => Promise<StoreStaff | undefined>;
  onSent: () => void;
  onClose: () => void;
}) {
  const client = useSellerClient();
  const refresh = useReadStaffAgain();
  return (
    <TakeAwayDialog
      asked={asked?.what === 'remove' ? asked.member : null}
      title={({ name }) => `Take the role away from ${name}?`}
      confirm="Take away"
      route={client.storeStaffRemove.route}
      send={({ accountId }) => client.storeStaffRemove({ params: { accountId } })}
      action={({ name }) => `Take the role away from ${name}`}
      done={({ name }) => `${name} no longer has a role`}
      failed={{ notDone: 'Not taken away', unknown: 'Not known whether it was taken away' }}
      readAgain={readAgain}
      isDone={({ people }, { accountId }) => {
        const now = people.find((member) => member.accountId === accountId);
        return now === undefined ? undefined : hasEnded(now);
      }}
      refresh={refresh}
      focusAfter={focusAfter}
      onSent={onSent}
      onClose={onClose}
    >
      {() => (
        <>
          <p>It works at once: they are signed out and cannot sign in.</p>
          <p>
            For {STORE_STAFF_KEPT_DAYS} days you can give them a role again. After that their
            account is deleted with its data.
          </p>
        </>
      )}
    </TakeAwayDialog>
  );
}
