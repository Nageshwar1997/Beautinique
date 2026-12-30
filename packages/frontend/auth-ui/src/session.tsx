import { resetApiState, toUiError } from '@beautinique/frontend-api-client';
import {
  ErrorState,
  MAIN_ID,
  DashboardShell,
  signInPath,
  type ShellNavItem,
} from '@beautinique/frontend-app-shell';
import { Skeleton } from '@beautinique/frontend-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';

import type { CurrentSession } from './client.ts';
import { AUTH_PATHS, useDashboardAuth, type SignInNotice } from './config.tsx';
import { IDLE_TIMING_OF } from './family.ts';
import { StepUpProvider } from './step-up.tsx';
import { isSigningOut, markSigningOut } from './unfinished-sign-out.ts';

// The signed-in part of a dashboard app (D-498, D-504 rule 8): the session route is the first call
// after the wake, its answer lives only in the query cache (D-498), and it gives the shell the
// permissions, the account and the two ends of the session. Every end of the session (sign-out, no
// act for the 30 minutes of staff or the 7 days of a seller, the last moment of D-181, a refused
// refresh, another tab, another device) clears the cache and the app's stores and goes to sign-in,
// with the page to come back to (SR-021, SR-095).

/** Why a session ends, here or in another tab (`elsewhere`) or from another device (D-535). */
export type SessionEnd = 'signOut' | 'idle' | 'limit' | 'ended' | 'elsewhere' | 'otherDevice';

export interface DashboardSessionValue {
  session: CurrentSession;
  /** Closes the account here and in the other tabs, and opens sign-in, which tells the server. */
  signOut: () => void;
}

const SessionContext = createContext<DashboardSessionValue | null>(null);

/** The signed-in session; only under `DashboardSession`. */
export function useDashboardSession(): DashboardSessionValue {
  const value = useContext(SessionContext);
  if (value === null) throw new Error('useDashboardSession works only inside DashboardSession.');
  return value;
}

const NOTICES: Readonly<Record<SessionEnd, SignInNotice | undefined>> = Object.freeze({
  signOut: undefined,
  idle: 'idle',
  limit: 'limit',
  ended: 'ended',
  elsewhere: 'ended',
  otherDevice: 'otherDevice',
});

/** A session's last moment is "the limit" when the end comes this close to it. */
const AT_LIMIT_MS = 1_000;

export interface DashboardSessionProps {
  /** The whole nav; the sidebar keeps only what the person can open (DS-5.6). */
  nav: readonly ShellNavItem[];
  /** The one place for help (DS-8.10). */
  helpHref: string;
  creditsHref: string;
  /** Who gives a missing permission, on PermissionDenied. */
  askWho?: string;
  /** The app's own buttons in the header, such as Master's alerts (D-508). */
  actions?: ReactNode;
  /** The pages. @default <Outlet /> */
  children?: ReactNode;
}

/** The shape of the layout while the session route answers, or the end of it (DS-6.4). */
function SessionSkeleton({ label = 'Loading your account' }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border bg-surface px-gutter">
        <Skeleton className="h-6 w-28" />
        <span className="ms-auto flex gap-2">
          <Skeleton shape="circle" className="size-9" />
          <Skeleton shape="circle" className="size-9" />
        </span>
      </div>
      <div className="flex flex-1">
        <div className="hidden w-64 shrink-0 flex-col gap-3 border-e border-border bg-surface p-4 lg:flex">
          {['a', 'b', 'c', 'd'].map((key) => (
            <Skeleton key={key} className="h-8 w-full" />
          ))}
        </div>
        <main
          id={MAIN_ID}
          aria-busy="true"
          className="flex flex-1 flex-col gap-4 px-gutter py-6 md:py-8"
        >
          <p role="status" className="sr-only">
            {label}
          </p>
          <Skeleton className="h-8 w-56" />
          <Skeleton shape="block" className="h-40 w-full" />
        </main>
      </div>
    </div>
  );
}

