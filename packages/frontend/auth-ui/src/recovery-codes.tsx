import { Alert, Button, Checkbox, Dialog } from '@beautinique/frontend-components';
import { ChevronRightIcon } from '@beautinique/frontend-icons';
import { formatDate, formatTime, type Clock } from '@beautinique/shared-clock';
import { useEffect, useRef, useState } from 'react';
import { NavigationType, useBlocker } from 'react-router';

import { STAFF_AUTH_PATHS } from './config.tsx';
import { CopyButton } from './copy-button.tsx';

/** At this many unused codes or fewer, the app says to make new ones (D-504 rule 3). */
export const FEW_RECOVERY_CODES = 3;

/** "Only 2 recovery codes left. Make new ones.", or `undefined` while enough are left. */
export function fewCodesMessage(left: number): string | undefined {
  if (left > FEW_RECOVERY_CODES) return undefined;
  if (left === 0) return 'No recovery codes left. Make new ones.';
  return `Only ${String(left)} recovery ${left === 1 ? 'code' : 'codes'} left. Make new ones.`;
}

/** The text of the download and of the print: the codes, and whose they are. */
export function recoveryCodesText(
  codes: readonly string[],
  account: { appName: string; email: string },
  made: Date,
): string {
  return [
    `Beautinique ${account.appName}: recovery codes`,
    `Account: ${account.email}`,
    `Made: ${formatDate(made)}, ${formatTime(made)}`,
    '',
    ...codes,
    '',
    'Each code works once, when your authenticator app is not with you. Keep them somewhere safe.',
    '',
  ].join('\n');
}

/** Prints only the codes: a page of its own in a hidden frame, gone once printed. */
function printText(title: string, text: string) {
  for (const old of document.querySelectorAll('iframe[data-recovery-codes]')) old.remove();
  const frame = document.createElement('iframe');
  frame.dataset['recoveryCodes'] = '';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  Object.assign(frame.style, { position: 'fixed', width: '0', height: '0', border: '0' });
  document.body.append(frame);
  const view = frame.contentWindow;
  const page = frame.contentDocument;
  if (view === null || page === null) {
    frame.remove();
    return;
  }
  page.title = title;
  const pre = page.createElement('pre');
  pre.textContent = text;
  page.body.append(pre);
  view.addEventListener('afterprint', () => {
    frame.remove();
  });
  view.focus();
  view.print();
}

/**
 * A link or the back button before "I saved them" asks first (D-504 rule 3). The end of the session
 * never waits for an answer: it replaces the page with the sign-in.
 */
function LeaveGuard() {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation, historyAction }) =>
      currentLocation.pathname !== nextLocation.pathname &&
      !(
        historyAction === NavigationType.Replace &&
        nextLocation.pathname === STAFF_AUTH_PATHS.signIn
      ),
  );
  return (
    <Dialog
      role="alertdialog"
      size="sm"
      title="Leave without saving your codes?"
      isOpen={blocker.state === 'blocked'}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.();
      }}
      footer={(close) => (
        <>
          <Button
            variant="secondary"
            onPress={() => {
              blocker.proceed?.();
            }}
          >
            Leave
          </Button>
          <Button variant="primary" onPress={close}>
            Stay and save them
          </Button>
        </>
      )}
    >
      You will not see these codes again, and any older ones no longer work.
    </Dialog>
  );
}

export interface RecoveryCodesViewProps {
  codes: readonly string[];
  /** The account and the app, in the file and on the print. */
  email: string;
  appName: string;
  /** The button after "I saved them", such as "Continue to sign in". */
  continueLabel: string;
  onContinue: () => void;
  clock: Clock;
}

/**
 * The new recovery codes, shown once (D-504 rule 3): a grid, "Copy all", "Download" (a `.txt`
 * made in the browser) and "Print". "Continue" waits for "I saved them", and leaving the page
 * before it asks first: the app's own question inside the app, the browser's for the rest.
 */
export function RecoveryCodesView({
  codes,
  email,
  appName,
  continueLabel,
  onContinue,
  clock,
}: RecoveryCodesViewProps) {
  const [saved, setSaved] = useState(false);
  const [made] = useState(() => clock.now());
  const list = useRef<HTMLOListElement>(null);
  const text = recoveryCodesText(codes, { appName, email }, made);

  useEffect(() => {
    if (saved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [saved]);

  return (
    <div className="flex flex-col gap-5">
      {saved ? null : <LeaveGuard />}
      <Alert tone="warning" title="Save these recovery codes now">
        You will not see them again. If your phone is not with you, one code signs you in once.
      </Alert>
      <ol
        ref={list}
        aria-label="Recovery codes"
        className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border border-border bg-surface-muted p-4 font-mono text-base tracking-wider tabular-nums select-all"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <CopyButton
          text={codes.join('\n')}
          label="Copy all"
          copiedLabel="Codes copied"
          target={list}
        />
        <Button
          variant="outline"
          size="sm"
          onPress={() => {
            const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = `beautinique-${appName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-recovery-codes.txt`;
            link.click();
            URL.revokeObjectURL(url);
          }}
        >
          Download
        </Button>
        <Button
          variant="outline"
          size="sm"
          onPress={() => {
            printText(`Beautinique ${appName}: recovery codes`, text);
          }}
        >
          Print
        </Button>
      </div>
      <Checkbox isSelected={saved} onChange={setSaved}>
        I saved them
      </Checkbox>
      <Button
        variant="gradient"
        fullWidth
        isDisabled={!saved}
        endIcon={<ChevronRightIcon size={20} />}
        onPress={onContinue}
      >
        {continueLabel}
      </Button>
    </div>
  );
}
