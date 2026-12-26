import { outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { useSubmitChange } from '@beautinique/frontend-areas';
import { isStepUpCancelled, useStaffAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import { Badge, Button, FieldRow, Skeleton } from '@beautinique/frontend-components';
import {
  ComboBoxFormField,
  DateFormField,
  Form,
  FormError,
  SelectFormField,
  SubmitButton,
  TextFormField,
  useZodForm,
} from '@beautinique/frontend-forms';
import { MailIcon } from '@beautinique/frontend-icons';
import { istDay } from '@beautinique/shared-clock';
import {
  AREA_ROLE_LEVELS,
  AREA_ROLES,
  EMAIL_MAX,
  identityPermissions,
  INVITE_HOURS,
  PERSON_NAME,
} from '@beautinique/shared-contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type RefObject } from 'react';
import { useWatch } from 'react-hook-form';
import { email, enum as enumOf, strictObject, string } from 'zod';

import { ConfirmDialog } from './confirm-dialog.tsx';
import { useFocusAfterChange } from './focus.ts';
import { at, day } from './format.ts';
import { useMasterClient } from './master.tsx';
import {
  aRole,
  lastDayField,
  lastDayMax,
  PlaceFields,
  placeCodeField,
  placeWords,
  ROLE_NAMES,
  type Invite,
} from './staff-parts.tsx';

// The Staff page's invites (D-545, SR-025): a name, an email of the allowlist, a role in a place and
// its last day; the code goes to the email alone. An invite waits here until it is accepted,
// cancelled, or 30 days past its code's end.

const inviteSchema = (today: string) =>
  strictObject({
    name: string()
      .trim()
      .min(PERSON_NAME.min, 'Write their name.')
      .max(PERSON_NAME.max, `The name is ${String(PERSON_NAME.max)} characters or less.`)
      .regex(PERSON_NAME.letters, 'Type the name again: a hidden character came with it.'),
    email: email('Write an email like name@example.com.').max(
      EMAIL_MAX,
      `An email is ${String(EMAIL_MAX)} characters or less.`,
    ),
    role: enumOf(AREA_ROLES, 'Choose the role.'),
    placeCode: placeCodeField,
    lastDay: lastDayField(today),
  });

const NOT_SENT = 'Its email did not go. Send it again from the list below.';

function InviteForm({ today, onDone }: { today: string; onDone: () => Promise<unknown> }) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const submitChange = useSubmitChange();
  const empty = {
    name: '',
    email: '',
    role: 'admin' as const,
    placeCode: '',
    lastDay: lastDayMax(today),
  };
  const form = useZodForm(inviteSchema(today), { defaultValues: empty });
  const role = useWatch({ control: form.control, name: 'role' });
  // A new invite chooses its place from the start.
  const [round, setRound] = useState(0);
  const noPlace = () => {
    form.setValue('placeCode', '');
  };
  // The place of another role is at another level.
  useEffect(() => {
    form.setValue('placeCode', '');
  }, [form, role]);
  return (
    <Form
      form={form}
      aria-label="Invite someone"
      onSubmit={({ placeCode, ...values }) =>
        submitChange(
          form,
          client.inviteCreate.route,
          () => undefined,
          async () => {
            const made = await stepUp.run(
              () => client.inviteCreate({ body: { ...values, placeCode: Number(placeCode) } }),
              `Invite ${values.email} as ${aRole(values.role)}`,
            );
            form.reset(empty);
            setRound(round + 1);
            toasts.add(
              made.sentAt === null
                ? { title: `${made.name} is invited`, description: NOT_SENT, tone: 'warning' }
                : {
                    title: `${made.name} is invited`,
                    description: `The code is in the inbox of ${made.email}.`,
                    tone: 'success',
                  },
            );
            await onDone();
          },
        )
      }
    >
      <FormError />
      <FieldRow className="md:grid-cols-2">
        <TextFormField
          control={form.control}
          name="name"
          label="Name"
          autoComplete="off"
          maxLength={PERSON_NAME.max}
          description="As the staff list shows it."
          isRequired
        />
        <TextFormField
          control={form.control}
          name="email"
          label="Email"
          type="email"
          autoComplete="off"
          maxLength={EMAIL_MAX}
          description="On the allowlist already; the code goes here."
          isRequired
        />
        <SelectFormField
          control={form.control}
          name="role"
          label="Role"
          options={AREA_ROLES.map((each) => ({ value: each, label: ROLE_NAMES[each] }))}
          isRequired
        />
        <DateFormField
          control={form.control}
          name="lastDay"
          label="Last day"
          minValue={today}
          maxValue={lastDayMax(today)}
          isRequired
        />
      </FieldRow>
      <PlaceFields
        key={`${role} ${String(round)}`}
        level={AREA_ROLE_LEVELS[role]}
        onAbove={noPlace}
      >
        {(field) => <ComboBoxFormField control={form.control} name="placeCode" {...field} />}
      </PlaceFields>
      <SubmitButton variant="primary" className="self-start" startIcon={<MailIcon size={20} />}>
        Send the invite
      </SubmitButton>
    </Form>
  );
}

function InviteState({ invite }: { invite: Invite }) {
  if (invite.expired) {
    return (
      <Badge tone="error" dot>
        Code ended
      </Badge>
    );
  }
  return invite.sentAt === null ? (
    <Badge tone="warning" dot>
      Email not sent
    </Badge>
  ) : (
    <Badge tone="info" dot>
      Waiting
    </Badge>
  );
}

function CancelDialog({
  invite,
  focusAfter,
  readAgain,
  onSent,
  onClose,
}: {
  invite: Invite | null;
  focusAfter: RefObject<HTMLElement | null>;
  readAgain: () => Promise<readonly Invite[] | undefined>;
  onSent: () => void;
  onClose: () => void;
}) {
  const [last, setLast] = useState(invite);
  if (invite !== null && invite !== last) setLast(invite);
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const queryClient = useQueryClient();
  const cancelled = (what: Invite) => {
    toasts.add({ title: `The invite of ${what.name} is cancelled`, tone: 'success' });
  };
  const cancel = useMutation({
    mutationFn: (what: Invite) =>
      stepUp.run(
        () => client.inviteCancel({ params: { inviteId: what.id } }),
        `Cancel the invite of ${what.email}`,
      ),
    onSuccess: (_answer, what) => {
      cancelled(what);
    },
    onError: async (error, what) => {
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, client.inviteCancel.route);
      const went = await outcomeOf(
        failure,
        readAgain,
        (invites) => !invites.some(({ id }) => id === what.id),
      );
      if (went === 'done') {
        cancelled(what);
        return;
      }
      toasts.add({
        title: went === 'unknown' ? 'Not known whether it was cancelled' : 'Not cancelled',
        description: failure.message,
        tone: 'error',
      });
    },
    onSettled: async () => {
      onSent();
      onClose();
      await queryClient.invalidateQueries({ queryKey: client.invites.routeKey });
    },
  });
  return (
    <ConfirmDialog
      title={`Cancel the invite of ${last?.name ?? 'this person'}?`}
      isOpen={invite !== null}
      focusAfter={focusAfter}
      isPending={cancel.isPending}
      confirm="Cancel the invite"
      dismiss="Keep it"
      destructive
      onConfirm={() => {
        if (invite !== null) cancel.mutate(invite);
      }}
      onClose={onClose}
    >
      <p>The code in their email stops working. You can invite them again.</p>
    </ConfirmDialog>
  );
}

