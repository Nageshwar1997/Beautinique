import {
  CreditsPage,
  HelpPage,
  HelpTopic,
  type ShellNavItem,
} from '@beautinique/frontend-app-shell';
import { Choose, ChooseState } from '@beautinique/frontend-areas';
import { STAFF_AUTH_PATHS, StaffSession } from '@beautinique/frontend-auth-ui';
import {
  MailIcon,
  MapIcon,
  MapPointIcon,
  SecurityIcon,
  UserIcon,
} from '@beautinique/frontend-icons';
import { IconCredits } from '@beautinique/frontend-icons/credits';
import { INBOX_PATH, INBOX_PERMISSION, OwnInbox, OwnInboxBell } from '@beautinique/frontend-inbox';
import { identityPermissions, logisticsPermissions } from '@beautinique/shared-contracts';

import { APP_NAME, HOST } from './app.ts';

// The pages inside the session: one chunk of their own, which a visit that starts at sign-in loads
// only after it (DS-10.9, D-505).

/**
 * Super Admin's nav (DS-5.6, D-537 rule 2): the district, the state for whoever answers for a whole
 * one (D-541 rule 7), the staff for whoever may give a role (D-547), the Inbox (D-549) and Security;
 * each phase adds its own.
 */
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
    id: 'state',
    label: 'State',
    href: '/states',
    icon: <MapIcon size={20} />,
    permission: logisticsPermissions.legalManage.name,
  },
  {
    id: 'staff',
    label: 'Staff',
    href: '/staff',
    icon: <UserIcon size={20} />,
    permission: identityPermissions.staffRead.name,
  },
  {
    id: 'inbox',
    label: 'Inbox',
    href: INBOX_PATH,
    icon: <MailIcon size={20} />,
    permission: INBOX_PERMISSION,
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

/** The session's layout: the staff shell, its nav, the Inbox's bell and the account menu. */
export function SessionLayout() {
  return (
    <StaffSession
      nav={NAV}
      helpHref="/help"
      creditsHref="/credits"
      askWho={ASK_WHO}
      actions={<OwnInboxBell />}
    />
  );
}

/** The first page: straight to the person's only district, or the choice of one (D-537 rule 2). */
export function ChooseDistrict() {
  return <Choose level="district" />;
}

/** The state's first page: straight to the only one, or the choice of one (D-541 rule 7). */
export { ChooseState };

/** What needs the person in their places (D-549). */
export function Inbox() {
  return (
    <OwnInbox about="What needs you in your places, the newest first. A row you open is read." />
  );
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
        sub-districts, each with its Admin and since when: &quot;Falls short&quot; shows the ones
        that still need something. With a role that the Master made you do a part of this: what is
        not yours has no button.
      </HelpTopic>
      <HelpTopic title="Turning a place off">
        A place that is turned off is &quot;Closing&quot; first: no new order comes in, and what is
        open there goes on as usual. It goes off by itself once 30 minutes are over and no order or
        return is open. Turned off by mistake? &quot;Keep it open&quot; brings it back as it was.
      </HelpTopic>
      <HelpTopic title="State">
        Only for whoever answers for a whole state: all its districts with their switches, their
        Super Admins, what each still needs and how many people wait for it, and the state&apos;s
        legal checklist, whose records are dummy ones and stop nothing. &quot;Escalations&quot; has
        what of the staff is to be put right: a district with no Super Admin, a sub-district that is
        on with no Admin, and a role that ends within 30 days. A row goes by itself once it is put
        right. A district&apos;s own page is where it is made ready; the Master turns the state on
        or off.
      </HelpTopic>
      <HelpTopic title="Staff">
        The people whose role you give: a State Admin gives the Super Admins of the state&apos;s
        districts, a Super Admin the Admins of the district&apos;s sub-districts, and each the roles
        that the Master made under these. On the Invites tab write their name and email, and choose
        the role, the place and the last day, a year away at most: the code goes to their email,
        works for 72 hours and only in the app of the role. The email must be on the allowlist, and
        only the Master can add it there. On the People tab you give one more place, change a last
        day or take a place away: that works at once, and with the last place they are signed out.
        &quot;Also works elsewhere&quot; is someone with a place outside your area too. An invite
        says &quot;Stopped&quot; when whoever sent it cannot give the role any more: &quot;Send
        again&quot; makes it yours. Every change needs a fresh code and is kept in the audit trail.
      </HelpTopic>
      <HelpTopic title="Sub-district">
        Its hub and its pincodes, as its Admin has them. You can turn it on or off, say that a
        pincode &quot;Looks right&quot;, &quot;Change&quot; its sub-district (to any other of your
        district too) and &quot;Map here&quot; one with no mapping. The hub&apos;s record and staff
        are its Admin&apos;s to keep.
      </HelpTopic>
      <HelpTopic title="Inbox">
        What needs you: a hub or a main warehouse of your places that is on and has been short of
        staff for half an hour, with a link to its page. It says &quot;Resolved&quot; once the staff
        is there or the place is off. The bell at the top counts what you have not read, and an
        email comes too, by day.
      </HelpTopic>
      <HelpTopic title="Security">
        &quot;My devices&quot; shows where you are signed in, in every app, and signs out one of
        them or all the others. Below it are your recovery codes; new ones need a fresh code from
        the authenticator.
      </HelpTopic>
    </HelpPage>
  );
}
