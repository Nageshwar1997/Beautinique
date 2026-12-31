import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { useSubmitChange } from '@beautinique/frontend-areas';
import { useDashboardAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import { Skeleton } from '@beautinique/frontend-components';
import {
  ComboBoxFormField,
  Form,
  FormError,
  SubmitButton,
  useZodForm,
} from '@beautinique/frontend-forms';
import { MailIcon } from '@beautinique/frontend-icons';
import { istDay } from '@beautinique/shared-clock';
import {
  AREA_ROLE_LEVELS,
  baseRoleOf,
  identityPermissions,
  INVITE_HOURS,
  isNationalRole,
} from '@beautinique/shared-contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useWatch } from 'react-hook-form';
import { useLocation } from 'react-router';
import { custom, strictObject, string } from 'zod';

import { inviteStart, isInviteRole, type InviteRole, type PlaceCodes } from './address.ts';
import { ListLoading } from './frame.tsx';
import { InviteList, invitedToast } from './invite-list.tsx';
import {
  aRole,
  lastDayMax,
  givenRoleOf,
  PLACE_ASKED,
  placeWords,
  roleName,
  type GivenRole,
  type GivenRoles,
  type StaffInvite,
} from './parts.ts';
import { PersonFields, personChecks } from './person-fields.tsx';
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
    ...personChecks(today),
    role: custom<InviteRole>(isInviteRole, 'Choose the role.'),
    placeCode: string().nullable(),
  }).refine(({ role, placeCode }) => isNationalRole(role) || (placeCode ?? '') !== '', {
    path: ['placeCode'],
    error: PLACE_ASKED,
  });

/** What the address asked of a role that has a place: the code of it. */
const codeOf = (role: InviteRole, codes: PlaceCodes): string => {
  const base = baseRoleOf(role);
  return isNationalRole(base) ? '' : (codes[AREA_ROLE_LEVELS[base]] ?? '');
};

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
            toasts.add(invitedToast(invited));
            await onDone();
          },
        )
      }
    >
      <FormError />
      <PersonFields
        today={today}
        roles={roles}
        emailAbout="On the allowlist already; the code goes here."
      />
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

/** Every invite that waits, the newest first: those to a role that Master made come apart (D-546). */
function invitesOf(list: {
  invites: readonly StaffInvite[];
  subRoleInvites?: readonly StaffInvite[] | undefined;
}): readonly StaffInvite[] {
  // An id starts with its time, so the greater one is the newer.
  return [...list.invites, ...(list.subRoleInvites ?? [])].sort((a, b) => (a.id < b.id ? 1 : -1));
}

/** What an invite is to: a role in a place, or for all of India. */
function InviteRows({ invite }: { invite: StaffInvite }) {
  const role = givenRoleOf(invite);
  return (
    <>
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
    </>
  );
}

/** The Invites tab: a new invite, and those that wait. */
export function InvitesTab({ part }: { part: RefObject<HTMLElement | null> }) {
  const { search } = useLocation();
  const client = useStaffClient();
  const readPageAgain = useReadPageAgain();
  const { clock } = useDashboardAuth();
  const canChange = useCan(identityPermissions.staffAppoint.name);
  const list = useQuery({ ...client.invites.query(), select: invitesOf });
  const given = useGivenRoles({ enabled: canChange });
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
      {list.isPending ? <ListLoading>Loading the invites</ListLoading> : null}
      <InviteList
        invites={list.data}
        calls={{
          sendAgain: {
            route: client.inviteSendAgain.route,
            send: (inviteId) => client.inviteSendAgain({ params: { inviteId } }),
          },
          cancel: {
            route: client.inviteCancel.route,
            send: (inviteId) => client.inviteCancel({ params: { inviteId } }),
          },
          readAgain: async () => {
            const again = await list.refetch();
            return again.isSuccess ? again.data : undefined;
          },
          refresh: readPageAgain,
        }}
        canChange={canChange}
        rows={(invite) => <InviteRows invite={invite} />}
        part={part}
      />
    </div>
  );
}
