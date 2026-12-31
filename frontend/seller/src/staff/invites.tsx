import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { useFocusAfterChange, useSubmitChange } from '@beautinique/frontend-areas';
import { useDashboardAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import { Alert } from '@beautinique/frontend-components';
import { Form, FormError, SubmitButton, useZodForm } from '@beautinique/frontend-forms';
import { MailIcon } from '@beautinique/frontend-icons';
import {
  InviteList,
  invitedToast,
  lastDayMax,
  ListLoading,
  PersonFields,
  personChecks,
} from '@beautinique/frontend-staff';
import { istDay } from '@beautinique/shared-clock';
import { INVITE_HOURS, STORE_ROLE_NAMES, STORE_ROLES } from '@beautinique/shared-contracts';
import type { RefObject } from 'react';
import { enum as enumOf, strictObject } from 'zod';

import { useSellerClient } from '../seller.tsx';
import {
  placesTaken,
  ROLE_OPTIONS,
  useReadStaffAgain,
  useStoreStaff,
  type StoreStaff,
} from './store-staff.ts';

// The invites of the store (D-554 rules 3 to 6): a name, an email that has no account in this app, one
// role and its last day. The code goes to the email alone.

const inviteSchema = (today: string) =>
  strictObject({ ...personChecks(today), role: enumOf(STORE_ROLES) });

function InviteForm({ today, onInvited }: { today: string; onInvited: () => void }) {
  const client = useSellerClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const submitChange = useSubmitChange();
  const readAgain = useReadStaffAgain();
  const empty = {
    name: '',
    email: '',
    role: STORE_ROLES[0],
    lastDay: lastDayMax(today),
  };
  const form = useZodForm(inviteSchema(today), { defaultValues: empty });
  return (
    <Form
      form={form}
      aria-label="Invite someone"
      onSubmit={(body) =>
        submitChange(
          form,
          client.storeInvite.route,
          () => undefined,
          async () => {
            const invited = await stepUp.run(
              () => client.storeInvite({ body }),
              `Invite ${body.email} as ${STORE_ROLE_NAMES[body.role]}`,
            );
            form.reset(empty);
            toasts.add(invitedToast(invited));
            onInvited();
            await readAgain();
          },
        )
      }
    >
      <FormError />
      <PersonFields
        today={today}
        roles={ROLE_OPTIONS}
        emailAbout="The code goes here. Use one that has no account in this app."
      />
      <SubmitButton variant="primary" className="self-start" startIcon={<MailIcon size={20} />}>
        Send the invite
      </SubmitButton>
    </Form>
  );
}

/** What stands in the way of one more invite now, if anything does (D-554 rule 5). */
function wayBlocked(staff: StoreStaff): { title: string; next: string } | null {
  const { people, invitesLeft } = staff.limits;
  if (placesTaken(staff) >= people) {
    return {
      title: `Your store has its ${String(people)} people`,
      next: 'The invites that wait count too. Take a role away, or cancel an invite, to invite someone else.',
    };
  }
  return invitesLeft === 0
    ? { title: 'No more invites today', next: 'You can send the next one tomorrow.' }
    : null;
}

function InviteCard({
  staff,
  today,
  onInvited,
}: {
  staff: StoreStaff;
  today: string;
  onInvited: () => void;
}) {
  const blocked = wayBlocked(staff);
  const { invitesLeft } = staff.limits;
  return (
    <Card title="Invite someone" index={0}>
      <p className="text-sm text-foreground-muted">
        They make their account with the code from the email, in this app, within {INVITE_HOURS}{' '}
        hours. For now every role only sees the record of your store: the work of each comes to this
        app later.
      </p>
      {blocked === null ? (
        <>
          <InviteForm today={today} onInvited={onInvited} />
          <p className="text-sm text-foreground-muted">
            {invitesLeft === 1 ? '1 more invite' : `${String(invitesLeft)} more invites`} can go out
            today.
          </p>
        </>
      ) : (
        <Alert tone="info" title={blocked.title}>
          {blocked.next}
        </Alert>
      )}
    </Card>
  );
}

/** The Invites tab: a new invite, and those that wait. */
export function InvitesTab({ part }: { part: RefObject<HTMLElement | null> }) {
  const client = useSellerClient();
  const { clock } = useDashboardAuth();
  const staff = useStoreStaff();
  const refresh = useReadStaffAgain();
  const focusAfterChange = useFocusAfterChange(staff.data);
  return (
    <div className="flex flex-col gap-4">
      <ReadProblem page={staff} route={client.storeStaff.route} what="The invites" />
      {staff.isPending ? <ListLoading>Loading the invites</ListLoading> : null}
      {staff.data === undefined ? null : (
        <InviteCard
          staff={staff.data}
          today={istDay(clock.now())}
          onInvited={() => {
            // The last place taken, the form goes with its button.
            focusAfterChange(() => part.current);
          }}
        />
      )}
      <InviteList
        invites={staff.data?.invites}
        calls={{
          sendAgain: {
            route: client.storeInviteSendAgain.route,
            send: (inviteId) => client.storeInviteSendAgain({ params: { inviteId } }),
          },
          cancel: {
            route: client.storeInviteCancel.route,
            send: (inviteId) => client.storeInviteCancel({ params: { inviteId } }),
          },
          readAgain: async () => {
            const again = await staff.refetch();
            return again.isSuccess ? again.data.invites : undefined;
          },
          refresh,
        }}
        canChange
        rows={({ role }) => (
          <>
            <dt className="text-foreground-muted">Role</dt>
            <dd className="font-medium">{STORE_ROLE_NAMES[role]}</dd>
          </>
        )}
        part={part}
      />
    </div>
  );
}
