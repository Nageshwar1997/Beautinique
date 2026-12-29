import { HelpPage, HelpTopic, type ShellNavItem } from '@beautinique/frontend-app-shell';
import { Choose } from '@beautinique/frontend-areas';
import { AUTH_PATHS, DashboardSession, DashboardSignInHelp } from '@beautinique/frontend-auth-ui';
import { MailIcon, MapPointIcon, SecurityIcon } from '@beautinique/frontend-icons';
import { INBOX_PATH, INBOX_PERMISSION, OwnInbox, OwnInboxBell } from '@beautinique/frontend-inbox';
import { logisticsPermissions } from '@beautinique/shared-contracts';

import { APP_NAME, HOST } from './app.ts';

// The pages inside the session: one chunk of their own, which a visit that starts at sign-in loads
// only after it (DS-10.9, D-505).

/** Admin's nav (DS-5.6): the sub-district, the Inbox and Security; each phase adds its own (D-534). */
export const NAV: readonly ShellNavItem[] = Object.freeze([
  {
    id: 'sub-district',
    label: 'Sub-district',
    href: '/',
    under: ['/sub-districts'],
    icon: <MapPointIcon size={20} />,
    permission: logisticsPermissions.areaRead.name,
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
    href: AUTH_PATHS.security,
    icon: <SecurityIcon size={20} />,
  },
]);

/** Who gives a staff person a permission they lack: staff come only by invite (08-identity). */
const ASK_WHO = 'the person who invited you';

/** The session's layout: the staff shell, its nav, the Inbox's bell and the account menu. */
export function SessionLayout() {
  return (
    <DashboardSession
      nav={NAV}
      helpHref="/help"
      creditsHref="/credits"
      askWho={ASK_WHO}
      actions={<OwnInboxBell />}
    />
  );
}

/** The first page: straight to the person's only sub-district, or the choice of one (D-534 rule 1). */
export function ChooseSubDistrict() {
  return <Choose level="subDistrict" />;
}

/** What needs the person in their sub-districts (D-549). */
export function Inbox() {
  return (
    <OwnInbox about="What needs you in your sub-districts, the newest first. A row you open is read." />
  );
}

/** Admin's Help page (D-505): what each part is for, and who helps with signing in. */
export function AdminHelp() {
  return (
    <HelpPage appName={APP_NAME} host={HOST} signInHelp={<DashboardSignInHelp />}>
      <HelpTopic title="Sub-district">
        Its hub, its staff and its switch: it turns on once the hub, the staff and every pincode are
        in place, and goes live when its district and its state are on too. Turned off, it is
        &quot;Closing&quot; first: no new order comes in, and it goes off by itself once 30 minutes
        are over and nothing is open there; &quot;Keep it open&quot; puts a mistake right.
        &quot;Delivery&quot; shows the fee, the times, the closed days and the holidays in force
        there, each with where it is set; the Master changes them. &quot;Pincodes&quot; are those
        the hub serves or could serve: &quot;Looks right&quot; keeps a pincode&apos;s primary
        sub-district, &quot;Change&quot; moves it. &quot;No mapping&quot; are the state&apos;s
        pincodes with no sub-district yet: &quot;Map here&quot; takes one. With a role that the
        Master made you do a part of this: what is not yours has no button.
      </HelpTopic>
      <HelpTopic title="Inbox">
        What needs you: a hub of yours that is on and has been short of staff for half an hour, with
        a link to its page. It says &quot;Resolved&quot; once the staff is there or the hub is off.
        The bell at the top counts what you have not read, and an email comes too, by day.
      </HelpTopic>
      <HelpTopic title="Security">
        &quot;My devices&quot; shows where you are signed in, in every app, and signs out one of
        them or all the others. Below it are your recovery codes; new ones need a fresh code from
        the authenticator.
      </HelpTopic>
    </HelpPage>
  );
}
