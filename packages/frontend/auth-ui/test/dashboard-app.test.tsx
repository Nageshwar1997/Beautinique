import { serverClockOf } from '@beautinique/frontend-api-client';
import * as apiClient from '@beautinique/frontend-api-client';
import {
  createShellEvents,
  type ErrorReporter,
  type ShellRouteHandle,
} from '@beautinique/frontend-app-shell';
import { createToastQueue } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import { systemClock } from '@beautinique/shared-clock';
import { identityRoutes, logsRoutes, type PasswordApp } from '@beautinique/shared-contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import type { ReactNode } from 'react';
import { RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DASHBOARD_APP_ROUTES,
  AUTH_PATHS,
  DASHBOARD_AUTH_ROUTES,
  DASHBOARD_REFRESH_ROUTE,
  DashboardAuthProvider,
  DashboardSession,
  DashboardSignInHelp,
  createSessionEvents,
  createDashboardClient,
  dashboardAppRoutes,
  startDashboardApp,
  usePagesClient,
  type DashboardAppClient,
  type DashboardAppParts,
  type DashboardClientParts,
} from '../src/index.ts';
import { apiError, fails, fakeClient, fakeClockAt, sessionOf } from './harness.tsx';

// D-505, D-550: what every staff app shares around its own pages: its client, the frame of its
// routes, the sign-in part of its Help, and its start.

vi.mock(import('@beautinique/frontend-api-client'), async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, createApiClient: vi.fn(real.createApiClient) as never };
});

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const clock = fakeClockAt();

describe('createDashboardClient (CR-27, D-477)', () => {
  const made = vi.mocked(apiClient.createApiClient);
  beforeEach(() => {
    made.mockClear();
  });

  it("has the app's routes, the one refresh, and tells the session's and the shell's stores", () => {
    const sessionEvents = createSessionEvents();
    const shellEvents = createShellEvents();
    const routes = { ...DASHBOARD_APP_ROUTES, clientErrors: logsRoutes.clientErrors };
    const client = createDashboardClient({
      app: 'admin',
      routes,
      appVersion: '1.2.3',
      sessionEvents,
      shellEvents,
    });
    expect(client.signInPassword.route).toBe(DASHBOARD_AUTH_ROUTES.signInPassword);
    expect(serverClockOf(client)).toBeDefined();
    const config = made.mock.calls[0]?.[0];
    expect(config).toMatchObject({ app: 'admin', appVersion: '1.2.3', routes });
    expect(config?.refreshRoute).toBe(DASHBOARD_REFRESH_ROUTE);
    // On the app's own origin (D-480).
    expect(config).not.toHaveProperty('baseUrl');

    const ended = vi.fn();
    sessionEvents.onSessionEnded(ended);
    config?.onSessionEnd?.('IDENTITY_SIGNED_OUT_ELSEWHERE');
    expect(ended).toHaveBeenCalledWith({ byOtherDevice: true });
    config?.onAppOutdated?.();
    expect(shellEvents.snapshot().outdated).toBe(true);
    const asleep = shellEvents.snapshot().asleep;
    config?.onServerAsleep?.();
    expect(shellEvents.snapshot().asleep).not.toEqual(asleep);
    sessionEvents.close();
  });

  it('takes another origin for the tests that need one', () => {
    const sessionEvents = createSessionEvents();
    createDashboardClient({
      app: 'admin',
      routes: DASHBOARD_APP_ROUTES,
      appVersion: '1.2.3',
      sessionEvents,
      shellEvents: createShellEvents(),
      baseUrl: 'http://127.0.0.1:3003',
    });
    expect(made.mock.calls[0]?.[0].baseUrl).toBe('http://127.0.0.1:3003');
    sessionEvents.close();
  });
});

const reporter: ErrorReporter = {
  pageLoadId: 'page-load-0001',
  report: vi.fn(),
  reportViolation: vi.fn(),
  install: vi.fn(() => () => undefined),
};

const parts = (): DashboardAppParts => ({
  wakeUrl: 'https://bq.example/wake',
  shellEvents: createShellEvents(),
  reporter,
  toasts: createToastQueue(),
  clock,
});

const Layout = () => (
  <DashboardSession
    nav={[{ id: 'home', label: 'Home', href: '/' }]}
    helpHref="/help"
    creditsHref="/credits"
  />
);
const HelpOfApp = () => <h1>Help</h1>;

const routesOf = (from: DashboardAppParts) =>
  dashboardAppRoutes({
    ...from,
    appName: 'Admin',
    layout: () => Promise.resolve(Layout),
    help: () => Promise.resolve(HelpOfApp),
    pages: [{ index: true, handle: { title: 'Home' }, element: <h1>Welcome</h1> }],
  });

