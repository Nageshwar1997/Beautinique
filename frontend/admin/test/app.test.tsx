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
import { PermissionsProvider, type PermissionName } from '@beautinique/frontend-authz';
import {
  ApplicationPage,
  SELLERS_ANSWER_ROUTES,
  SELLERS_PERMISSION,
  SELLERS_READ_ROUTES,
  SellersProvider,
  type SellersAnswerClient,
  type SellersReadClient,
} from '@beautinique/frontend-sellers';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import { logisticsPermissions, logsRoutes } from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { APP, APP_NAME, HOST } from '../src/app.ts';
import { ADMIN_ROUTES } from '../src/client.ts';
import { AdminHelp, AdminSession, Inbox, NAV, Start } from '../src/pages.tsx';
import { ADMIN_PITCH } from '../src/pitch.tsx';
import { adminRoutes } from '../src/routes.tsx';
import { Sellers } from '../src/sellers.tsx';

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

  it("calls the staff sign-in and session routes, logs' client errors, the areas, the own inbox and the sellers, all open to Admin", () => {
    expect(Object.keys(ADMIN_ROUTES).sort()).toEqual(
      [
        ...Object.keys(DASHBOARD_AUTH_ROUTES),
        ...Object.keys(AREA_ROUTES),
        ...Object.keys(HUB_ROUTES),
        ...Object.keys(INBOX_ROUTES),
        ...Object.keys(SELLERS_READ_ROUTES),
        ...Object.keys(SELLERS_ANSWER_ROUTES),
        'clientErrors',
      ].sort(),
    );
    expect(ADMIN_ROUTES.clientErrors).toBe(logsRoutes.clientErrors);
    for (const route of Object.values(ADMIN_ROUTES)) {
      expect(route.apps, route.id).toContain('admin');
    }
  });

  it('the nav has the sub-district and the sellers, each for its own role, the Inbox and Security (D-534, D-549, D-553)', () => {
    expect(NAV.map((item) => [item.label, item.href, item.permission])).toEqual([
      ['Sub-district', '/', logisticsPermissions.areaRead.name],
      ['Sellers', '/sellers', SELLERS_PERMISSION],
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
    expect(screen.getByRole('heading', { level: 3, name: 'Sellers' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Inbox' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Security' })).toBeInTheDocument();
    expect(screen.getByText(/Ask the Master to reset your authenticator/)).toBeInTheDocument();
    expect(screen.getByText(`https://${HOST}`)).toBeInTheDocument();
  });

  it("the Inbox is the person's own, with what needs them (D-549)", async () => {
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
    expect(screen.getByText(/^What needs you, the newest first/)).toBeInTheDocument();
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
    expect(await lazyOf(session)).toBe(AdminSession);
    const loaded = await Promise.all(
      // Security and Credits are the package's own pages.
      pages
        .filter((page) => page.lazy && !page.path?.startsWith('/') && page.path !== 'credits')
        .map(lazyOf),
    );
    expect(loaded).toEqual([Start, SubDistrictPage, Sellers, ApplicationPage, Inbox, AdminHelp]);
    const Loading = all[0]?.HydrateFallback;
    expect(Loading).toBeDefined();
    if (Loading) renderUi(<Loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading Admin');
  });

  /** The first page of a person with these permissions, and where it led them. */
  function openStart(permissions: readonly PermissionName[]) {
    const fake = fakeApiClient(
      { ...AREA_ROUTES, ...SELLERS_READ_ROUTES, ...SELLERS_ANSWER_ROUTES },
      {
        myAreas: () => Promise.resolve({ wide: false, subDistricts: [] }),
        sellerQueue: () => Promise.resolve({ items: [], next: null }),
        sellerCounts: () => Promise.resolve({ toCheck: 0, appeals: 0, states: 0 }),
      },
    );
    const client = fake.client as AreasClient & SellersReadClient & SellersAnswerClient;
    const router = createMemoryRouter([
      { path: '/', element: <Start /> },
      { path: '/sellers', element: <Sellers /> },
    ]);
    renderUi(
      <QueryClientProvider client={createQueryClient()}>
        <PermissionsProvider permissions={permissions}>
          <AreasProvider client={client}>
            <SellersProvider client={client} answers={client}>
              <RouterProvider router={router} />
            </SellersProvider>
          </AreasProvider>
        </PermissionsProvider>
      </QueryClientProvider>,
    );
    return { fake, router };
  }

  it("the first page asks for the person's own sub-districts", async () => {
    const { fake, router } = openStart([logisticsPermissions.areaRead.name]);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Choose a sub-district' }),
    ).toBeInTheDocument();
    expect(fake.inputs('myAreas')).toHaveLength(1);
    expect(router.state.location.pathname).toBe('/');
  });

  it('for Seller Ops the first page is the sellers who wait (D-553 rule 5)', async () => {
    const { fake, router } = openStart([SELLERS_PERMISSION]);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sellers' })).toBeInTheDocument();
    expect(await screen.findByText('No application waits.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sellers');
    expect(fake.inputs('myAreas')).toEqual([]);
  });

  it('a person with neither is told what they lack', async () => {
    openStart([]);
    expect(
      await screen.findByRole('heading', { level: 1, name: "You can't open this page" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Ask the person who invited you/)).toBeInTheDocument();
  });
});
