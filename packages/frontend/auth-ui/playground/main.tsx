import {
  createApiClient,
  createQueryClient,
  newIdempotencyKey,
  serverClockOf,
} from '@beautinique/frontend-api-client';
import { AppRoot, CreditsPage, NotFoundState, RouteError } from '@beautinique/frontend-app-shell';
import {
  Alert,
  Button,
  ToastRegion,
  createToastQueue,
  type ToastQueue,
} from '@beautinique/frontend-components';
import {
  HomeIcon,
  MonitorIcon,
  NotificationsIcon,
  SecurityIcon,
  UserIcon,
} from '@beautinique/frontend-icons';
import { systemClock } from '@beautinique/shared-clock';
import { identityRoutes } from '@beautinique/shared-contracts';
import { QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Outlet, RouterProvider, createBrowserRouter, type RouteObject } from 'react-router';

import {
  DASHBOARD_AUTH_ROUTES,
  DASHBOARD_REFRESH_ROUTE,
  DashboardAuthProvider,
  DashboardSession,
  createSessionEvents,
  isStepUpCancelled,
  dashboardAuthRoutes,
  dashboardSecurityRoute,
  useDashboardSession,
  useStepUp,
} from '../src/index.ts';
import './styles.css';

// A staff app on these screens (CR-25): Master's sign-in, setup, reset, session and step-up, on the
// routes of the contracts, answered by the fake identity of `fake-identity.ts` in Vite.

const events = createSessionEvents();
const toasts: ToastQueue = createToastQueue();
const queryClient = createQueryClient();
const client = createApiClient({
  app: 'master',
  appVersion: '0.0.0-playground',
  routes: {
    ...DASHBOARD_AUTH_ROUTES,
    allowlist: identityRoutes.allowlist.list,
    resetAuthenticator: identityRoutes.authenticator.reset,
  },
  refreshRoute: DASHBOARD_REFRESH_ROUTE,
  onSessionEnd: events.sessionEnded,
});
// The server's time (D-507), as the apps wire it: the idle warning, and the sign-in's default.
const clock = serverClockOf(client) ?? systemClock;

const NAV = [
  { id: 'home', label: 'Home', href: '/', icon: <HomeIcon size={20} /> },
  {
    id: 'allowlist',
    label: 'Allowlist',
    href: '/allowlist',
    icon: <UserIcon size={20} />,
    permission: 'identity.allowlist.read' as const,
  },
  {
    id: 'security',
    label: 'Security',
    href: '/account/security',
    icon: <SecurityIcon size={20} />,
  },
];

const demo = (path: string) => fetch(path, { method: 'POST' });

function Home() {
  const { session } = useDashboardSession();
  const stepUp = useStepUp();
  const cache = useQueryClient();
  const [done, setDone] = useState<string | null>(null);
  const refetchSession = () =>
    cache.invalidateQueries({ queryKey: client.currentSession.routeKey });
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-8 px-gutter py-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-semibold">Welcome</h1>
        <p className="text-foreground-muted">
          Signed in as {session.email}, with {String(session.permissions.length)} permissions in
          Master.
        </p>
      </header>
      {done === null ? null : (
        <Alert tone="success" live>
          {done}
        </Alert>
      )}
      <section aria-labelledby="step-up" className="flex flex-col gap-3">
        <h2 id="step-up" className="text-xl font-semibold">
          Step-up
        </h2>
        <p className="text-foreground-muted">
          Master&apos;s reset of another account&apos;s authenticator needs a fresh code.
        </p>
        <Button
          variant="primary"
          className="self-start"
          onPress={() => {
            const idempotencyKey = newIdempotencyKey(clock);
            stepUp
              .run(
                () =>
                  client.resetAuthenticator(
                    { params: { accountId: '6750a1b2c3d4e5f6a7b8c9d2' } },
                    { idempotencyKey },
                  ),
                'Reset the authenticator of ravi@example.com',
              )
              .then(
                () => {
                  setDone("Ravi's authenticator is reset. Give Ravi the new setup token.");
                },
                (error: unknown) => {
                  if (!isStepUpCancelled(error)) setDone(null);
                },
              );
          }}
        >
          Reset Ravi&apos;s authenticator
        </Button>
      </section>
      <section aria-labelledby="session-demo" className="flex flex-col gap-3">
        <h2 id="session-demo" className="text-xl font-semibold">
          The session
        </h2>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            onPress={() => {
              void demo('/__demo/short-session').then(refetchSession);
            }}
          >
            Shorten the session
          </Button>
          <Button
            variant="outline"
            onPress={() => {
              void demo('/__demo/at-limit').then(refetchSession);
            }}
          >
            End it in 3 minutes, at its limit
          </Button>
          <Button
            variant="outline"
            onPress={() => {
              void demo('/__demo/expire-access').then(refetchSession);
            }}
          >
            Expire the access token
          </Button>
          <Button
            variant="outline"
            onPress={() => {
              void demo('/__demo/end').then(refetchSession);
            }}
          >
            End the session on the server
          </Button>
          <Button
            variant="outline"
            onPress={() => {
              void demo('/__demo/more-devices').then(() =>
                cache.invalidateQueries({ queryKey: client.deviceSessions.routeKey }),
              );
            }}
          >
            Sign in on two more devices
          </Button>
          <Button
            variant="outline"
            onPress={() => {
              void demo('/__demo/kick').then(refetchSession);
            }}
          >
            Sign out from another device
          </Button>
        </div>
      </section>
    </div>
  );
}

