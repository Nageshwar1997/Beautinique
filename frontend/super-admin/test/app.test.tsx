import { createShellEvents, type ErrorReporter } from '@beautinique/frontend-app-shell';
import { AREA_ROUTES } from '@beautinique/frontend-areas';
import {
  AUTH_PATHS,
  DASHBOARD_AUTH_ROUTES,
  createSessionEvents,
  DashboardAuthProvider,
  type DashboardAuthClient,
} from '@beautinique/frontend-auth-ui';
import { createToastQueue } from '@beautinique/frontend-components';
import { STAFF_ROUTES } from '@beautinique/frontend-staff';
import { INBOX_PERMISSION, INBOX_ROUTES } from '@beautinique/frontend-inbox';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import {
  identityPermissions,
  logisticsPermissions,
  logsRoutes,
} from '@beautinique/shared-contracts';
import { screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { APP, APP_NAME, HOST } from '../src/app.ts';
import { SUPER_ADMIN_ROUTES, createSuperAdminClient } from '../src/client.ts';
import { DistrictPage } from '../src/district.tsx';
import {
  ChooseDistrict,
  ChooseState,
  Inbox,
  NAV,
  SessionLayout,
  SuperAdminHelp,
} from '../src/pages.tsx';
import { SUPER_ADMIN_PITCH } from '../src/pitch.tsx';
import { superAdminRoutes } from '../src/routes.tsx';
import { Staff } from '../src/staff.tsx';
import { StatePage } from '../src/state.tsx';
import { SubDistrictPage } from '../src/sub-district.tsx';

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
  superAdminRoutes({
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

describe('Super Admin (19-app-super-admin ST-1 to ST-5, D-505, D-537, D-541, D-547)', () => {
  it('is the super-admin app at its one address', () => {
    expect([APP, APP_NAME, HOST]).toEqual([
      'super-admin',
      'Super Admin',
      'beautinique-super-admin.vercel.app',
    ]);
  });

  it("calls the staff sign-in and session routes, logs' client errors, the areas, a district's own, the staff and the own inbox, all open to Super Admin", () => {
    expect(Object.keys(SUPER_ADMIN_ROUTES).sort()).toEqual(
      [
        // The places are of the areas and of the staff both.
        ...new Set(
          [DASHBOARD_AUTH_ROUTES, AREA_ROUTES, STAFF_ROUTES, INBOX_ROUTES].flatMap((part) =>
            Object.keys(part),
          ),
        ),
        'clientErrors',
        'deliveryDistrict',
        'districtStaff',
        'districtSwitch',
        'legal',
        'legalAdd',
        'legalChange',
        'legalRemove',
        'stateStaff',
        'warehouseArchive',
        'warehouseSave',
      ].sort(),
    );
    expect(SUPER_ADMIN_ROUTES.clientErrors).toBe(logsRoutes.clientErrors);
    for (const route of Object.values(SUPER_ADMIN_ROUTES)) {
      expect(route.apps, route.id).toContain('super-admin');
    }
    const client = createSuperAdminClient({
      appVersion: '1.0.0',
      sessionEvents: createSessionEvents(),
      shellEvents: createShellEvents(),
    });
    expect(typeof client.clientErrors).toBe('function');
    const elsewhere = createSuperAdminClient({
      appVersion: '1.0.0',
      sessionEvents: createSessionEvents(),
      shellEvents: createShellEvents(),
      baseUrl: 'http://127.0.0.1:3004',
    });
    expect(typeof elsewhere.signInPassword).toBe('function');
  });

  it('the nav has the district, the state for whoever answers for a whole one, the staff for whoever appoints, the Inbox and Security', () => {
    expect(NAV.map((item) => [item.label, item.href, item.permission])).toEqual([
      ['District', '/', logisticsPermissions.areaRead.name],
      ['State', '/states', logisticsPermissions.legalManage.name],
      ['Staff', '/staff', identityPermissions.staffRead.name],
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
        <SuperAdminHelp />
      </DashboardAuthProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'District' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Sub-district' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Turning a place off' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'State' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Staff' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Inbox' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Security' })).toBeInTheDocument();
    expect(screen.getByText(/Ask the Master to reset your authenticator/)).toBeInTheDocument();
    expect(screen.getByText(`https://${HOST}`)).toBeInTheDocument();
  });

  it('the sign-in pitch has a headline and three points', () => {
    expect(SUPER_ADMIN_PITCH.headline).toBe('Your district, in one place.');
    expect(SUPER_ADMIN_PITCH.points.map((point) => point.title)).toEqual([
      'One warehouse, ready',
      'Every hub in sight',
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
    expect(loaded).toEqual([
      ChooseDistrict,
      DistrictPage,
      SubDistrictPage,
      ChooseState,
      StatePage,
      Staff,
      Inbox,
      SuperAdminHelp,
    ]);
    const Loading = all[0]?.HydrateFallback;
    expect(Loading).toBeDefined();
    if (Loading) renderUi(<Loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading Super Admin');
  });
});
