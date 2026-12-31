import { serverClockOf } from '@beautinique/frontend-api-client';
import { createShellEvents, type ErrorReporter } from '@beautinique/frontend-app-shell';
import {
  AUTH_PATHS,
  createDashboardClient,
  DASHBOARD_APP_ROUTES,
  DASHBOARD_AUTH_ROUTES,
  createSessionEvents,
  DashboardAuthProvider,
  type DashboardAuthClient,
} from '@beautinique/frontend-auth-ui';
import { createToastQueue } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import { systemClock } from '@beautinique/shared-clock';
import {
  auditRoutes,
  catalogRoutes,
  gatewayRoutes,
  identityRoutes,
  logisticsRoutes,
  logsRoutes,
  notifyRoutes,
} from '@beautinique/shared-contracts';
import { screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { Access } from '../src/access.tsx';
import { Application, Applications } from '../src/applications.tsx';
import { Areas } from '../src/areas.tsx';
import { APP, APP_NAME, HOST } from '../src/app.ts';
import { Audit } from '../src/audit.tsx';
import { MASTER_ROUTES } from '../src/client.ts';
import { Locations } from '../src/locations.tsx';
import { Inbox, MasterHelp, MasterSession, NAV, Ops } from '../src/pages.tsx';
import { masterRoutes } from '../src/routes.tsx';
import { Settings } from '../src/settings.tsx';
import { Staff } from '../src/staff.tsx';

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
  masterRoutes({
    wakeUrl: 'http://127.0.0.1:8000/wake',
    shellEvents: createShellEvents(),
    reporter,
    toasts: createToastQueue(),
    clock: systemClock,
  });

/** The session's layout route, and the pages inside it. */
function sessionOf(all: RouteObject[]) {
  const session = all[0]?.children?.[0]?.children?.find(
    (route) => route.path === undefined && route.lazy,
  );
  const pages: RouteObject[] = session?.children?.[0]?.children ?? [];
  return { session, pages };
}

describe('Master (20-app-master ST-1, D-505)', () => {
  it('is the master app at its one address', () => {
    expect([APP, APP_NAME, HOST]).toEqual(['master', 'Master', 'beautinique-master.vercel.app']);
  });

  it("calls the staff sign-in and session, logs' client errors, the ops page, the alerts, audit's reads, the Access page's, the Staff page's with its sellers, the Settings page's, the Locations page's and the Areas page's", () => {
    const own = {
      clientErrors: logsRoutes.clientErrors,
      opsStatus: gatewayRoutes.opsStatus,
      retryDeadLetter: gatewayRoutes.retryDeadLetter,
      retryFailedTimer: gatewayRoutes.retryFailedTimer,
      recordBackup: gatewayRoutes.recordBackup,
      opsInbox: notifyRoutes.opsInbox.list,
      opsUnread: notifyRoutes.opsInbox.unreadCount,
      opsRead: notifyRoutes.opsInbox.markRead,
      securityInbox: notifyRoutes.securityInbox.list,
      securityUnread: notifyRoutes.securityInbox.unreadCount,
      securityRead: notifyRoutes.securityInbox.markRead,
      alertDevice: notifyRoutes.alertDevice.get,
      alertDeviceOn: notifyRoutes.alertDevice.subscribe,
      alertDeviceTest: notifyRoutes.alertDevice.test,
      alertDeviceOff: notifyRoutes.alertDevice.unsubscribe,
      otherAlertDevices: notifyRoutes.alertDevice.others,
      removeAlertDevice: notifyRoutes.alertDevice.remove,
      alertDays: notifyRoutes.alertDays,
      auditEntries: auditRoutes.entries,
      securityEvents: auditRoutes.securityEvents,
      requestLogs: auditRoutes.requestLogs,
      allowlist: identityRoutes.allowlist.list,
      allowlistAdd: identityRoutes.allowlist.add,
      allowlistRemove: identityRoutes.allowlist.remove,
      endAllSessions: identityRoutes.sessions.endAll,
      staff: identityRoutes.staff.list,
      givenRoles: identityRoutes.staff.roles,
      roleGive: identityRoutes.staff.giveRole,
      roleChange: identityRoutes.staff.changeRole,
      roleRemove: identityRoutes.staff.removeRole,
      authenticatorReset: identityRoutes.authenticator.reset,
      sellers: identityRoutes.sellers.list,
      // To read only: no route here opens a document or answers (D-553 rule 4).
      sellerQueue: catalogRoutes.sellerQueue,
      sellerCounts: catalogRoutes.sellerCounts,
      sellerReview: catalogRoutes.sellerReview,
      storeStateQueue: catalogRoutes.storeStateQueue,
      invites: identityRoutes.invites.list,
      inviteCreate: identityRoutes.invites.create,
      inviteSendAgain: identityRoutes.invites.sendAgain,
      inviteCancel: identityRoutes.invites.cancel,
      subRoles: identityRoutes.subRoles.list,
      subRoleCreate: identityRoutes.subRoles.create,
      subRoleChange: identityRoutes.subRoles.change,
      subRoleRemove: identityRoutes.subRoles.remove,
      killSwitches: gatewayRoutes.killSwitches,
      setKillSwitch: gatewayRoutes.setKillSwitch,
      settings: gatewayRoutes.settings,
      setSetting: gatewayRoutes.setSetting,
      location: logisticsRoutes.location,
      locationImports: logisticsRoutes.imports,
      locationImport: logisticsRoutes.importGet,
      locationImportCreate: logisticsRoutes.importCreate,
      locationImportPart: logisticsRoutes.importPart,
      locationImportCheck: logisticsRoutes.importCheck,
      locationImportApply: logisticsRoutes.importApply,
      areaStates: logisticsRoutes.states,
      areaState: logisticsRoutes.stateGet,
      areaStateSwitch: logisticsRoutes.stateSwitch,
      staffPlan: logisticsRoutes.staffPlan,
      staffPlanChange: logisticsRoutes.staffPlanChange,
      myAreas: logisticsRoutes.mine,
      waitlist: logisticsRoutes.waitlist,
      waitlistDistrict: logisticsRoutes.waitlistDistrict,
      areaDistrict: logisticsRoutes.districtGet,
      deliveryIndia: logisticsRoutes.deliveryIndia,
      deliveryIndiaChange: logisticsRoutes.deliveryIndiaChange,
      deliveryState: logisticsRoutes.deliveryState,
      deliveryStateChange: logisticsRoutes.deliveryStateChange,
      deliveryDistrict: logisticsRoutes.deliveryDistrict,
      deliveryDistrictChange: logisticsRoutes.deliveryDistrictChange,
      deliverySubDistrict: logisticsRoutes.deliverySubDistrict,
      deliverySubDistrictChange: logisticsRoutes.deliverySubDistrictChange,
    };
    expect(MASTER_ROUTES).toEqual({ ...DASHBOARD_AUTH_ROUTES, ...own });
    for (const route of Object.values(MASTER_ROUTES)) {
      expect(route.apps, route.id).toContain('master');
    }
  });

  it("the shell runs on the API client's server clock (D-507)", () => {
    const client = createDashboardClient({
      app: APP,
      routes: DASHBOARD_APP_ROUTES,
      appVersion: '1.0.0',
      sessionEvents: createSessionEvents(),
      shellEvents: createShellEvents(),
    });
    const clock = serverClockOf(client);
    expect(clock).toBeDefined();
    const [root] = masterRoutes({
      wakeUrl: 'http://127.0.0.1:8000/wake',
      shellEvents: createShellEvents(),
      reporter,
      toasts: createToastQueue(),
      clock: clock ?? systemClock,
    });
    const shell = root?.element as React.ReactElement<{ clock?: unknown }> | undefined;
    expect(shell?.props.clock).toBe(clock);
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
        <MasterHelp />
      </DashboardAuthProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Ops' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Inbox' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Audit' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Staff' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Sellers' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Security' })).toBeInTheDocument();
    expect(screen.getByText(/break-glass command/)).toBeInTheDocument();
    expect(screen.getByText(`https://${HOST}`)).toBeInTheDocument();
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
      expect.arrayContaining(['/', '/inbox', AUTH_PATHS.security, '/help', '/credits', '/*']),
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

  it('the session pages load as their own chunk, Audit, Access, Staff, Sellers, Locations, Areas and Settings as one more each, with a spinner on the first load', async () => {
    const all = routes();
    const { session, pages } = sessionOf(all);
    const lazyOf = async (route: RouteObject | undefined) =>
      typeof route?.lazy === 'function' ? (await route.lazy()).Component : undefined;
    expect(await lazyOf(session)).toBe(MasterSession);
    const loaded = await Promise.all(
      // Security and Credits are the package's own pages.
      pages
        .filter((page) => page.lazy && !page.path?.startsWith('/') && page.path !== 'credits')
        .map(lazyOf),
    );
    expect(loaded).toEqual([
      Ops,
      Inbox,
      Audit,
      Access,
      Staff,
      Applications,
      Application,
      Locations,
      Areas,
      Settings,
      MasterHelp,
    ]);
    const Loading = all[0]?.HydrateFallback;
    expect(Loading).toBeDefined();
    if (Loading) renderUi(<Loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading Master');
  });
});
