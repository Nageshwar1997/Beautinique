import { HelpPage, HelpTopic, type ShellNavItem } from '@beautinique/frontend-app-shell';
import {
  AUTH_PATHS,
  DashboardSession,
  DashboardSignInHelp,
  usePagesClient,
} from '@beautinique/frontend-auth-ui';
import {
  BusinessIcon,
  HomeIcon,
  KeyIcon,
  MailIcon,
  MapPointIcon,
  MonitorIcon,
  SearchIcon,
  SecurityIcon,
  SettingsIcon,
  UserIcon,
} from '@beautinique/frontend-icons';
import {
  catalogPermissions,
  gatewayPermissions,
  identityPermissions,
  logisticsPermissions,
} from '@beautinique/shared-contracts';

import { APP_NAME, HOST } from './app.ts';
import { AUDIT_PERMISSION } from './audit-views.ts';
import { BoxesBell } from './bell.tsx';
import { INBOX_PERMISSION } from './boxes.ts';
import { MASTER_ROUTES } from './client.ts';
import { MasterProvider } from './master.tsx';

export { Inbox } from './inbox.tsx';
export { Ops } from './ops.tsx';

// The pages inside the session: one chunk of their own, which a visit that starts at sign-in loads
// only after it (DS-10.9, D-505).

/** Master's nav (DS-5.6): each phase adds its own pages (20-app-master ST-2 on). */
export const NAV: readonly ShellNavItem[] = Object.freeze([
  {
    id: 'ops',
    label: 'Ops',
    href: '/',
    icon: <MonitorIcon size={20} />,
    permission: gatewayPermissions.opsStatusRead.name,
  },
  {
    id: 'inbox',
    label: 'Inbox',
    href: '/inbox',
    icon: <MailIcon size={20} />,
    permission: INBOX_PERMISSION,
  },
  {
    id: 'audit',
    label: 'Audit',
    href: '/audit',
    icon: <SearchIcon size={20} />,
    permission: AUDIT_PERMISSION,
  },
  {
    id: 'access',
    label: 'Access',
    href: '/access',
    icon: <KeyIcon size={20} />,
    // The Allowlist tab's; the page shows each tab by its own permission (D-521).
    permission: identityPermissions.allowlistRead.name,
  },
  {
    id: 'staff',
    label: 'Staff',
    href: '/staff',
    icon: <UserIcon size={20} />,
    permission: identityPermissions.staffRead.name,
  },
  {
    id: 'applications',
    label: 'Sellers',
    href: '/sellers',
    icon: <BusinessIcon size={20} />,
    permission: catalogPermissions.sellerRead.name,
  },
  {
    id: 'locations',
    label: 'Locations',
    href: '/locations',
    icon: <MapPointIcon size={20} />,
    permission: logisticsPermissions.locationRead.name,
  },
  {
    id: 'areas',
    label: 'Areas',
    href: '/areas',
    icon: <HomeIcon size={20} />,
    permission: logisticsPermissions.areaRead.name,
  },
  {
    id: 'settings',
    label: 'Settings',
    href: '/settings',
    icon: <SettingsIcon size={20} />,
    permission: gatewayPermissions.settingsRead.name,
  },
  {
    id: 'security',
    label: 'Security',
    href: AUTH_PATHS.security,
    icon: <SecurityIcon size={20} />,
  },
]);

/** The session's layout: the staff shell, its nav, the Inbox's bell and the account menu. */
export function SessionLayout() {
  return (
    <DashboardSession
      nav={NAV}
      helpHref="/help"
      creditsHref="/credits"
      askWho="the owner"
      actions={<BoxesBell />}
    />
  );
}

/** The session: its layout, with the app's client for these pages, whose routes come with them. */
export function MasterSession() {
  return (
    <MasterProvider client={usePagesClient(MASTER_ROUTES)}>
      <SessionLayout />
    </MasterProvider>
  );
}

