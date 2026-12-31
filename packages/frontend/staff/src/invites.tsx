import { outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import {
  ConfirmDialog,
  dayWords,
  momentWords,
  useFocusAfterChange,
  useSubmitChange,
} from '@beautinique/frontend-areas';
import { isStepUpCancelled, useDashboardAuth, useStepUp } from '@beautinique/frontend-auth-ui';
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
  baseRoleOf,
  EMAIL_MAX,
  identityPermissions,
  INVITE_HOURS,
  isNationalRole,
  PERSON_NAME,
} from '@beautinique/shared-contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useWatch } from 'react-hook-form';
import { useLocation } from 'react-router';
import { custom, email, strictObject, string } from 'zod';

import { inviteStart, isInviteRole, type InviteRole, type PlaceCodes } from './address.ts';
import {
  aRole,
  lastDayField,
  lastDayMax,
  givenRoleOf,
  PLACE_ASKED,
  placeWords,
  roleName,
  type GivenRole,
  type GivenRoles,
  type StaffInvite,
} from './parts.ts';
import { PlaceFields } from './place-fields.tsx';
import { useGivenRoles, useReadPageAgain, useStaffClient } from './provider.tsx';
import { ROLE_NAMES, underRole } from './role-names.ts';

// The Staff page's invites (D-545, SR-025): a name, an email of the allowlist, a role in a place or for
// all of India (D-553), and its last day; the code goes to the email alone. An invite waits here until it is accepted,
// cancelled, or 30 days past its code's end.

/** The role of the form in words; one that has gone since is said by the role it was under. */
const chosenRole = (role: InviteRole, { subRoles }: GivenRoles): GivenRole => ({
  base: baseRoleOf(role),
  own: subRoles.find(({ id }) => id === role)?.name ?? null,
  deleted: false,
});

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
    role: custom<InviteRole>(isInviteRole, 'Choose the role.'),
    placeCode: string().nullable(),
    lastDay: lastDayField(today),
  }).refine(({ role, placeCode }) => isNationalRole(role) || (placeCode ?? '') !== '', {
    path: ['placeCode'],
    error: PLACE_ASKED,
  });

/** What the address asked of a role that has a place: the code of it. */
const codeOf = (role: InviteRole, codes: PlaceCodes): string => {
  const base = baseRoleOf(role);
  return isNationalRole(base) ? '' : (codes[AREA_ROLE_LEVELS[base]] ?? '');
};

const NOT_SENT = 'Its email did not go. Send it again from the list below.';

