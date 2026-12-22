import {
  CreditsPage,
  HelpPage,
  HelpTopic,
  type ShellNavItem,
} from '@beautinique/frontend-app-shell';
import { Choose } from '@beautinique/frontend-areas';
import { STAFF_AUTH_PATHS, StaffSession } from '@beautinique/frontend-auth-ui';
import { MapPointIcon, SecurityIcon } from '@beautinique/frontend-icons';
import { IconCredits } from '@beautinique/frontend-icons/credits';
import { logisticsPermissions } from '@beautinique/shared-contracts';

import { APP_NAME, HOST } from './app.ts';

// The pages inside the session: one chunk of their own, which a visit that starts at sign-in loads
// only after it (DS-10.9, D-505).

/** Super Admin's nav (DS-5.6, D-537 rule 2): the district and Security; each phase adds its own. */
export const NAV: readonly ShellNavItem[] = Object.freeze([
  {
    id: 'district',
    label: 'District',
    href: '/',
    // A sub-district's page is a part of its district here.
    under: ['/districts', '/sub-districts'],
    icon: <MapPointIcon size={20} />,
    permission: logisticsPermissions.areaRead.name,
  },
  {
    id: 'security',
    label: 'Security',
    href: STAFF_AUTH_PATHS.security,
    icon: <SecurityIcon size={20} />,
  },
]);

/** Who gives a staff person a permission they lack: staff come only by invite (08-identity). */
const ASK_WHO = 'the person who invited you';

/** The session's layout: the staff shell, its nav and the account menu. */
export function SessionLayout() {
  return <StaffSession nav={NAV} helpHref="/help" creditsHref="/credits" askWho={ASK_WHO} />;
}

/** The first page: straight to the person's only district, or the choice of one (D-537 rule 2). */
export function ChooseDistrict() {
  return <Choose level="district" />;
}

export function Credits() {
  return (
    <CreditsPage>
      <IconCredits headingLevel={2} />
    </CreditsPage>
  );
}

/** Super Admin's Help page: what each part is for, and who helps with signing in. */
export function SuperAdminHelp() {
  return (
    <HelpPage
      appName={APP_NAME}
      host={HOST}
      signInHelp={
        <>
          <p>
            Authenticator not with you? Sign in with one of your recovery codes in place of the
            code, then make new codes on the Security page.
          </p>
          <p>
            Forgot your password? Use &quot;Forgot password?&quot; on the sign-in page: a code goes
            to your email, and you also need your authenticator or a recovery code.
          </p>
          <p>
            Lost the authenticator and the codes both? Ask the Master to reset your authenticator:
            you get a setup code, then you choose a new password and set up the authenticator again.
          </p>
        </>
      }
    >
      <HelpTopic title="District">
        Its main warehouse, the warehouse&apos;s staff and its switch: it turns on once the
        warehouse and its staff are in and one of its sub-districts is on, and goes live when its
        state is on too. &quot;Delivery&quot; shows the fee, the times, the closed days and the
        holidays in force there, each with where it is set; the Master changes them. Below are its
        sub-districts: &quot;Falls short&quot; shows the ones that still need something.
      </HelpTopic>
      <HelpTopic title="Sub-district">
        Its hub and its pincodes, as its Admin has them. You can turn it on or off, say that a
        pincode &quot;Looks right&quot;, &quot;Change&quot; its sub-district (to any other of your
        district too) and &quot;Map here&quot; one with no mapping. The hub&apos;s record and staff
        are its Admin&apos;s to keep.
      </HelpTopic>
      <HelpTopic title="Security">
        &quot;My devices&quot; shows where you are signed in, in every app, and signs out one of
        them or all the others. Below it are your recovery codes; new ones need a fresh code from
        the authenticator.
      </HelpTopic>
    </HelpPage>
  );
}
