import { outcomeOf, toUiError } from '@beautinique/frontend-api-client';
import { ConfirmDialog, type FailedRoute } from '@beautinique/frontend-areas';
import { isStepUpCancelled, useDashboardAuth, useStepUp } from '@beautinique/frontend-auth-ui';
import { Button, Dialog } from '@beautinique/frontend-components';
import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode, type RefObject } from 'react';

// The two dialogs of every Staff page: a form about one person, and a question before something is
// taken away.

/** What a dialog is open for, or was open for last: that stays on it while it leaves. */
export function useLast<T>(open: T | null): T | null {
  const [last, setLast] = useState(open);
  if (open !== null && open !== last) setLast(open);
  return open ?? last;
}

export interface FormDialogProps {
  title: string;
  description?: string | undefined;
  isOpen: boolean;
  /** Where the focus goes when the button that opened it has gone (DS-8.4). */
  focusAfter: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** The form, which says while its change is on its way: the dialog stays till then. */
  children: (onSending: (isSending: boolean) => void) => ReactNode;
}

/** The dialog of a form: while its change is on its way it stays, since a failure must find it. */
export function FormDialog({
  title,
  description,
  isOpen,
  focusAfter,
  onClose,
  children,
}: FormDialogProps) {
  const [isSending, setSending] = useState(false);
  return (
    <Dialog
      title={title}
      description={description}
      isOpen={isOpen}
      focusAfter={focusAfter}
      onOpenChange={(open) => {
        if (!open && !isSending) onClose();
      }}
    >
      {children(setSending)}
    </Dialog>
  );
}

/** "Cancel" and the form's own button, at the end of a dialog's form. */
export function FormButtons({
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

export interface TakeAwayDialogProps<T, L> {
  /** What is asked about; `null` while nothing is. */
  asked: T | null;
  title: (what: T) => string;
  confirm: string;
  /** The way out, in other words where the action is itself a cancel. @default 'Cancel' */
  dismiss?: string;
  /** What comes of it. */
  children: (what: T) => ReactNode;
  route: FailedRoute;
  send: (what: T) => Promise<unknown>;
  /** The action, as the question for a fresh code names it. */
  action: (what: T) => string;
  /** Said once it is done. */
  done: (what: T) => string;
  /** Said when it is not, and when nobody can say. */
  failed: { notDone: string; unknown: string };
  /** What is there now, for a change whose answer was lost; `undefined` when it cannot be read. */
  readAgain: () => Promise<L | undefined>;
  /** Whether it is done, by what is there now; `undefined` when that does not tell. */
  isDone: (now: L, what: T) => boolean | undefined;
  /** Reads the whole page again. */
  refresh: () => Promise<unknown>;
  /** Where the focus goes when the button that asked has gone (DS-8.4). */
  focusAfter: RefObject<HTMLElement | null>;
  onSent: () => void;
  onClose: () => void;
}

/** Asks before something is taken away, takes it with a fresh code, and says how that went. */
export function TakeAwayDialog<T, L>({
  asked,
  title,
  confirm,
  dismiss,
  children,
  route,
  send,
  action,
  done,
  failed,
  readAgain,
  isDone,
  refresh,
  focusAfter,
  onSent,
  onClose,
}: TakeAwayDialogProps<T, L>) {
  const last = useLast(asked);
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const taken = (what: T) => {
    toasts.add({ title: done(what), tone: 'success' });
  };
  const take = useMutation({
    mutationFn: (what: T) => stepUp.run(() => send(what), action(what)),
    onSuccess: (_answer, what) => {
      taken(what);
    },
    onError: async (error, what) => {
      if (isStepUpCancelled(error)) return;
      const failure = toUiError(error, route);
      const went = await outcomeOf(failure, readAgain, (now) => isDone(now, what));
      if (went === 'done') {
        taken(what);
        return;
      }
      toasts.add({ title: failed[went], description: failure.message, tone: 'error' });
    },
    onSettled: async () => {
      onSent();
      onClose();
      await refresh();
    },
  });
  return (
    <ConfirmDialog
      title={last === null ? confirm : title(last)}
      isOpen={asked !== null}
      focusAfter={focusAfter}
      isPending={take.isPending}
      confirm={confirm}
      {...(dismiss === undefined ? {} : { dismiss })}
      destructive
      onConfirm={() => {
        if (asked !== null) take.mutate(asked);
      }}
      onClose={onClose}
    >
      {last === null ? null : children(last)}
    </ConfirmDialog>
  );
}
