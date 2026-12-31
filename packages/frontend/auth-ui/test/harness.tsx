import { ApiError, createQueryClient } from '@beautinique/frontend-api-client';
import { AppRoot } from '@beautinique/frontend-app-shell';
import { ToastRegion, createToastQueue, type ToastQueue } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { createFakeClock, systemClock, type Clock } from '@beautinique/shared-clock';
import type { QueryClient } from '@tanstack/react-query';
import { QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import type { ReactElement } from 'react';
import { Outlet, RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { vi } from 'vitest';

import {
  DASHBOARD_AUTH_ROUTES,
  SIGN_UP_ROUTES,
  DashboardAuthProvider,
  DashboardSession,
  createSessionEvents,
  dashboardAuthRoutes,
  dashboardFamilyOf,
  dashboardSecurityRoute,
  type AuthPitch,
  type CurrentSession,
  type SessionEvents,
  type DashboardAuthClient,
  type DashboardAuthRoutes,
  type SignUpClient,
} from '../src/index.ts';
import { ADD_AUTHENTICATOR_ROUTES } from '../src/add-authenticator.tsx';
import { EMAIL_SIGN_IN_ROUTES } from '../src/email-sign-in.tsx';
import { SignUpPage } from '../src/sign-up/index.ts';

// The test bench of the screens: a client with the shape of `createApiClient`'s whose routes answer
// from the test, and the app around the pages (AppRoot, the provider, the router). The real
// client's own refresh and errors are tested in frontend-api-client; the playground's browser test
// runs these pages on it.

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

const ROUTES = {
  ...DASHBOARD_AUTH_ROUTES,
  ...SIGN_UP_ROUTES,
  ...EMAIL_SIGN_IN_ROUTES,
  ...ADD_AUTHENTICATOR_ROUTES,
};

export type RouteName = keyof typeof ROUTES;
export type Reply = (input: never) => unknown;

export interface Call {
  name: RouteName;
  input: unknown;
}

export interface FakeClient {
  client: DashboardAuthClient & SignUpClient;
  calls: Call[];
  /** The inputs the route was called with, in order. */
  inputs: (name: RouteName) => unknown[];
  /** Sets or replaces the answer of a route. */
  reply: (name: RouteName, reply: Reply) => void;
}

/** An answer of the API that failed, as the client throws it. */
export function apiError(
  status: number,
  code: string,
  message: string,
  extra: { details?: unknown; retryAfterSeconds?: number } = {},
): ApiError {
  return new ApiError(
    status,
    code,
    message,
    extra.details ?? null,
    'req_test_1',
    extra.retryAfterSeconds,
  );
}

export const fails = (error: Error) => () => Promise.reject(error);

/** A client of the staff routes whose answers come from `replies`; a route without one fails. */
export function fakeClient(replies: Partial<Record<RouteName, Reply>> = {}): FakeClient {
  const calls: Call[] = [];
  const answers = new Map<RouteName, Reply>(Object.entries(replies) as [RouteName, Reply][]);
  const methods = (Object.keys(ROUTES) as RouteName[]).map((name) => {
    const route = ROUTES[name];
    const call = async (input?: unknown) => {
      calls.push({ name, input });
      const answer = answers.get(name);
      if (answer === undefined) throw new Error(`The test gave no answer for ${name}.`);
      return await (answer as (input: unknown) => unknown)(input);
    };
    const key = (input?: unknown) => ['test', route.id, input ?? null];
    const method = Object.assign(call, {
      route,
      routeKey: ['test', route.id],
      key,
      query: (input?: unknown) => ({ queryKey: key(input), queryFn: () => call(input) }),
      mutation: () => ({ mutationKey: ['test', route.id], mutationFn: call }),
    });
    return [name, method] as const;
  });
  return {
    client: Object.fromEntries(methods) as unknown as DashboardAuthClient & SignUpClient,
    calls,
    inputs: (name) => calls.filter((call) => call.name === name).map((call) => call.input),
    reply: (name, reply) => {
      answers.set(name, reply);
    },
  };
}

/** The session route's answer for asha@example.com, opened now. */
export function sessionOf(clock: Clock, overrides: Partial<CurrentSession> = {}): CurrentSession {
  const now = clock.now().getTime();
  return {
    accountId: '6750a1b2c3d4e5f6a7b8c9d0',
    email: 'asha@example.com',
    app: 'master',
    permissions: ['identity.session.read', 'identity.authenticator.use', 'identity.allowlist.read'],
    stepUpUntil: null,
    idleExpiresAt: new Date(now + 30 * MINUTE).toISOString(),
    endsAt: new Date(now + 12 * HOUR).toISOString(),
    ...overrides,
  };
}

/** The app of the test: a staff app, or a partner app with its sign-up (D-551). */
const APPS = {
  master: { appName: 'Master', host: 'beautinique-master.vercel.app' },
  seller: { appName: 'Seller', host: 'beautinique-seller.vercel.app' },
};

export interface AppOptions {
  /** @default 'master' */
  app?: keyof typeof APPS;
  path?: string;
  /** The app's pitch on the brand panel (D-516). */
  pitch?: AuthPitch;
  replies?: Partial<Record<RouteName, Reply>>;
  clock?: Clock;
  /** The signed-in pages under `DashboardSession`, besides Home and the security page. */
  pages?: RouteObject[];
  home?: ReactElement;
  /** The app's own header buttons (D-508). */
  actions?: ReactElement;
}

export interface App {
  fake: FakeClient;
  events: SessionEvents;
  toasts: ToastQueue;
  queryClient: QueryClient;
  onClear: ReturnType<typeof vi.fn>;
  router: ReturnType<typeof createMemoryRouter>;
  user: ReturnType<typeof renderUi>['user'];
  /** Takes the app off the page, for the next one of the same test. */
  unmount: () => void;
  /** Reads a route again behind the page, as coming back to the tab does. */
  readAgain: (name: keyof DashboardAuthRoutes) => Promise<void>;
  /** The page's path and query, as the router has them. */
  where: () => string;
}

/** A dashboard app on the pages of this package, at `path`. */
export function renderApp(options: AppOptions = {}): App {
  const clock = options.clock ?? systemClock;
  const app = options.app ?? 'master';
  const { appName, host } = APPS[app];
  const fake = fakeClient(options.replies);
  const events = createSessionEvents();
  const toasts = createToastQueue();
  const queryClient = createQueryClient();
  const onClear = vi.fn();
  const routes: RouteObject[] = [
    {
      element: (
        <AppRoot
          app={appName}
          motion={dashboardFamilyOf(app)}
          wakeUrl="https://bq.example/wake"
          wake={() => Promise.resolve({ awake: true })}
          ping={false}
          clock={clock}
        >
          <Outlet />
          <ToastRegion queue={toasts} />
        </AppRoot>
      ),
      children: [
        ...dashboardAuthRoutes(),
        ...(app === 'seller'
          ? [
              {
                path: '/sign-up',
                handle: { title: 'Create your account' },
                element: <SignUpPage app="seller" client={fake.client} />,
              },
            ]
          : []),
        {
          element: (
            <DashboardSession
              nav={[
                { id: 'home', label: 'Home', href: '/' },
                {
                  id: 'allowlist',
                  label: 'Allowlist',
                  href: '/allowlist',
                  permission: 'identity.allowlist.read',
                },
                {
                  id: 'staff',
                  label: 'Staff',
                  href: '/staff',
                  permission: 'identity.staff.read',
                },
              ]}
              helpHref="/help"
              creditsHref="/credits"
              askWho="the owner"
              {...(options.actions === undefined ? {} : { actions: options.actions })}
            />
          ),
          children: [
            { index: true, handle: { title: 'Home' }, element: options.home ?? <h1>Welcome</h1> },
            dashboardSecurityRoute(),
            {
              path: 'allowlist',
              handle: { title: 'Allowlist', permission: 'identity.allowlist.read' },
              element: <h1>Allowlist</h1>,
            },
            ...(options.pages ?? []),
          ],
        },
      ],
    },
  ];
  const router = createMemoryRouter(routes, { initialEntries: [options.path ?? '/'] });
  const { user, unmount } = renderUi(
    <QueryClientProvider client={queryClient}>
      <DashboardAuthProvider
        config={{
          app,
          appName,
          host,
          ...(options.pitch === undefined ? {} : { pitch: options.pitch }),
          client: fake.client,
          events,
          toasts,
          onClear,
          clock,
        }}
      >
        <RouterProvider router={router} />
      </DashboardAuthProvider>
    </QueryClientProvider>,
  );
  return {
    fake,
    events,
    toasts,
    queryClient,
    onClear,
    router,
    user,
    unmount,
    readAgain: (name) =>
      act(() => queryClient.invalidateQueries({ queryKey: fake.client[name].routeKey })),
    where: () => `${router.state.location.pathname}${router.state.location.search}`,
  };
}

/** A clock that stands still until the test moves it; the countdowns read it every second. */
export const fakeClockAt = (start = '2026-12-12T13:30:00.000Z') => createFakeClock(new Date(start));
