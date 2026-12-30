import { toUiError } from '@beautinique/frontend-api-client';
import { ConfirmDialog } from '@beautinique/frontend-areas';
import {
  CopyButton,
  isStepUpCancelled,
  LeaveGuard,
  useDashboardAuth,
  useStepUp,
} from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import { Button, Dialog } from '@beautinique/frontend-components';
import { nameOf } from '@beautinique/frontend-staff';
import { identityPermissions } from '@beautinique/shared-contracts';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';

import { at } from './format.ts';
import { useMasterClient } from './master.tsx';

// The reset of a lost authenticator (SR-037), Master's alone: of a person of the staff (D-491), and
// of a seller (D-551 rule 5). The setup token shows once, for Master to hand over.

/** Whose authenticator it is: a person of the staff, or a seller. */
export interface AccountHolder {
  accountId: string;
  name: string | null;
  email: string;
}

/** What is not the same for the staff and for the sellers. */
interface Words {
  /** Where the token goes: "their app". */
  app: string;
  /** What to be sure of before the reset. */
  caution?: string;
}

interface SetupToken {
  holder: AccountHolder;
  setupToken: string;
  expiresAt: string;
}

/**
 * The new setup token, shown once: only "I gave it to them" closes it, and leaving the page asks
 * first. Nothing else keeps it, so it goes with the dialog.
 */
function TokenDialog({
  token,
  app,
  onClose,
}: Pick<Words, 'app'> & { token: SetupToken | null; onClose: () => void }) {
  const text = useRef<HTMLParagraphElement>(null);
  return (
    <Dialog
      role="alertdialog"
      title={token === null ? '' : `The setup token of ${nameOf(token.holder)}`}
      isOpen={token !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      footer={(close) => (
        <Button variant="primary" onPress={close}>
          I gave it to them
        </Button>
      )}
    >
      {token === null ? null : (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-foreground-muted">
            Hand it to them yourself, in person or on a call: you will not see it again. With it
            they set a new password and authenticator on the setup page of {app}. It works once,
            until {at(token.expiresAt)}.
          </p>
          <p
            ref={text}
            className="rounded-lg border border-border bg-surface-muted p-3 font-mono text-sm wrap-anywhere select-all"
          >
            {token.setupToken}
          </p>
          <CopyButton
            text={token.setupToken}
            label="Copy the token"
            copiedLabel="Token copied"
            target={text}
            className="self-start"
          />
          <LeaveGuard title="Leave without the setup token?" stay="Stay and copy it">
            You will not see it again. Without it, reset their authenticator once more to get
            another.
          </LeaveGuard>
        </div>
      )}
    </Dialog>
  );
}

function ResetDialog({
  holder: open,
  caution,
  onReset,
  onClose,
}: Pick<Words, 'caution'> & {
  holder: AccountHolder | null;
  onReset: (token: SetupToken) => void;
  onClose: () => void;
}) {
  // The last one stays on the dialog while it leaves.
  const [last, setLast] = useState(open);
  if (open !== null && open !== last) setLast(open);
  const client = useMasterClient();
  const stepUp = useStepUp();
  const { toasts } = useDashboardAuth();
  const reset = useMutation({
    mutationFn: async (holder: AccountHolder) => ({
      holder,
      ...(await stepUp.run(
        () => client.authenticatorReset({ params: { accountId: holder.accountId } }),
        `Reset the authenticator of ${nameOf(holder)}`,
      )),
    }),
    // The dialog alone keeps the token, not the cache of the changes.
    gcTime: 0,
    onSuccess: onReset,
    onError: (error) => {
      if (isStepUpCancelled(error)) return;
      toasts.add({
        // With no answer the old one may be gone already: another reset gives a token all the same.
        title: 'No setup token came back',
        description: `${toUiError(error, client.authenticatorReset.route).message} Reset it again to get one.`,
        tone: 'error',
      });
    },
    onSettled: () => {
      onClose();
      reset.reset();
    },
  });
  return (
    <ConfirmDialog
      title={`Reset the authenticator of ${last === null ? 'this person' : nameOf(last)}?`}
      isOpen={open !== null}
      isPending={reset.isPending}
      confirm="Reset"
      destructive
      onConfirm={() => {
        if (open !== null) reset.mutate(open);
      }}
      onClose={onClose}
    >
      <p>
        For a lost phone with no recovery code left. They are signed out everywhere, and cannot sign
        in until they set up again with the token you get next.
      </p>
      {caution === undefined ? null : <p className="mt-3 font-medium">{caution}</p>}
    </ConfirmDialog>
  );
}

/**
 * The reset for a list of people: the button of each one, and the dialogs once for the whole list.
 * There is no button for who may not reset.
 */
export function useAuthenticatorReset({ app, caution }: Words): {
  button: (holder: AccountHolder) => ReactNode;
  dialogs: ReactNode;
} {
  const canReset = useCan(identityPermissions.authenticatorReset.name);
  const [resetting, setResetting] = useState<AccountHolder | null>(null);
  const [token, setToken] = useState<SetupToken | null>(null);
  return {
    button: (holder) =>
      canReset ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Reset the authenticator of ${nameOf(holder)}`}
          onPress={() => {
            setResetting(holder);
          }}
        >
          Reset the authenticator
        </Button>
      ) : null,
    dialogs: (
      <>
        <ResetDialog
          holder={resetting}
          {...(caution === undefined ? {} : { caution })}
          onReset={setToken}
          onClose={() => {
            setResetting(null);
          }}
        />
        <TokenDialog
          token={token}
          app={app}
          onClose={() => {
            setToken(null);
          }}
        />
      </>
    ),
  };
}
