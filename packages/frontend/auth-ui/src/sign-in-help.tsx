import type { ReactNode } from 'react';

export interface StaffSignInHelpProps {
  /**
   * Who helps a person who lost the authenticator and the recovery codes both.
   * @default the Master, who resets the authenticator
   */
  children?: ReactNode;
}

/** The "Signing in" part of a staff app's Help page, for `HelpPage`'s `signInHelp` (D-505). */
export function StaffSignInHelp({
  children = (
    <>
      Ask the Master to reset your authenticator: you get a setup code, then you choose a new
      password and set up the authenticator again.
    </>
  ),
}: StaffSignInHelpProps) {
  return (
    <>
      <p>
        Authenticator not with you? Sign in with one of your recovery codes in place of the code,
        then make new codes on the Security page.
      </p>
      <p>
        Forgot your password? Use &quot;Forgot password?&quot; on the sign-in page: a code goes to
        your email, and you also need your authenticator or a recovery code.
      </p>
      <p>Lost the authenticator and the codes both? {children}</p>
    </>
  );
}
