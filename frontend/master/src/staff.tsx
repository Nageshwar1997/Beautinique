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
import {
  nameOf,
  PeopleTab,
  StaffPage,
  type PeopleTabProps,
  type StaffMember,
} from '@beautinique/frontend-staff';
import { identityPermissions, STAFF_ACCOUNT_ROLES } from '@beautinique/shared-contracts';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { at } from './format.ts';
import { useMasterClient } from './master.tsx';
import { RolesTab } from './staff-roles.tsx';

// Master's Staff page (D-545): the page that every app of the areas has, with everyone in it, and
// what is Master's alone: the reset of an authenticator (SR-037) and the roles that Master makes
// (D-546).

interface SetupToken {
  member: StaffMember;
  setupToken: string;
  expiresAt: string;
}

/**
 * The new setup token, shown once: only "I gave it to them" closes it, and leaving the page asks
 * first. Nothing else keeps it, so it goes with the dialog.
 */
function TokenDialog({ token, onClose }: { token: SetupToken | null; onClose: () => void }) {
  const text = useRef<HTMLParagraphElement>(null);
  return (
    <Dialog
      role="alertdialog"
      title={token === null ? '' : `The setup token of ${nameOf(token.member)}`}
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
            they set a new password and authenticator on the setup page of their app. It works once,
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
  member: open,
  onReset,
  onClose,
}: {
  member: StaffMember | null;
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
    mutationFn: async (member: StaffMember) => ({
      member,
      ...(await stepUp.run(
        () => client.authenticatorReset({ params: { accountId: member.accountId } }),
        `Reset the authenticator of ${nameOf(member)}`,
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
    </ConfirmDialog>
  );
}

/** The people, each with the reset of their authenticator. */
function People(props: Pick<PeopleTabProps, 'part' | 'role'>) {
  const canReset = useCan(identityPermissions.authenticatorReset.name);
  const [resetting, setResetting] = useState<StaffMember | null>(null);
  const [token, setToken] = useState<SetupToken | null>(null);
  return (
    <>
      <PeopleTab
        {...props}
        roles={STAFF_ACCOUNT_ROLES}
        action={(member) =>
          canReset ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Reset the authenticator of ${nameOf(member)}`}
              onPress={() => {
                setResetting(member);
              }}
            >
              Reset the authenticator
            </Button>
          ) : null
        }
      />
      <ResetDialog
        member={resetting}
        onReset={setToken}
        onClose={() => {
          setResetting(null);
        }}
      />
      <TokenDialog
        token={token}
        onClose={() => {
          setToken(null);
        }}
      />
    </>
  );
}

/** The Staff page: the people with their roles in places, the invites, and the roles Master makes. */
export function Staff() {
  const client = useMasterClient();
  return (
    <StaffPage
      about="Who works here, their role and their places."
      people={(props) => <People {...props} />}
      tabs={[
        {
          id: 'roles',
          label: 'Roles',
          routeKey: client.subRoles.routeKey,
          show: (part) => <RolesTab part={part} />,
        },
      ]}
    />
  );
}
