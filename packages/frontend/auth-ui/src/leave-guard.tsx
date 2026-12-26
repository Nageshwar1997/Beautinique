import { Button, Dialog } from '@beautinique/frontend-components';
import { useEffect, type ReactNode } from 'react';
import { NavigationType, useBlocker } from 'react-router';

import { STAFF_AUTH_PATHS } from './config.tsx';

export interface LeaveGuardProps {
  /** The question, such as "Leave without saving your codes?". */
  title: string;
  /** The button that stays, such as "Stay and save them". */
  stay: string;
  /** What is lost by leaving. */
  children: ReactNode;
}

/**
 * While it is on the page, leaving asks first (D-504 rule 3): for what is shown once, such as the
 * recovery codes. A link or the back button gets the app's own question, a reload or a closed tab
 * the browser's. The end of the session never waits for an answer: it replaces the page with the
 * sign-in.
 */
export function LeaveGuard({ title, stay, children }: LeaveGuardProps) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation, historyAction }) =>
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search) &&
      !(
        historyAction === NavigationType.Replace &&
        nextLocation.pathname === STAFF_AUTH_PATHS.signIn
      ),
  );
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, []);
  return (
    <Dialog
      role="alertdialog"
      size="sm"
      title={title}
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
            {stay}
          </Button>
        </>
      )}
    >
      {children}
    </Dialog>
  );
}