describe('dashboardAppRoutes, the frame of every staff app (D-505)', () => {
  const inside = (all: RouteObject[]) => all[0]?.children?.[0]?.children ?? [];
  const sessionRoute = (all: RouteObject[]) =>
    inside(all).find((route) => route.path === undefined && route.lazy !== undefined);
  const componentOf = async (route: RouteObject | undefined) =>
    typeof route?.lazy === 'function' ? (await route.lazy()).Component : undefined;

  it("sign-in, setup and reset are outside the session; the app's pages, Security, Help, Credits and Not found inside it", async () => {
    const all = routesOf(parts());
    const session = sessionRoute(all);
    expect(
      inside(all)
        .filter((route) => route !== session)
        .map((route) => route.path),
    ).toEqual([AUTH_PATHS.signIn, AUTH_PATHS.setup, AUTH_PATHS.resetPassword]);
    expect(await componentOf(session)).toBe(Layout);
    const pages = session?.children?.[0]?.children ?? [];
    expect(
      pages.map((page) => [page.path, (page.handle as ShellRouteHandle | undefined)?.title]),
    ).toEqual([
      [undefined, 'Home'],
      [AUTH_PATHS.security, 'Security'],
      ['help', 'Help'],
      ['credits', 'Credits'],
      ['*', 'Not found'],
    ]);
    expect(await componentOf(pages.find((page) => page.path === 'help'))).toBe(HelpOfApp);
  });

  it('a page whose code does not come has a way out, inside the session and around it', () => {
    const all = routesOf(parts());
    expect(all[0]?.children?.[0]?.errorElement).toBeDefined();
    expect(sessionRoute(all)?.children?.[0]?.errorElement).toBeDefined();
  });

  it("the first load shows a spinner with the app's name", () => {
    const Loading = routesOf(parts())[0]?.HydrateFallback;
    expect(Loading).toBeDefined();
    if (Loading) renderUi(<Loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading Admin');
  });

  it('Credits lists the icons and the fonts', async () => {
    const pages = sessionRoute(routesOf(parts()))?.children?.[0]?.children ?? [];
    const Credits = await componentOf(pages.find((page) => page.path === 'credits'));
    expect(Credits).toBeDefined();
    if (!Credits) return;
    const router = createMemoryRouter([{ path: '*', element: <Credits /> }]);
    renderUi(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Credits' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /icons/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Fonts' })).toBeInTheDocument();
  });
});