function InviteForm({
  given,
  today,
  onDone,
}: {
  given: GivenRoles;
  today: string;
  onDone: () => Promise<unknown>;
}) {
  const client = useStaffClient();
  // What the page of a place asked for in the address, as far as the person may give it.
  const start = inviteStart(useLocation().search);
  const roles = [
    ...given.roles.map((each) => ({ value: each, label: ROLE_NAMES[each] })),
    ...given.subRoles.map(({ id, name, base }) => ({
      value: id,
      label: name,
      description: underRole(base),
    })),
  ];
  const isAsked = roles.some(({ value }) => value === start.role);
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const submitChange = useSubmitChange();
  const empty = {
    name: '',
    email: '',
    // The one of the smallest place, which is given the most.
    role: given.roles.findLast((each) => !isNationalRole(each)) ?? given.roles.at(-1) ?? 'admin',
    placeCode: '',
    lastDay: lastDayMax(today),
  };
  const form = useZodForm(inviteSchema(today), {
    defaultValues:
      isAsked && start.role !== null
        ? {
            ...empty,
            role: start.role,
            placeCode: codeOf(start.role, start.codes),
          }
        : empty,
  });
  const role = useWatch({ control: form.control, name: 'role' });
  const base = baseRoleOf(role);
  // A new invite chooses its place from the start.
  const [round, setRound] = useState(0);
  const noPlace = () => {
    form.setValue('placeCode', '');
  };
  // The place of another role is at another level.
  const placedAs = useRef(role);
  useEffect(() => {
    if (placedAs.current === role) return;
    placedAs.current = role;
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
            const invited = await stepUp.run(
              () =>
                client.inviteCreate({
                  body: {
                    ...values,
                    placeCode: isNationalRole(values.role) ? null : Number(placeCode),
                  },
                }),
              `Invite ${values.email} as ${aRole(chosenRole(values.role, given))}`,
            );
            form.reset(empty);
            setRound(round + 1);
            toasts.add(
              invited.sentAt === null
                ? { title: `${invited.name} is invited`, description: NOT_SENT, tone: 'warning' }
                : {
                    title: `${invited.name} is invited`,
                    description: `The code is in the inbox of ${invited.email}.`,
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
          options={roles}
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
      {isNationalRole(base) ? (
        // A role for all of India has no place to choose (D-553 rule 1).
        <p className="text-sm text-foreground-muted">
          For all of India: this role is of no one place.
        </p>
      ) : (
        <PlaceFields
          key={`${role} ${String(round)}`}
          level={AREA_ROLE_LEVELS[base]}
          start={isAsked && role === start.role && round === 0 ? start.codes : {}}
          onAbove={noPlace}
        >
          {(field) => <ComboBoxFormField control={form.control} name="placeCode" {...field} />}
        </PlaceFields>
      )}
      <SubmitButton variant="primary" className="self-start" startIcon={<MailIcon size={20} />}>
        Send the invite
      </SubmitButton>
    </Form>
  );
}

function InviteState({ invite }: { invite: StaffInvite }) {
  if (invite.expired || invite.stopped === true) {
    return (
      <Badge tone="error" dot>
        {invite.expired ? 'Code ended' : 'Stopped'}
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
  invite: StaffInvite | null;
  focusAfter: RefObject<HTMLElement | null>;
  readAgain: () => Promise<readonly StaffInvite[] | undefined>;
  onSent: () => void;
  onClose: () => void;
}) {
  const [last, setLast] = useState(invite);
  if (invite !== null && invite !== last) setLast(invite);
  const client = useStaffClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const readPageAgain = useReadPageAgain();
  const cancelled = (what: StaffInvite) => {
    toasts.add({ title: `The invite of ${what.name} is cancelled`, tone: 'success' });
  };
  const cancel = useMutation({
    mutationFn: (what: StaffInvite) =>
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
      await readPageAgain();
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
  invite: StaffInvite;
  index: number;
  canChange: boolean;
  readAgain: () => Promise<readonly StaffInvite[] | undefined>;
  onCancel: (invite: StaffInvite) => void;
}) {
  const client = useStaffClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const readPageAgain = useReadPageAgain();
  const role = givenRoleOf(invite);
  const sent = (again: StaffInvite) => {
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
    mutationFn: (before: StaffInvite) =>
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
      let now: StaffInvite | undefined;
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
    onSettled: readPageAgain,
  });
  return (
    <Card title={invite.name} index={Math.min(index, 12)} aside={<InviteState invite={invite} />}>
      <p className="text-sm wrap-anywhere text-foreground-muted">{invite.email}</p>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-foreground-muted">Role</dt>
        <dd className="font-medium">
          {role === null ? null : `${roleName(role)}, `}
          {placeWords(invite.place)}
        </dd>
        {role === null || role.own === null ? null : (
          <>
            <dt className="text-foreground-muted">Kind</dt>
            <dd>{underRole(role.base)}</dd>
          </>
        )}
        <dt className="text-foreground-muted">Last day</dt>
        <dd>{dayWords(invite.lastDay)}</dd>
        <dt className="text-foreground-muted">Code</dt>
        <dd>
          {invite.sentAt === null ? 'Not sent' : `Sent ${momentWords(invite.sentAt)}`}
          {invite.expired || invite.stopped === true
            ? ''
            : `, works until ${momentWords(invite.expiresAt)}`}
        </dd>
      </dl>
      {invite.stopped === true ? (
        <p className="text-sm text-foreground-muted">
          Whoever sent it cannot give this role now, so its code does not work.
          {canChange ? ' Send it again, and it comes from you.' : ''}
        </p>
      ) : null}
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

/** Every invite that waits, the newest first: those to a role that Master made come apart (D-546). */
function invitesOf(list: {
  invites: readonly StaffInvite[];
  subRoleInvites?: readonly StaffInvite[] | undefined;
}): readonly StaffInvite[] {
  // An id starts with its time, so the greater one is the newer.
  return [...list.invites, ...(list.subRoleInvites ?? [])].sort((a, b) => (a.id < b.id ? 1 : -1));
}

/** The Invites tab: a new invite, and those that wait. */
export function InvitesTab({ part }: { part: RefObject<HTMLElement | null> }) {
  const { search } = useLocation();
  const client = useStaffClient();
  const readPageAgain = useReadPageAgain();
  const { clock } = useDashboardAuth();
  const canChange = useCan(identityPermissions.staffAppoint.name);
  const list = useQuery(client.invites.query());
  const given = useGivenRoles({ enabled: canChange });
  const focusAfterChange = useFocusAfterChange(list.data);
  const [cancelling, setCancelling] = useState<StaffInvite | null>(null);
  const invites = list.data === undefined ? [] : invitesOf(list.data);
  const readAgain = async () => {
    const again = await list.refetch();
    return again.isSuccess ? invitesOf(again.data) : undefined;
  };
  return (
    <div className="flex flex-col gap-4">
      {canChange ? (
        <Card title="Invite someone" index={0}>
          <p className="text-sm text-foreground-muted">
            They set up their account with the code from the email, in the app of their role, within{' '}
            {INVITE_HOURS} hours.
          </p>
          <ReadProblem page={given} route={client.givenRoles.route} what="The roles to give" />
          {given.data === undefined ? (
            given.isPending ? (
              <div aria-busy="true">
                <p role="status" className="sr-only">
                  Loading the roles to give
                </p>
                <Skeleton className="h-64 w-full" />
              </div>
            ) : null
          ) : (
            // Another address asks for another invite.
            <InviteForm
              key={search}
              given={given.data}
              today={istDay(clock.now())}
              onDone={readPageAgain}
            />
          )}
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
