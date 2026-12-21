import {
  CreditsPage,
  HelpPage,
  HelpTopic,
  type ShellNavItem,
} from '@beautinique/frontend-app-shell';
import {
  STAFF_AUTH_PATHS,
  StaffSession,
  useStaffSession,
  type CurrentSession,
} from '@beautinique/frontend-auth-ui';
import { Link } from '@beautinique/frontend-components';
import { HomeIcon, SecurityIcon } from '@beautinique/frontend-icons';
import { IconCredits } from '@beautinique/frontend-icons/credits';
import { formatDate, formatTime } from '@beautinique/shared-clock';

import { APP_NAME, HOST } from './app.ts';

// The pages inside the session: one chunk of their own, which a visit that starts at sign-in loads
// only after it (DS-10.9, D-505).

/** Admin's nav (DS-5.6): Home and Security now; each phase adds its own pages (D-532). */
export const NAV: readonly ShellNavItem[] = Object.freeze([
  { id: 'home', label: 'Home', href: '/', icon: <HomeIcon size={20} /> },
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

export function Credits() {
  return (
    <CreditsPage>
      <IconCredits headingLevel={2} />
    </CreditsPage>
  );
}

/** When the session ends whatever the user does (D-181), in India's time. */
function sessionEnd(endsAt: string): string {
  const at = new Date(endsAt);
  return `${formatDate(at)}, ${formatTime(at)}`;
}

/** Admin's first page: who is signed in, and until when (18-app-admin ST-1, D-532). */
export function HomeView({ session }: { session: Pick<CurrentSession, 'email' | 'endsAt'> }) {
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-8 px-gutter py-8">
      <header className="flex flex-col gap-2">
        <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
          Welcome
        </h1>
        <p className="text-foreground-muted">
          Signed in as <span className="wrap-anywhere text-foreground">{session.email}</span>.
        </p>
      </header>
      <section aria-labelledby="home-session" className="flex flex-col gap-3">
        <h2 id="home-session" className="text-xl font-semibold">
          Your session
        </h2>
        <p className="text-foreground-muted">
          It ends by {sessionEnd(session.endsAt)} at the latest, and sooner if you leave {APP_NAME}{' '}
          idle. Your recovery codes and authenticator are on the{' '}
          <Link href={STAFF_AUTH_PATHS.security}>Security</Link> page.
        </p>
      </section>
    </div>
  );
}

export function Home() {
  const { session } = useStaffSession();
  return <HomeView session={session} />;
}

/** Admin's Help page (D-505): what each part is for, and who helps with signing in. */
export function AdminHelp() {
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
      <HelpTopic title="Home">Who is signed in, and when the session ends.</HelpTopic>
      <HelpTopic title="Security">
        Your session and your recovery codes. New codes need a fresh code from the authenticator.
      </HelpTopic>
    </HelpPage>
  );
}
