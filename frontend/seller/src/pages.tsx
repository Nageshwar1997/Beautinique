import { Card, HelpPage, HelpTopic, type ShellNavItem } from '@beautinique/frontend-app-shell';
import {
  AUTH_PATHS,
  DashboardSession,
  DashboardSignInHelp,
  useDashboardSession,
  usePagesClient,
  type CurrentSession,
} from '@beautinique/frontend-auth-ui';
import { Link } from '@beautinique/frontend-components';
import { HomeIcon, MailIcon, SecurityIcon, UserIcon } from '@beautinique/frontend-icons';
import { INBOX_PATH, INBOX_PERMISSION, OwnInbox, OwnInboxBell } from '@beautinique/frontend-inbox';
import { STAFF_PATH } from '@beautinique/frontend-staff';
import { formatDate, formatTime } from '@beautinique/shared-clock';
import { identityPermissions, STORE_STAFF_KEPT_DAYS } from '@beautinique/shared-contracts';
import type { ReactNode } from 'react';

import { APP_NAME, HOST } from './app.ts';
import { SELLER_ROUTES } from './client.ts';
import { ApplicationOnHome } from './onboarding/home.tsx';
import { SellerProvider } from './seller.tsx';
import { StoreStaffHome } from './store/staff-home.tsx';

// The pages inside the session: one chunk of their own, which a visit that starts at sign-in loads
// only after it (DS-10.9, D-505).

/** Seller's nav (DS-5.5): Home, the store's staff (D-554), the Inbox (D-553) and Security. */
export const NAV: readonly ShellNavItem[] = Object.freeze([
  { id: 'home', label: 'Home', href: '/', icon: <HomeIcon size={20} /> },
  {
    id: 'staff',
    label: 'Staff',
    href: STAFF_PATH,
    icon: <UserIcon size={20} />,
    permission: identityPermissions.storeStaffRead.name,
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

/** The session's layout: the dashboard shell, its nav, the Inbox's bell and the account menu. */
export function SessionLayout() {
  return (
    <DashboardSession
      nav={NAV}
      helpHref="/help"
      creditsHref="/credits"
      askWho="the Account Owner of your store"
      actions={<OwnInboxBell />}
    />
  );
}

/** The session: its layout, with the app's client for these pages, whose routes come with them. */
export function SellerSession() {
  return (
    <SellerProvider client={usePagesClient(SELLER_ROUTES)}>
      <SessionLayout />
    </SellerProvider>
  );
}

/** When the session ends whatever the user does (D-181), in India's time. */
function sessionEnd(endsAt: string): string {
  const at = new Date(endsAt);
  return `${formatDate(at)}, ${formatTime(at)}`;
}

/** The first page: who is signed in, what there is to do, and until when (D-551 rule 6). */
export function HomeView({
  session,
  children,
}: {
  session: Pick<CurrentSession, 'email' | 'endsAt'>;
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-6 px-gutter py-8">
      <header className="flex flex-col gap-2">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Welcome
        </h1>
        <p className="text-foreground-muted">
          Signed in as <span className="wrap-anywhere text-foreground">{session.email}</span>.
        </p>
      </header>
      {children}
      <Card title="Your session" index={1} headingLevel={2}>
        <p className="text-foreground-muted">
          It ends by {sessionEnd(session.endsAt)} at the latest, and sooner if you do not open{' '}
          {APP_NAME} for 7 days. Your devices, and how you sign in, are on the{' '}
          <Link href={AUTH_PATHS.security}>Security</Link> page.
        </p>
      </Card>
    </div>
  );
}

export function Home() {
  const { session } = useDashboardSession();
  const { storeRole } = session;
  return (
    <HomeView session={session}>
      {storeRole === undefined ? <ApplicationOnHome /> : <StoreStaffHome {...storeRole} />}
    </HomeView>
  );
}

/** What Seller Ops answered, and the news of the store (D-553 rules 8 and 9). */
export function Inbox() {
  return (
    <OwnInbox about="The answers of Seller Ops and the news of your store, the newest first. A row you open is read." />
  );
}

/** Seller's Help page (D-505): what each part is for, and who helps with signing in. */
export function SellerHelp() {
  return (
    <HelpPage appName={APP_NAME} host={HOST} signInHelp={<DashboardSignInHelp />}>
      <HelpTopic title="Home">
        Your application to sell, in five parts that you do in any order: your business, your brand,
        your GST, the contacts for customers and the agreement. Once all are done you review it and
        send it, and the answer comes here. You can take it back until then. If it is sent back, put
        right what it says and send it again; or, if you find the answer wrong, &quot;Appeal&quot;
        it once: the Lead of Seller Ops, who did not give it, looks at it. Once you are approved,
        Home shows your store and its states, and leads to who customers reach, which you change
        whenever you like. Where we open a warehouse, you can add the state with its GSTIN and
        certificate. If you work in the store of someone else, Home shows your role and the record
        of that store.
      </HelpTopic>
      <HelpTopic title="Staff">
        For the Account Owner of an approved store. Invite someone with a name, an email that has no
        account in this app, one role and its last day: the code goes to that email. Change the role
        or the last day later, or take the role away: it works at once. For {STORE_STAFF_KEPT_DAYS}{' '}
        days after a role ends you can give one again, then the account is deleted. Every change
        asks for a fresh code from your authenticator.
      </HelpTopic>
      <HelpTopic title="Inbox">
        The answers of Seller Ops to your application, your appeal and your states, and the states
        that you can add. The bell at the top counts what you have not read. An answer comes by
        email too, by day.
      </HelpTopic>
      <HelpTopic title="Security">
        &quot;My devices&quot; shows where you are signed in, in every app, and signs out one of
        them or all the others. Below it are your recovery codes, and new ones need a fresh code
        from the authenticator. If you sign in without an authenticator app, you can add one there.
      </HelpTopic>
      <HelpTopic title="Your data">
        What this app keeps about you, why, for how long, and your rights are in the{' '}
        <Link href={AUTH_PATHS.dataNotice}>Data notice</Link>.
      </HelpTopic>
    </HelpPage>
  );
}
