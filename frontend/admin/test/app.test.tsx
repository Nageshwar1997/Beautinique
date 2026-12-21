import { createShellEvents, type ErrorReporter } from '@beautinique/frontend-app-shell';
import {
  STAFF_AUTH_PATHS,
  STAFF_AUTH_ROUTES,
  createSessionEvents,
} from '@beautinique/frontend-auth-ui';
import { createToastQueue } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { logsRoutes } from '@beautinique/shared-contracts';
import { screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { APP, APP_NAME, HOST } from '../src/app.ts';
import { ADMIN_ROUTES, createAdminClient } from '../src/client.ts';
import { AdminHelp, Credits, Home, HomeView, NAV, SessionLayout } from '../src/pages.tsx';
import { ADMIN_PITCH } from '../src/pitch.tsx';
import { adminRoutes } from '../src/routes.tsx';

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
  adminRoutes({
    wakeUrl: 'http://127.0.0.1:8000/wake',
    shellEvents: createShellEvents(),
    reporter,
    toasts: createToastQueue(),
    clock: { now: () => new Date('2026-12-21T06:30:00.000Z') },
  });

/** The session's layout route, and the pages inside it. */
function sessionOf(all: RouteObject[]) {
  const session = all[0]?.children?.find((route) => route.path === undefined && route.lazy);
  const pages: RouteObject[] = session?.children?.[0]?.children ?? [];
  return { session, pages };
}

describe('Admin (18-app-admin ST-1, D-505, D-532)', () => {
  it('is the admin app at its one address', () => {
    expect([APP, APP_NAME, HOST]).toEqual(['admin', 'Admin', 'beautinique-admin.vercel.app']);
  });

  it("calls the staff sign-in and session routes and logs' client errors, all open to Admin", () => {
    expect(Object.keys(ADMIN_ROUTES).sort()).toEqual(
      [...Object.keys(STAFF_AUTH_ROUTES), 'clientErrors'].sort(),
    );
    expect(ADMIN_ROUTES.clientErrors).toBe(logsRoutes.clientErrors);
    for (const route of Object.values(ADMIN_ROUTES)) {
      expect(route.apps, route.id).toContain('admin');
    }
    const client = createAdminClient({
      appVersion: '1.0.0',
      sessionEvents: createSessionEvents(),
      shellEvents: createShellEvents(),
    });
    expect(typeof client.clientErrors).toBe('function');
    const elsewhere = createAdminClient({
      appVersion: '1.0.0',
      sessionEvents: createSessionEvents(),
      shellEvents: createShellEvents(),
      baseUrl: 'http://127.0.0.1:3003',
    });
    expect(typeof elsewhere.signInPassword).toBe('function');
  });

  it('Home says who is signed in and when the session ends at the latest', async () => {
    renderAt(
      <HomeView session={{ email: 'owner@example.com', endsAt: '2026-12-12T14:30:00.000Z' }} />,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getByText('owner@example.com')).toBeInTheDocument();
    expect(screen.getByText(/12 Dec 2026, 8:00 pm at the latest/i)).toBeInTheDocument();
    expect(screen.getByText(/sooner if you leave Admin idle/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Security' })).toHaveAttribute(
      'href',
      STAFF_AUTH_PATHS.security,
    );
  });

  it('the nav has only Home and Security: no inbox yet (D-532)', () => {
    expect(NAV.map((item) => [item.label, item.href])).toEqual([
      ['Home', '/'],
      ['Security', STAFF_AUTH_PATHS.security],
    ]);
  });

  it('Help names each part, the way back in and the one address', async () => {
    renderAt(<AdminHelp />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Home' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Security' })).toBeInTheDocument();
    expect(screen.getByText(/Ask the Master to reset your authenticator/)).toBeInTheDocument();
    expect(screen.getByText(`https://${HOST}`)).toBeInTheDocument();
  });

  it('the sign-in pitch has a headline and three points', () => {
    expect(ADMIN_PITCH.headline).toBe('Your sub-district, in one place.');
    expect(ADMIN_PITCH.points.map((point) => point.title)).toEqual([
      'Hubs you can trust',
      'Every pincode in place',
      'Every act on record',
    ]);
  });

  it('every page in the session has a title, and the nav points at pages that exist', () => {
    const { pages } = sessionOf(routes());
    for (const page of pages) {
      expect((page.handle as { title?: string } | undefined)?.title, page.path).toBeTruthy();
    }
    const pathOf = (page: RouteObject) =>
      page.index ? '/' : (page.path ?? '').replace(/^(?!\/)/, '/');
    const paths = new Set(pages.map(pathOf));
    for (const item of NAV) expect(paths, item.label).toContain(item.href);
    expect([...paths]).toEqual(
      expect.arrayContaining(['/', STAFF_AUTH_PATHS.security, '/help', '/credits', '/*']),
    );
  });

  it('the session pages load as their own chunk, with a spinner on the first load', async () => {
    const all = routes();
    const { session, pages } = sessionOf(all);
    const lazyOf = async (route: RouteObject | undefined) =>
      typeof route?.lazy === 'function' ? (await route.lazy()).Component : undefined;
    expect(await lazyOf(session)).toBe(SessionLayout);
    const loaded = await Promise.all(
      pages.filter((page) => page.lazy && !page.path?.startsWith('/')).map(lazyOf),
    );
    expect(loaded).toEqual([Home, AdminHelp, Credits]);
    const Loading = all[0]?.HydrateFallback;
    expect(Loading).toBeDefined();
    if (Loading) renderUi(<Loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading Admin');
  });

  it('Credits lists the icons and the fonts', async () => {
    renderAt(<Credits />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Credits' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Fonts' })).toBeInTheDocument();
  });
});
