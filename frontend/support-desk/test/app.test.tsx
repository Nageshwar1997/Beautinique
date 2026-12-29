import { createShellEvents, type ErrorReporter } from '@beautinique/frontend-app-shell';
import {
  DASHBOARD_APP_ROUTES,
  AUTH_PATHS,
  createSessionEvents,
  DASHBOARD_AUTH_ROUTES,
  DashboardAuthProvider,
  type DashboardAuthClient,
} from '@beautinique/frontend-auth-ui';
import { createToastQueue } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import { screen, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { APP, APP_NAME, HOST } from '../src/app.ts';
import { SUPPORT_DESK_ROUTES, createSupportDeskClient } from '../src/client.ts';
import { Home, HomeView, NAV, SessionLayout, SupportDeskHelp } from '../src/pages.tsx';
import { SUPPORT_DESK_PITCH } from '../src/pitch.tsx';
import { supportDeskRoutes } from '../src/routes.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

function renderAt(element: React.ReactElement) {
  const router = createMemoryRouter([{ path: '*', element }]);
  return renderUi(<RouterProvider router={router} />);
}

const reporter: ErrorReporter = {
  pageLoadId: 'page-load-0001',
  report: vi.fn(),
  reportViolation: vi.fn(),
  install: vi.fn(() => () => undefined),
};

const routes = () =>
  supportDeskRoutes({
    wakeUrl: 'http://127.0.0.1:8000/wake',
    shellEvents: createShellEvents(),
    reporter,
    toasts: createToastQueue(),
    clock: { now: () => new Date('2026-12-29T06:30:00.000Z') },
  });

/** The session's layout route, and the pages inside it. */
function sessionOf(all: RouteObject[]) {
  const session = all[0]?.children?.[0]?.children?.find(
    (route) => route.path === undefined && route.lazy,
  );
  const pages: RouteObject[] = session?.children?.[0]?.children ?? [];
  return { session, pages };
}

describe('Support Desk (21-app-support-desk ST-1, D-505, D-550)', () => {
  it('is the support-desk app at its one address', () => {
    expect([APP, APP_NAME, HOST]).toEqual([
      'support-desk',
      'Support Desk',
      'beautinique-support-desk.vercel.app',
    ]);
  });

  it("calls the staff sign-in and session routes and logs' client errors, all open to Support Desk", () => {
    expect(SUPPORT_DESK_ROUTES).toEqual(DASHBOARD_APP_ROUTES);
    for (const route of Object.values(SUPPORT_DESK_ROUTES)) {
      expect(route.apps, route.id).toContain('support-desk');
    }
    const sessionEvents = createSessionEvents();
    const client = createSupportDeskClient({
      appVersion: '1.0.0',
      sessionEvents,
      shellEvents: createShellEvents(),
    });
    expect(Object.keys(client).sort()).toEqual(Object.keys(SUPPORT_DESK_ROUTES).sort());
    sessionEvents.close();
  });

  it('the nav has Home and Security, for everyone who is signed in (D-550)', () => {
    expect(NAV.map((item) => [item.label, item.href, item.permission])).toEqual([
      ['Home', '/', undefined],
      ['Security', AUTH_PATHS.security, undefined],
    ]);
  });

  it("Home says who is signed in and when the session ends in India's time, and leads to Security", async () => {
    renderAt(
      <HomeView session={{ email: 'asha@example.com', endsAt: '2026-12-29T18:45:00.000Z' }} />,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getByText('asha@example.com')).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Your session' });
    expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent('Your session');
    // 00:15 of the next day there.
    expect(card).toHaveTextContent(/It ends by 30 Dec 2026, 12:15\sam at the latest/i);
    expect(within(card).getByRole('link', { name: 'Security' })).toHaveAttribute(
      'href',
      AUTH_PATHS.security,
    );
  });

  it('Help names each part of the nav, the way back in and the one address', async () => {
    renderAt(
      <DashboardAuthProvider
        config={{
          app: APP,
          appName: APP_NAME,
          host: HOST,
          client: fakeApiClient(DASHBOARD_AUTH_ROUTES).client as DashboardAuthClient,
          events: createSessionEvents(),
          toasts: createToastQueue(),
        }}
      >
        <SupportDeskHelp />
      </DashboardAuthProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
    for (const item of NAV) {
      expect(screen.getByRole('heading', { level: 3, name: item.label })).toBeInTheDocument();
    }
    expect(screen.getByText(/Ask the Master to reset your authenticator/)).toBeInTheDocument();
    expect(screen.getByText(`https://${HOST}`)).toBeInTheDocument();
  });

  it('the sign-in pitch has a headline and three points', () => {
    expect(SUPPORT_DESK_PITCH.headline).toBe('Every complaint gets an answer.');
    expect(SUPPORT_DESK_PITCH.points.map((point) => point.title)).toEqual([
      'Each case with its proof',
      'Refunds within a limit',
      'Every act on record',
    ]);
  });

  it('every page in the session has a title, and the nav points at pages that exist', () => {
    const { pages } = sessionOf(routes());
    const pathOf = (page: RouteObject) =>
      page.index ? '/' : (page.path ?? '').replace(/^(?!\/)/, '/');
    expect(
      pages.map((page) => [pathOf(page), (page.handle as { title?: string } | undefined)?.title]),
    ).toEqual([
      ['/', 'Home'],
      [AUTH_PATHS.security, 'Security'],
      ['/help', 'Help'],
      ['/credits', 'Credits'],
      ['/*', 'Not found'],
    ]);
    for (const item of NAV) expect(pages.map(pathOf), item.label).toContain(item.href);
  });

  it('the session pages load as their own chunk, with a spinner on the first load', async () => {
    const all = routes();
    const { session, pages } = sessionOf(all);
    const lazyOf = async (route: RouteObject | undefined) =>
      typeof route?.lazy === 'function' ? (await route.lazy()).Component : undefined;
    expect(await lazyOf(session)).toBe(SessionLayout);
    expect(await lazyOf(pages.find((page) => page.index))).toBe(Home);
    expect(await lazyOf(pages.find((page) => page.path === 'help'))).toBe(SupportDeskHelp);
    const Loading = all[0]?.HydrateFallback;
    expect(Loading).toBeDefined();
    if (Loading) renderUi(<Loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading Support Desk');
  });
});
