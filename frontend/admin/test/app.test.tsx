import { createQueryClient } from '@beautinique/frontend-api-client';
import { createShellEvents, type ErrorReporter } from '@beautinique/frontend-app-shell';
import {
  AREA_ROUTES,
  AreasProvider,
  HUB_ROUTES,
  SubDistrictPage,
  type AreasClient,
} from '@beautinique/frontend-areas';
import {
  AUTH_PATHS,
  DASHBOARD_AUTH_ROUTES,
  createSessionEvents,
  DashboardAuthProvider,
  type DashboardAuthClient,
} from '@beautinique/frontend-auth-ui';
import { createToastQueue } from '@beautinique/frontend-components';
import {
  INBOX_PERMISSION,
  INBOX_ROUTES,
  InboxProvider,
  type InboxClient,
} from '@beautinique/frontend-inbox';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import { logisticsPermissions, logsRoutes } from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { APP, APP_NAME, HOST } from '../src/app.ts';
import { ADMIN_ROUTES, createAdminClient } from '../src/client.ts';
import { AdminHelp, ChooseSubDistrict, Inbox, NAV, SessionLayout } from '../src/pages.tsx';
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
  const session = all[0]?.children?.[0]?.children?.find(
    (route) => route.path === undefined && route.lazy,
  );
  const pages: RouteObject[] = session?.children?.[0]?.children ?? [];
  return { session, pages };
}

describe('Admin (18-app-admin ST-1 and ST-2, D-505, D-534)', () => {
  it('is the admin app at its one address', () => {
    expect([APP, APP_NAME, HOST]).toEqual(['admin', 'Admin', 'beautinique-admin.vercel.app']);
  });

  it("calls the staff sign-in and session routes, logs' client errors, the areas and the own inbox, all open to Admin", () => {
    expect(Object.keys(ADMIN_ROUTES).sort()).toEqual(
      [
        ...Object.keys(DASHBOARD_AUTH_ROUTES),
        ...Object.keys(AREA_ROUTES),
        ...Object.keys(HUB_ROUTES),
        ...Object.keys(INBOX_ROUTES),
        'clientErrors',
      ].sort(),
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

  it('the nav has the sub-district, for those who can see areas, the Inbox and Security (D-534, D-549)', () => {
    expect(NAV.map((item) => [item.label, item.href, item.permission])).toEqual([
      ['Sub-district', '/', logisticsPermissions.areaRead.name],
      ['Inbox', '/inbox', INBOX_PERMISSION],
      ['Security', AUTH_PATHS.security, undefined],
    ]);
  });

  it('Help names each part, the way back in and the one address', async () => {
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
        <AdminHelp />
      </DashboardAuthProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Sub-district' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Inbox' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Security' })).toBeInTheDocument();
    expect(screen.getByText(/Ask the Master to reset your authenticator/)).toBeInTheDocument();
    expect(screen.getByText(`https://${HOST}`)).toBeInTheDocument();
  });

  it("the Inbox is the person's own, with what needs them in their sub-districts (D-549)", async () => {
    const title = 'Haveli hub is short of staff';
    const { client } = fakeApiClient(INBOX_ROUTES, {
      inboxUnread: () => Promise.resolve({ unread: 1 }),
      inbox: () =>
        Promise.resolve({
          items: [
            {
              id: '1'.repeat(24),
              title,
              body: 'Hub Manager 0/1. It stays on. Add the staff, or turn it off.',
              createdAt: '2026-12-28T05:30:00.000Z',
              read: false,
              alert: null,
              place: { level: 'subDistrict' as const, code: 4185, resolvedAt: null },
            },
          ],
          next: null,
        }),
    });
    renderAt(
      <QueryClientProvider client={createQueryClient()}>
        <InboxProvider client={client as InboxClient}>
          <Inbox />
        </InboxProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Inbox' })).toBeInTheDocument();
    expect(screen.getByText(/^What needs you in your sub-districts/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: new RegExp(title) })).toBeInTheDocument();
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
      expect.arrayContaining(['/', AUTH_PATHS.security, '/help', '/credits', '/*']),
    );
  });

  it('every page whose code comes later has a way out when it does not come', () => {
    /** The routes below the root with code of their own and no `errorElement` on the way to them. */
    const bare = (route: RouteObject, above: boolean): string[] => {
      const covered = above || route.errorElement !== undefined;
      const late = route.lazy !== undefined || route.path === AUTH_PATHS.setup;
      return [
        ...(late && !covered ? [route.path ?? 'the session'] : []),
        ...(route.children ?? []).flatMap((child) => bare(child, covered)),
      ];
    };
    // Not the root's own: its element gives the error page what it needs.
    expect((routes()[0]?.children ?? []).flatMap((route) => bare(route, false))).toEqual([]);
  });

  it('the session pages load as their own chunk, with a spinner on the first load', async () => {
    const all = routes();
    const { session, pages } = sessionOf(all);
    const lazyOf = async (route: RouteObject | undefined) =>
      typeof route?.lazy === 'function' ? (await route.lazy()).Component : undefined;
    expect(await lazyOf(session)).toBe(SessionLayout);
    const loaded = await Promise.all(
      // Security and Credits are the package's own pages.
      pages
        .filter((page) => page.lazy && !page.path?.startsWith('/') && page.path !== 'credits')
        .map(lazyOf),
    );
    expect(loaded).toEqual([ChooseSubDistrict, SubDistrictPage, Inbox, AdminHelp]);
    const Loading = all[0]?.HydrateFallback;
    expect(Loading).toBeDefined();
    if (Loading) renderUi(<Loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading Admin');
  });

  it("the first page asks for the person's own sub-districts", async () => {
    const fake = fakeApiClient(AREA_ROUTES, {
      myAreas: () => Promise.resolve({ wide: false, subDistricts: [] }),
    });
    const router = createMemoryRouter([{ path: '*', element: <ChooseSubDistrict /> }]);
    renderUi(
      <QueryClientProvider client={createQueryClient()}>
        <AreasProvider client={fake.client as AreasClient}>
          <RouterProvider router={router} />
        </AreasProvider>
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Choose a sub-district' }),
    ).toBeInTheDocument();
    expect(fake.inputs('myAreas')).toHaveLength(1);
  });
});
