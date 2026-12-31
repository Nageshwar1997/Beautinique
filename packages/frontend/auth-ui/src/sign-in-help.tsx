import type { ReactNode } from 'react';

import { useDashboardAuth } from './config.tsx';
import type { DashboardFamily } from './family.ts';

export interface DashboardSignInHelpProps {
  /**
   * Who helps a person who lost the authenticator and the recovery codes both.
   * @default the Master, or for a partner Beautinique, who reset the authenticator
   */
  children?: ReactNode;
}

const WHO_RESETS: Readonly<Record<DashboardFamily, string>> = Object.freeze({
  staff:
    'Ask the Master to reset your authenticator: you get a setup code, then you choose a new password and set up the authenticator again.',
  partner:
    'Ask Beautinique to reset your authenticator: you get a setup token, then you choose a new password and set up the authenticator again.',
});

/** The "Signing in" part of an app's Help page, for `HelpPage`'s `signInHelp` (D-505). */
export function DashboardSignInHelp({ children }: DashboardSignInHelpProps) {
  const { family } = useDashboardAuth();
  return (
    <>
      <p>
        Authenticator not with you? Sign in with one of your recovery codes in place of the code,
        then make new codes on the Security page.
      </p>
      {family === 'partner' ? (
        <p>
          No authenticator on your account? Then a browser that is new to it asks for a code from
          your email too. You can add an authenticator app on the Security page.
        </p>
      ) : null}
      <p>
        Forgot your password? Use &quot;Forgot password?&quot; on the sign-in page: a code goes to
        your email, and you also need your authenticator or a recovery code
        {family === 'partner' ? ', if you have one' : ''}.
      </p>
      <p>Lost the authenticator and the codes both? {children ?? WHO_RESETS[family]}</p>
    </>
  );
}