/** The layout route of the signed-in pages of a dashboard app. */
export function DashboardSession({
  nav,
  helpHref,
  creditsHref,
  askWho,
  actions,
  children,
}: DashboardSessionProps) {
  const auth = useDashboardAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const here = useRef('/');
  here.current = `${location.pathname}${location.search}${location.hash}`;
  const ending = useRef(false);
  const hadSession = useRef(false);
  const [leaving, setLeaving] = useState(false);

  const method = auth.client.currentSession;
  // The person signed out and the server has not heard it yet: sign-in finishes that first.
  const [unfinished] = useState(isSigningOut);
  const query = useQuery({ ...method.query(), enabled: !unfinished });
  if (query.data !== undefined) hadSession.current = true;

  const end = useCallback(
    (reason: SessionEnd, heard = false) => {
      if (ending.current) return;
      ending.current = true;
      const { client, events } = auth;
      // Only the person's own sign-out goes to a plain sign-in; any other end comes back here.
      const target =
        reason === 'signOut' ? AUTH_PATHS.signIn : signInPath(here.current, AUTH_PATHS.signIn);
      // An app that opens with no session has nothing to say, unless another device ended it: that
      // is said whenever the app is opened next (D-535 rule 3).
      const notice = hadSession.current || reason === 'otherDevice' ? NOTICES[reason] : undefined;
      void (async () => {
        if (reason === 'signOut') {
          // Every tab closes now: sign-in sends it, and says so until the server has answered.
          markSigningOut();
        } else if (reason === 'idle' || reason === 'limit') {
          // The server ends these two by itself, so an answer that never comes is no matter. It is
          // waited for here, as a late one would take a newer session's cookies away, but the page
          // goes at once (D-181).
          setLeaving(true);
          await client.signOut().catch(() => undefined);
        }
        // What another tab said is not said again.
        if (!heard) events.broadcastSignedOut({ byOtherDevice: reason === 'otherDevice' });
        auth.handOff(notice === undefined ? {} : { notice });
        await navigate(target, { replace: true });
        await resetApiState(queryClient);
        auth.onClear();
      })();
    },
    [auth, navigate, queryClient],
  );

  useEffect(
    () =>
      auth.events.onSessionEnded(({ byOtherDevice }) => {
        end(byOtherDevice ? 'otherDevice' : 'ended');
      }),
    [auth.events, end],
  );
  useEffect(
    () =>
      auth.events.onSignedOutElsewhere(({ byOtherDevice }) => {
        end(byOtherDevice ? 'otherDevice' : 'elsewhere', true);
      }),
    [auth.events, end],
  );

  const failure = query.error === null ? undefined : toUiError(query.error, method.route);
  useEffect(() => {
    // A 401 the refresh could not mend: the client has told `onSessionEnd` too; one end only.
    if (failure?.kind === 'auth') end('ended');
  }, [failure?.kind, end]);

  const key = method.key();
  const session = query.data;
  const value = useMemo<DashboardSessionValue | null>(
    () =>
      session === undefined
        ? null
        : {
            session,
            signOut: () => {
              end('signOut');
            },
          },
    [session, end],
  );

  if (leaving) return <SessionSkeleton label="Signing you out" />;
  if (unfinished) return <Navigate to={AUTH_PATHS.signIn} replace />;
  if (failure !== undefined && failure.kind !== 'auth' && session === undefined) {
    return (
      <main
        id={MAIN_ID}
        className="flex min-h-dvh items-center justify-center px-gutter py-6 md:py-8"
      >
        <ErrorState
          error={failure}
          headingLevel={1}
          onRetry={() => {
            void query.refetch();
          }}
        />
      </main>
    );
  }
  if (session === undefined || value === null) return <SessionSkeleton />;

  return (
    <SessionContext.Provider value={value}>
      <StepUpProvider
        stepUpUntil={session.stepUpUntil}
        onVerified={(stepUpUntil) => {
          queryClient.setQueryData<CurrentSession>(key, (old) =>
            old === undefined ? old : { ...old, stepUpUntil },
          );
        }}
      >
        <DashboardShell
          appName={auth.appName}
          nav={nav}
          account={{ email: session.email }}
          helpHref={helpHref}
          creditsHref={creditsHref}
          securityHref={AUTH_PATHS.security}
          onSignOut={value.signOut}
          permissions={session.permissions}
          {...(askWho === undefined ? {} : { askWho })}
          {...(actions === undefined ? {} : { actions })}
          idle={{
            idleExpiresAt: session.idleExpiresAt,
            endsAt: session.endsAt,
            timing: IDLE_TIMING_OF[auth.family],
            // The person's own call (not background): the server counts it as an act (SR-094).
            onTouch: async () => {
              const fresh = await method();
              queryClient.setQueryData(key, fresh);
              return fresh.idleExpiresAt;
            },
            onIdleTimeout: () => {
              const atLimit =
                Date.parse(session.endsAt) - auth.clock.now().getTime() <= AT_LIMIT_MS;
              end(atLimit ? 'limit' : 'idle');
            },
            // "Sign out" in the warning: the session still lives, so it ends as from the menu.
            onSignOut: value.signOut,
          }}
        >
          {children}
        </DashboardShell>
      </StepUpProvider>
    </SessionContext.Provider>
  );
}
