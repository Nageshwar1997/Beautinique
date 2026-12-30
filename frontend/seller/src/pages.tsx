import { Card, HelpPage, HelpTopic, type ShellNavItem } from '@beautinique/frontend-app-shell';
import {
  AUTH_PATHS,
  DashboardSession,
  DashboardSignInHelp,
  useDashboardSession,
  type CurrentSession,
} from '@beautinique/frontend-auth-ui';
import { Link } from '@beautinique/frontend-components';
import { HomeIcon, SecurityIcon } from '@beautinique/frontend-icons';
import { formatDate, formatTime } from '@beautinique/shared-clock';
import type { ReactNode } from 'react';

import { APP_NAME, DATA_NOTICE_PATH, HOST } from './app.ts';
import { ApplicationOnHome } from './onboarding/home.tsx';

// The pages inside the session: one chunk of their own, which a visit that starts at sign-in loads
// only after it (DS-10.9, D-505).

/** Seller's nav (DS-5.5): Home and Security now; each phase adds its own pages (D-551 rule 6). */
export const NAV: readonly ShellNavItem[] = Object.freeze([
  { id: 'home', label: 'Home', href: '/', icon: <HomeIcon size={20} /> },
  {
    id: 'security',
    label: 'Security',
    href: AUTH_PATHS.security,
    icon: <SecurityIcon size={20} />,
  },
]);

/** The session's layout: the dashboard shell, its nav and the account menu. */
export function SessionLayout() {
  return <DashboardSession nav={NAV} helpHref="/help" creditsHref="/credits" />;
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
          {APP_NAME} for 7 days. Your devices and your recovery codes are on the{' '}
          <Link href={AUTH_PATHS.security}>Security</Link> page.
        </p>
      </Card>
    </div>
  );
}

export function Home() {
  const { session } = useDashboardSession();
  return (
    <HomeView session={session}>
      <ApplicationOnHome />
    </HomeView>
  );
}

/** Seller's Help page (D-505): what each part is for, and who helps with signing in. */
export function SellerHelp() {
  return (
    <HelpPage appName={APP_NAME} host={HOST} signInHelp={<DashboardSignInHelp />}>
      <HelpTopic title="Home">
        Your application to sell, in five parts that you do in any order: your business, your brand,
        your GST, the contacts for customers and the agreement. Once all are done you review it and
        send it, and the answer comes here. You can take it back until then. Below it is when your
        session ends.
      </HelpTopic>
      <HelpTopic title="Security">
        &quot;My devices&quot; shows where you are signed in, in every app, and signs out one of
        them or all the others. Below it are your recovery codes; new ones need a fresh code from
        the authenticator.
      </HelpTopic>
      <HelpTopic title="Your data">
        What this app keeps about you, why, for how long, and your rights are in the{' '}
        <Link href={DATA_NOTICE_PATH}>Data notice</Link>.
      </HelpTopic>
    </HelpPage>
  );
}