/** Master's Help page (D-505): what each part is for, and who helps with signing in. */
export function MasterHelp() {
  return (
    <HelpPage
      appName={APP_NAME}
      host={HOST}
      signInHelp={
        <DashboardSignInHelp>
          Only the owner&apos;s break-glass command on the laptop gives a new setup code; the manual
          of {APP_NAME} says how.
        </DashboardSignInHelp>
      }
    >
      <HelpTopic title="Ops">
        The first page: the open alerts, the server&apos;s wakes of the last day, the day of the
        last backup (red after 8 days), and each service&apos;s daily jobs, dead letters and failed
        timers. &quot;Retry&quot; runs one of them once more and is written to the audit trail.
      </HelpTopic>
      <HelpTopic title="Inbox">
        The Ops and Security alerts, all or only the open ones; a row you open is read. The bell at
        the top counts the unread ones. &quot;Alerts on this device&quot; turns the push alerts on
        or off and sends a test push.
      </HelpTopic>
      <HelpTopic title="Audit">
        Who did what (the audit entries), the security events and the request logs, a tab each.
        Write why you read them, choose the window and press Show; the first read asks for a fresh
        code. The reason stays until you leave the page, and every read is itself kept in the audit.
      </HelpTopic>
      <HelpTopic title="Access">
        Who may sign in to the live site, and the kill switches. &quot;Show the allowlist&quot; asks
        for a fresh code, then you can add an email or remove one; removing ends its sessions. The
        entry that alone lets you in cannot be removed. A kill switch pauses its flow for every user
        at once, and &quot;End all sessions&quot; signs out everyone but you. Each change needs a
        fresh code and is kept in the audit trail.
      </HelpTopic>
      <HelpTopic title="Staff">
        Who works here, with their role and places. A State Admin has a state, a Super Admin a
        district and an Admin a sub-district; one person can have more than one place of their role.
        A Seller Ops Executive and a Seller Ops Lead work for all of India, so they have no place:
        they check who wants to sell, and the Lead answers the appeals too. To add someone, put
        their email on the allowlist on the Access page, then send an invite from the Invites tab:
        its code goes to their email, works for 72 hours and only in the app of the role. Each place
        has a last day, a year away at most; 30 days before it they get an email and you an alert.
        &quot;Take away&quot; works at once, and with the last place they are signed out.
        &quot;Reset the authenticator&quot; is for a lost phone: it gives a setup token to hand to
        them. On the Roles tab you make a role of your own: a part of what an Admin, a Super Admin
        or a State Admin does, given by an invite to someone new. A change of it is at once
        everyone&apos;s who has it, and it can be deleted once nobody has it and no invite to it
        waits. The Sellers tab has every account of the Seller app, found by name or email: the
        sellers&apos; own, and those of a store&apos;s staff with their role there. It has the same
        reset, for one who lost both the authenticator and the recovery codes. Every change needs a
        fresh code and is kept in the audit trail.
      </HelpTopic>
      <HelpTopic title="Sellers">
        Who wants to sell here, to read only: the applications that wait, the appeals, the ones sent
        back and approved, and the new states of approved sellers. Seller Ops answers them in the
        Admin app and opens their documents; here you see the names of the documents. One that waits
        for more than 3 days is &quot;Late&quot;; the number of days is on the Settings page. The
        sellers&apos; accounts, with the reset of an authenticator, are on the Staff page.
      </HelpTopic>
      <HelpTopic title="Locations">
        India&apos;s states, districts, sub-districts and pincodes, from the Local Government
        Directory. Make the file on the laptop with npm run location:prepare, then &quot;Choose the
        file&quot;: it goes in parts and a dry run shows what it would change. &quot;Apply&quot;
        asks for a fresh code and writes only what changed, in the background; a record not in the
        file is retired, never deleted, and an Admin&apos;s chosen primary sub-district stays.
      </HelpTopic>
      <HelpTopic title="Areas">
        Where orders can come from. A place goes on from the bottom: an Admin turns on a
        sub-district once its hub and the hub&apos;s staff are in, a Super Admin a district once its
        main warehouse and staff are in and a sub-district is on, and you a state once a district is
        on. A place is live when its own switch and every one above it are on. &quot;Turn on&quot;
        and &quot;Turn off&quot; take a reason and a fresh code; a state that is not ready says what
        it lacks. A place turned off is &quot;Closing&quot; first: no new order comes in, and it
        goes off by itself once 30 minutes are over and no order or return is open there; till then
        &quot;Keep it open&quot; brings it back. The Staff list tab has the roles every hub and
        warehouse needs: &quot;Change&quot; shows which live places would be short before you save.
        The Delivery tab has the fee, the cut-off and the trip, the days to deliver, the closed
        days, paying on delivery and the holidays: choose a state, a district or a sub-district to
        give it a value of its own, or change them for all of India. The nearest value is in force,
        and the holidays of every level add up. The Waitlist tab has how many people wait for a
        pincode that is not served, by district, the most waited first, with what each district
        still needs. Every change is kept in the audit trail.
      </HelpTopic>
      <HelpTopic title="Settings">
        The numbers each service runs on, such as the sign-in lock, the emails of a day and the
        upload limits, a tab for each service. &quot;Change&quot; takes the new value and why, then
        a fresh code; &quot;Use the default&quot; sends it back. A change works at once, and the
        audit trail keeps both values with your name. The Gateway tab only shows its limits: they
        change with a new release.
      </HelpTopic>
      <HelpTopic title="Security">
        &quot;My devices&quot; shows where you are signed in, in every app, and signs out one of
        them or all the others. Below it are your recovery codes; new ones need a fresh code from
        the authenticator.
      </HelpTopic>
    </HelpPage>
  );
}