describe("DashboardSignInHelp, Help's part on signing in (D-505)", () => {
  const helpIn = (app: PasswordApp, help: ReactNode) =>
    renderUi(
      <DashboardAuthProvider
        config={{
          app,
          appName: 'Test',
          host: 'test.example',
          client: fakeClient().client,
          events: createSessionEvents(),
          toasts: createToastQueue(),
        }}
      >
        {help}
      </DashboardAuthProvider>,
    );

  it('the way back in, and the Master for who lost both', () => {
    helpIn('admin', <DashboardSignInHelp />);
    expect(screen.getByText(/^Authenticator not with you\?/)).toBeInTheDocument();
    expect(screen.getByText(/^Forgot your password\?/)).toBeInTheDocument();
    expect(
      screen.getByText(
        /^Lost the authenticator and the codes both\? Ask the Master to reset your authenticator/,
      ),
    ).toBeInTheDocument();
  });

  it('D-551: a seller asks Beautinique, and is told of no Master', () => {
    helpIn('seller', <DashboardSignInHelp />);
    expect(screen.getByText(/Ask Beautinique to reset your authenticator/)).toBeInTheDocument();
    expect(screen.queryByText(/Master/)).not.toBeInTheDocument();
  });

  it("an app with another way says its own, in place of the Master's", () => {
    helpIn(
      'master',
      <DashboardSignInHelp>Only the break-glass command helps.</DashboardSignInHelp>,
    );
    expect(
      screen.getByText(
        'Lost the authenticator and the codes both? Only the break-glass command helps.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Ask the Master/)).not.toBeInTheDocument();
  });
});

describe('startDashboardApp (D-505, SR-089, SR-099)', () => {
  const stops: (() => void)[] = [];
  const wakes: string[] = [];

  beforeEach(() => {
    wakes.length = 0;
    window.history.replaceState(null, '', '/');
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        wakes.push(url);
        return Promise.resolve(new Response('ok'));
      }),
    );
  });
  afterEach(() => {
    act(() => {
      for (const stop of stops.splice(0)) stop();
    });
    document.getElementById('root')?.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** The routes of the app's own pages, which come with their chunk (D-506). */
  const PAGE_ROUTES = Object.freeze({
    ...DASHBOARD_APP_ROUTES,
    allowlist: identityRoutes.allowlist.list,
  });

  interface Started {
    fake: ReturnType<typeof fakeApiClient<typeof PAGE_ROUTES>>;
    client: DashboardAppClient;
    given: { client?: DashboardClientParts; routes?: DashboardAppParts; page?: unknown };
  }

  function start(
    replies: Record<string, (input: never) => unknown>,
    options: { root?: boolean; own?: boolean } = {},
  ): Started {
    if (options.root !== false) {
      const root = document.createElement('div');
      root.id = 'root';
      document.body.append(root);
    }
    const fake = fakeApiClient(PAGE_ROUTES, {
      clientErrors: () => Promise.resolve(undefined),
      ...replies,
    });
    const client = fake.client as DashboardAppClient;
    const given: Started['given'] = {};
    const Home = () => {
      given.page = usePagesClient(PAGE_ROUTES);
      return <h1>Welcome</h1>;
    };
    const Broken = () => {
      throw new Error('The page broke for asha@example.com');
    };
    act(() => {
      stops.push(
        startDashboardApp({
          app: 'admin',
          appName: 'Admin',
          host: 'beautinique-admin.vercel.app',
          pitch: { headline: 'Your sub-district, in one place.', points: [] },
          appVersion: '1.2.3',
          wakeUrl: 'https://bq.example/wake',
          ...(options.own === false
            ? {}
            : {
                createClient: (from) => {
                  given.client = from;
                  return client;
                },
              }),
          routes: (from) => {
            given.routes = from;
            return dashboardAppRoutes({
              ...from,
              appName: 'Admin',
              layout: () => Promise.resolve(Layout),
              help: () => Promise.resolve(HelpOfApp),
              pages: [
                { index: true, handle: { title: 'Home' }, element: <Home /> },
                { path: 'broken/:code', handle: { title: 'Broken' }, element: <Broken /> },
              ],
            });
          },
        }),
      );
    });
    return { fake, client, given };
  }

  it("wakes the server, then shows the app's own page, on its one client, to who is signed in", async () => {
    const { client, given } = start({
      currentSession: () => sessionOf(systemClock, { app: 'admin' }),
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    // React's strict mode runs an effect twice outside a build.
    expect(new Set(wakes)).toEqual(new Set(['https://bq.example/wake']));
    expect(given.page).toBe(client);
    expect(given.client?.appVersion).toBe('1.2.3');
    // The client tells the very stores that the app's root listens to.
    expect(given.client?.shellEvents).toBe(given.routes?.shellEvents);
    expect(document.title).toBe('Home · Admin');
  });

  it('sends who is not signed in to sign-in, with the app, its host and its pitch', async () => {
    start({ currentSession: fails(apiError(401, 'UNAUTHENTICATED', 'Sign in.')) });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sign in to Admin' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/beautinique-admin\.vercel\.app/)).toBeInTheDocument();
    expect(
      within(screen.getByRole('complementary', { name: 'About Beautinique' })).getByText(
        'Your sub-district, in one place.',
      ),
    ).toBeInTheDocument();
  });

  it("makes the app's client itself, with the sign-in's routes and no page's", async () => {
    const made = vi.mocked(apiClient.createApiClient);
    made.mockClear();
    start({}, { own: false });
    expect(made).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ app: 'admin', appVersion: '1.2.3', routes: DASHBOARD_APP_ROUTES }),
    );
    // Nobody is signed in here: the session's route has no server to answer it.
    await waitFor(() => {
      expect(new Set(wakes)).toEqual(new Set(['https://bq.example/wake']));
    });
  });

  it("tells the server of a page that broke, once, by its route's template and with no email", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    window.history.replaceState(null, '', '/broken/4185');
    const { fake } = start({ currentSession: () => sessionOf(systemClock, { app: 'admin' }) });
    await waitFor(() => {
      expect(fake.inputs('clientErrors')).toHaveLength(1);
    });
    const [sent] = fake.inputs('clientErrors') as { body: Record<string, unknown> }[];
    expect(sent?.body).toMatchObject({
      kind: 'error',
      route: '/broken/:code',
      type: 'Error',
      appVersion: '1.2.3',
    });
    expect(sent?.body['message']).not.toContain('asha@example.com');
  });

  it('hears what the CSP blocks before the first render, and nothing after it is taken down', () => {
    const { fake } = start({ currentSession: () => new Promise(() => undefined) }, { root: false });
    const block = () => {
      window.dispatchEvent(
        Object.assign(new Event('securitypolicyviolation'), {
          effectiveDirective: 'script-src',
          blockedURI: 'inline',
        }),
      );
    };
    block();
    expect(fake.inputs('clientErrors')).toMatchObject([{ body: { kind: 'csp', route: '/' } }]);
    for (const stop of stops.splice(0)) stop();
    block();
    expect(fake.inputs('clientErrors')).toHaveLength(1);
  });
});
