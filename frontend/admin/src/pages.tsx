import {
  HelpPage,
  HelpTopic,
  PermissionDenied,
  type ShellNavItem,
} from '@beautinique/frontend-app-shell';
import { Choose } from '@beautinique/frontend-areas';
import {
  AUTH_PATHS,
  DashboardSession,
  DashboardSignInHelp,
  usePagesClient,
} from '@beautinique/frontend-auth-ui';
import { useCan } from '@beautinique/frontend-authz';
import { BusinessIcon, MailIcon, MapPointIcon, SecurityIcon } from '@beautinique/frontend-icons';
import { INBOX_PATH, INBOX_PERMISSION, OwnInbox, OwnInboxBell } from '@beautinique/frontend-inbox';
import { SELLERS_PATH, SELLERS_PERMISSION, SellersBadge } from '@beautinique/frontend-sellers';
import { logisticsPermissions } from '@beautinique/shared-contracts';
import { Navigate } from 'react-router';

import { AdminProvider } from './admin.tsx';
import { APP_NAME, HOST } from './app.ts';
import { ADMIN_ROUTES } from './client.ts';

// The pages inside the session: one chunk of their own, which a visit that starts at sign-in loads
// only after it (DS-10.9, D-505).

/** Admin's nav (DS-5.6), each item for whose role has it: a sub-district's Admin, or Seller Ops. */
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
    id: 'sellers',
    label: 'Sellers',
    href: SELLERS_PATH,
    icon: <BusinessIcon size={20} />,
    badge: <SellersBadge />,
    permission: SELLERS_PERMISSION,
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

/** The session: its layout, with the app's client for these pages, whose routes come with them. */
export function AdminSession() {
  return (
    <AdminProvider client={usePagesClient(ADMIN_ROUTES)}>
      <SessionLayout />
    </AdminProvider>
  );
}

/**
 * The first page after sign-in: the person's only sub-district or the choice of one (D-534 rule 1),
 * or the sellers who wait, for Seller Ops (D-553 rule 5).
 */
export function Start() {
  const hasAreas = useCan(logisticsPermissions.areaRead.name);
  const hasSellers = useCan(SELLERS_PERMISSION);
  if (hasAreas) return <Choose level="subDistrict" />;
  if (hasSellers) return <Navigate to={SELLERS_PATH} replace />;
  return <PermissionDenied permission={logisticsPermissions.areaRead.name} askWho={ASK_WHO} />;
}

/** What needs the person in their work (D-549). */
export function Inbox() {
  return <OwnInbox about="What needs you, the newest first. A row you open is read." />;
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
      <HelpTopic title="Sellers">
        For Seller Ops: who wants to sell here. &quot;To check&quot; has the applications that wait,
        the oldest first; after 3 days one is &quot;Late&quot;. Open one, look at each part with its
        documents and say &quot;Looks right&quot; or &quot;Needs a change&quot; with a reason.
        &quot;Approve&quot; works once every part looks right; &quot;Send it back&quot; gives the
        seller your reasons to put right. &quot;Appeals&quot; are answers that a seller finds wrong:
        the Lead looks at them again, never one they gave themselves. &quot;New states&quot; are
        more states of approved sellers, each with its GSTIN and certificate. Each document you open
        and each answer is kept in the audit trail.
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
