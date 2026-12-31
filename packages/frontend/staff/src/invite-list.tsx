import { outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { Card } from '@beautinique/frontend-app-shell';
import {
  dayWords,
  momentWords,
  useFocusAfterChange,
  type FailedRoute,
} from '@beautinique/frontend-areas';
import { isStepUpCancelled, useDashboardAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import { Badge, Button, type ToastContent } from '@beautinique/frontend-components';
import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode, type RefObject } from 'react';

import { TakeAwayDialog } from './dialogs.tsx';
import { EmptyNote } from './frame.tsx';

// The invites that wait, on every Staff page: how each stands, a new code of one, and its cancel.

/** An invite that is not accepted yet, whatever its role is. */
export interface WaitingInvite {
  id: string;
  name: string;
  email: string;
  lastDay: string;
  /** `null` while its email has not gone. */
  sentAt: string | null;
  expiresAt: string;
  expired: boolean;
  /** Whoever sent it cannot give its role now. */
  stopped?: boolean | undefined;
}

export interface InviteCalls<I> {
  sendAgain: { route: FailedRoute; send: (inviteId: string) => Promise<I> };
  cancel: { route: FailedRoute; send: (inviteId: string) => Promise<unknown> };
  /** The invites as they are now; `undefined` when they cannot be read. */
  readAgain: () => Promise<readonly I[] | undefined>;
  /** Reads the whole page again. */
  refresh: () => Promise<unknown>;
}

/** What is said of an invite just made: its email may not have gone. */
export const invitedToast = ({
  name,
  email,
  sentAt,
}: Pick<WaitingInvite, 'name' | 'email' | 'sentAt'>): ToastContent =>
  sentAt === null
    ? {
        title: `${name} is invited`,
        description: 'Its email did not go. Send it again from the list below.',
        tone: 'warning',
      }
    : {
        title: `${name} is invited`,
        description: `The code is in the inbox of ${email}.`,
        tone: 'success',
      };

function InviteState({ invite }: { invite: WaitingInvite }) {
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

interface InviteCardProps<I> {
  invite: I;
  index: number;
  calls: InviteCalls<I>;
  canChange: boolean;
  rows: (invite: I) => ReactNode;
  onCancel: (invite: I) => void;
}

function InviteCard<I extends WaitingInvite>({
  invite,
  index,
  calls,
  canChange,
  rows,
  onCancel,
}: InviteCardProps<I>) {
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const sent = (again: I) => {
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
    mutationFn: (before: I) =>
      stepUp.run(() => calls.sendAgain.send(before.id), `Send the invite of ${before.email} again`),
    onSuccess: sent,
    onError: async (error, before) => {
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, calls.sendAgain.route);
      // A new code has a new end. With no `sentAt` yet its email may still be on its way, and then
      // another code now would stop the one that is about to come.
      let now: I | undefined;
      const went = await outcomeOf(failure, calls.readAgain, (invites) => {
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
    onSettled: calls.refresh,
  });
  return (
    <Card title={invite.name} index={Math.min(index, 12)} aside={<InviteState invite={invite} />}>
      <p className="text-sm wrap-anywhere text-foreground-muted">{invite.email}</p>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        {rows(invite)}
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

export interface InviteListProps<I extends WaitingInvite> {
  /** The invites that wait; `undefined` until they were read once. */
  invites: readonly I[] | undefined;
  calls: InviteCalls<I>;
  canChange: boolean;
  /** What the invite is to: the rows (`dt` and `dd`) before its last day. */
  rows: (invite: I) => ReactNode;
  /** The tab itself: the focus comes here when a card goes with its button (DS-8.4). */
  part: RefObject<HTMLElement | null>;
}

/** The invites that wait, each with "Send again" and "Cancel" for who may change them. */
export function InviteList<I extends WaitingInvite>({
  invites,
  calls,
  canChange,
  rows,
  part,
}: InviteListProps<I>) {
  const focusAfterChange = useFocusAfterChange(invites);
  const [cancelling, setCancelling] = useState<I | null>(null);
  return (
    <>
      {invites === undefined ? null : invites.length === 0 ? (
        <EmptyNote>No invite is waiting.</EmptyNote>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {invites.map((invite, index) => (
            <InviteCard
              key={invite.id}
              invite={invite}
              index={index}
              calls={calls}
              canChange={canChange}
              rows={rows}
              onCancel={setCancelling}
            />
          ))}
        </div>
      )}
      <TakeAwayDialog
        asked={cancelling}
        title={({ name }) => `Cancel the invite of ${name}?`}
        confirm="Cancel the invite"
        dismiss="Keep it"
        route={calls.cancel.route}
        send={({ id }) => calls.cancel.send(id)}
        action={({ email }) => `Cancel the invite of ${email}`}
        done={({ name }) => `The invite of ${name} is cancelled`}
        failed={{ notDone: 'Not cancelled', unknown: 'Not known whether it was cancelled' }}
        readAgain={calls.readAgain}
        isDone={(now, { id }) => !now.some((one) => one.id === id)}
        refresh={calls.refresh}
        focusAfter={part}
        onSent={() => {
          focusAfterChange(() => part.current);
        }}
        onClose={() => {
          setCancelling(null);
        }}
      >
        {() => <p>The code in their email stops working. You can invite them again.</p>}
      </TakeAwayDialog>
    </>
  );
}