function Allowlist() {
  const query = useQuery(client.allowlist.query());
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-4 px-gutter py-8">
      <h1 className="font-display text-3xl font-semibold">Allowlist</h1>
      <ul className="flex flex-col gap-2">
        {(query.data?.entries ?? []).map((entry) => (
          <li key={entry.id} className="rounded-lg border border-border bg-surface p-3">
            {entry.email}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Root() {
  return (
    <AppRoot
      app="Master"
      motion="staff"
      wakeUrl={new URL('/wake', window.location.origin).href}
      clock={clock}
    >
      <Outlet />
      <ToastRegion queue={toasts} />
    </AppRoot>
  );
}

function Rules() {
  return (
    <aside className="fixed inset-e-3 bottom-3 max-w-80">
      <Alert tone="info" title="The fake server">
        Every account&apos;s password is <code className="font-mono">amber kettle orchard sky</code>
        : asha@example.com (Master) or ravi@example.com. Code{' '}
        <code className="font-mono">000000</code> is wrong and{' '}
        <code className="font-mono">999999</code> runs the step out; a recovery code starting with{' '}
        <code className="font-mono">USED</code> is wrong. busy@example.com gets a 429 and
        leaked@example.com must reset. Any setup token works but one starting with{' '}
        <code className="font-mono">expired</code>.
      </Alert>
    </aside>
  );
}

const routes: RouteObject[] = [
  {
    element: <Root />,
    children: [
      ...dashboardAuthRoutes(),
      {
        element: (
          <DashboardSession nav={NAV} helpHref="/help" creditsHref="/credits" askWho="the owner" />
        ),
        children: [
          {
            errorElement: <RouteError />,
            children: [
              { index: true, handle: { title: 'Home' }, element: <Home /> },
              dashboardSecurityRoute(),
              {
                path: 'allowlist',
                handle: { title: 'Allowlist', permission: 'identity.allowlist.read' },
                element: <Allowlist />,
              },
              { path: 'credits', handle: { title: 'Credits' }, element: <CreditsPage /> },
              { path: '*', handle: { title: 'Not found' }, element: <NotFoundState /> },
            ],
          },
        ],
      },
    ],
  },
];

const router = createBrowserRouter(routes);

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <DashboardAuthProvider
          config={{
            app: 'master',
            appName: 'Master',
            host: 'beautinique-master.vercel.app',
            // The brand panel of a wide screen (D-516), as Master gives it.
            pitch: {
              headline: 'Run Beautinique from one place.',
              points: [
                {
                  icon: <MonitorIcon size={20} />,
                  title: 'Ops at a glance',
                  text: 'Every service, its jobs and its dead letters on one page.',
                },
                {
                  icon: <NotificationsIcon size={20} />,
                  title: 'Alerts on every device',
                  text: 'Push, email and the inbox, the gravest first.',
                },
                {
                  icon: <SecurityIcon size={20} />,
                  title: 'Every act on record',
                  text: 'An audit trail that no one can rewrite.',
                },
              ],
            },
            client,
            events,
            toasts,
          }}
        >
          <RouterProvider router={router} />
          {new URLSearchParams(window.location.search).has('rules') ? <Rules /> : null}
        </DashboardAuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