function InviteCard({
  invite,
  index,
  canChange,
  readAgain,
  onCancel,
}: {
  invite: Invite;
  index: number;
  canChange: boolean;
  readAgain: () => Promise<readonly Invite[] | undefined>;
  onCancel: (invite: Invite) => void;
}) {
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useStaffAuth();
  const queryClient = useQueryClient();
  const sent = (again: Invite) => {
    toasts.add(
      again.sentAt === null
        ? { title: 'Its email did not go', description: 'Try again in a minute.', tone: 'error' }
        : {
            title: `A new code is on its way to ${again.email}`,
            description: 'The one before it no longer works.',
            tone: 'success',
          },
    );
  };
  const send = useMutation({
    mutationFn: (before: Invite) =>
      stepUp.run(
        () => client.inviteSendAgain({ params: { inviteId: before.id } }),
        `Send the invite of ${before.email} again`,
      ),
    onSuccess: sent,
    onError: async (error, before) => {
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, client.inviteSendAgain.route);
      // A new code has a new end. With no `sentAt` yet its email may still be on its way, and then
      // another code now would stop the one that is about to come.
      let now: Invite | undefined;
      const went = await outcomeOf(failure, readAgain, (invites) => {
        now = invites.find(({ id }) => id === before.id);
        if (now === undefined) return undefined;
        if (now.expiresAt === before.expiresAt) return false;
        return now.sentAt === null ? undefined : true;
      });
      if (went === 'done' && now !== undefined) {
        sent(now);
        return;
      }
      toasts.add({
        title: went === 'unknown' ? 'Not known whether it was sent again' : 'Not sent again',
        // Of one field, such as an email now off the allowlist: its own words say more.
        description: Object.values(failure.fieldErrors)[0] ?? failure.message,
        tone: 'error',
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: client.invites.routeKey }),
  });
  return (
    <Card title={invite.name} index={Math.min(index, 12)} aside={<InviteState invite={invite} />}>
      <p className="text-sm wrap-anywhere text-foreground-muted">{invite.email}</p>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-foreground-muted">Role</dt>
        <dd className="font-medium">
          {ROLE_NAMES[invite.role]}, {placeWords(invite.place)}
        </dd>
        <dt className="text-foreground-muted">Last day</dt>
        <dd>{day(invite.lastDay)}</dd>
        <dt className="text-foreground-muted">Code</dt>
        <dd>
          {invite.sentAt === null ? 'Not sent' : `Sent ${at(invite.sentAt)}`}
          {invite.expired ? '' : `, works until ${at(invite.expiresAt)}`}
        </dd>
      </dl>
      {canChange ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            isPending={send.isPending}
            aria-label={`Send again the invite of ${invite.name}`}
            onPress={() => {
              send.mutate(invite);
            }}
          >
            Send again
          </Button>
          <Button
            variant="ghost"
            size="sm"
            isDisabled={send.isPending}
            aria-label={`Cancel the invite of ${invite.name}`}
            onPress={() => {
              onCancel(invite);
            }}
          >
            Cancel
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

/** The Invites tab: a new invite, and those that wait. */
export function InvitesTab({ part }: { part: RefObject<HTMLElement | null> }) {
  const client = useMasterClient();
  const queryClient = useQueryClient();
  const { clock } = useStaffAuth();
  const canChange = useCan(identityPermissions.staffAppoint.name);
  const list = useQuery(client.invites.query());
  const focusAfterChange = useFocusAfterChange(list.data);
  const [cancelling, setCancelling] = useState<Invite | null>(null);
  const invites = list.data?.invites ?? [];
  const readAgain = async () => {
    const again = await list.refetch();
    return again.isSuccess ? again.data.invites : undefined;
  };
  return (
    <div className="flex flex-col gap-4">
      {canChange ? (
        <Card title="Invite someone" index={0}>
          <p className="text-sm text-foreground-muted">
            They set up their account with the code from the email, in the app of their role, within{' '}
            {INVITE_HOURS} hours.
          </p>
          <InviteForm
            today={istDay(clock.now())}
            onDone={() => queryClient.invalidateQueries({ queryKey: client.invites.routeKey })}
          />
        </Card>
      ) : null}
      <ReadProblem page={list} route={client.invites.route} what="The invites" />
      {list.isPending ? (
        <div aria-busy="true" className="grid gap-4 lg:grid-cols-2">
          <p role="status" className="sr-only">
            Loading the invites
          </p>
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : list.data === undefined ? null : invites.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-foreground-muted">
          No invite is waiting.
        </p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {invites.map((invite, index) => (
            <InviteCard
              key={invite.id}
              invite={invite}
              index={index}
              canChange={canChange}
              readAgain={readAgain}
              onCancel={setCancelling}
            />
          ))}
        </div>
      )}
      <CancelDialog
        invite={cancelling}
        focusAfter={part}
        readAgain={readAgain}
        onSent={() => {
          focusAfterChange(() => part.current);
        }}
        onClose={() => {
          setCancelling(null);
        }}
      />
    </div>
  );
}
