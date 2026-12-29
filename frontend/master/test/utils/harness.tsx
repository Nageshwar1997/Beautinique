import { ApiError, createQueryClient } from '@beautinique/frontend-api-client';
import { AppRoot, RouteError } from '@beautinique/frontend-app-shell';
import {
  DashboardAuthProvider,
  createSessionEvents,
  dashboardAuthRoutes,
} from '@beautinique/frontend-auth-ui';
import { ToastRegion, createToastQueue } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import {
  auditPermissions,
  gatewayPermissions,
  identityPermissions,
  logisticsPermissions,
  logsPermissions,
  mediaPermissions,
  notifyPermissions,
} from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import { Outlet, RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { vi } from 'vitest';

import { Access } from '../../src/access.tsx';
import { Areas } from '../../src/areas.tsx';
import { HOST } from '../../src/app.ts';
import { Audit } from '../../src/audit.tsx';
import { AUDIT_PERMISSION } from '../../src/audit-views.ts';
import { INBOX_PERMISSION } from '../../src/boxes.ts';
import { Locations } from '../../src/locations.tsx';
import { MASTER_ROUTES, type MasterClient } from '../../src/client.ts';
import { MasterProvider } from '../../src/master.tsx';
import { Inbox, Ops, SessionLayout } from '../../src/pages.tsx';
import type { PushPlatform } from '../../src/push.ts';
import { Settings } from '../../src/settings.tsx';
import { Staff } from '../../src/staff.tsx';

// Master's pages on a client whose routes answer from the test, inside the real shell: AppRoot, the
// staff session with its nav and bell, and the router. The real client is tested in
// frontend-api-client; the E2E runs the built app against the gateway.

export type RouteName = keyof typeof MASTER_ROUTES;
export type Reply = (input: never) => unknown;

export interface FakeClient {
  client: MasterClient;
  /** The inputs the route was called with, in order. */
  inputs: (name: RouteName) => unknown[];
  /** Whether each call of the route was background work, not the person's own act (SR-094). */
  inBackground: (name: RouteName) => boolean[];
  reply: (name: RouteName, reply: Reply) => void;
}

/** An answer of the API that failed, as the client throws it. */
export function apiError(status: number, code: string, message: string, details?: unknown) {
  return new ApiError(status, code, message, details ?? null, 'req_test_1');
}

export const fails = (error: Error) => () => Promise.reject(error);

export function fakeClient(replies: Partial<Record<RouteName, Reply>> = {}): FakeClient {
  const calls: { name: RouteName; input: unknown; background: boolean }[] = [];
  const answers = new Map<RouteName, Reply>(Object.entries(replies) as [RouteName, Reply][]);
  const methods = (Object.keys(MASTER_ROUTES) as RouteName[]).map((name) => {
    const route = MASTER_ROUTES[name];
    const call = async (input?: unknown, options?: { background?: boolean }) => {
      calls.push({ name, input, background: options?.background === true });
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
      mutation: () => ({
        mutationKey: ['test', route.id],
        mutationFn: (input?: unknown) => call(input),
      }),
    });
    return [name, method] as const;
  });
  return {
    client: Object.fromEntries(methods) as unknown as MasterClient,
    inputs: (name) => calls.filter((call) => call.name === name).map((call) => call.input),
    inBackground: (name) =>
      calls.filter((call) => call.name === name).map((call) => call.background),
    reply: (name, reply) => {
      answers.set(name, reply);
    },
  };
}

/** Every permission of the owner on Master's pages. */
export const OWNER_PERMISSIONS = [
  'identity.session.read',
  gatewayPermissions.opsStatusRead.name,
  gatewayPermissions.deadLetterRetry.name,
  gatewayPermissions.backupRecord.name,
  notifyPermissions.opsInboxRead.name,
  notifyPermissions.securityInboxRead.name,
  notifyPermissions.alertDeviceManage.name,
  notifyPermissions.alertDeviceRemove.name,
  auditPermissions.entriesRead.name,
  auditPermissions.securityEventsRead.name,
  logsPermissions.requestsRead.name,
  identityPermissions.allowlistRead.name,
  identityPermissions.allowlistChange.name,
  identityPermissions.sessionsEndAll.name,
  identityPermissions.staffRead.name,
  identityPermissions.staffAppoint.name,
  identityPermissions.subRoleManage.name,
  identityPermissions.authenticatorReset.name,
  gatewayPermissions.killSwitchRead.name,
  gatewayPermissions.killSwitchChange.name,
  gatewayPermissions.settingsRead.name,
  identityPermissions.settingsChange.name,
  notifyPermissions.settingsChange.name,
  mediaPermissions.settingsChange.name,
  logisticsPermissions.locationRead.name,
  logisticsPermissions.locationImport.name,
  logisticsPermissions.locationApply.name,
  logisticsPermissions.areaRead.name,
  logisticsPermissions.stateSwitch.name,
  logisticsPermissions.staffPlanChange.name,
  logisticsPermissions.deliverySettingsChange.name,
  logisticsPermissions.waitlistRead.name,
];

export const NOW = '2026-12-14T06:30:00.000Z';

export function sessionOf(
  permissions: readonly string[] = OWNER_PERMISSIONS,
  stepUpUntil: string | null = null,
) {
  return {
    accountId: '6750a1b2c3d4e5f6a7b8c9d0',
    email: 'owner@example.com',
    app: 'master',
    permissions,
    stepUpUntil,
    idleExpiresAt: '2099-01-01T00:30:00.000Z',
    endsAt: '2099-01-01T12:00:00.000Z',
  };
}

/** A push that does what the test says; the browser's own is never touched. */
export function fakePush(overrides: Partial<PushPlatform> = {}): PushPlatform {
  return {
    support: () => 'supported',
    permission: () => 'default',
    requestPermission: vi.fn(() => Promise.resolve<NotificationPermission>('granted')),
    subscribe: vi.fn(() =>
      Promise.resolve({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        keys: { p256dh: `B${'a'.repeat(86)}`, auth: 'b'.repeat(22) },
      }),
    ),
    unsubscribe: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

export interface OpenOptions {
  path?: string;
  replies?: Partial<Record<RouteName, Reply>>;
  permissions?: readonly string[];
  /** Until when the last code counts as fresh; `null` asks for one before a step-up action. */
  stepUpUntil?: string | null;
  push?: PushPlatform;
}

/** Master signed in at `path`, with the Ops page, the Inbox and the Audit, Access, Locations and Settings pages. */
export function openMaster(options: OpenOptions = {}) {
  const fake = fakeClient({
    currentSession: () =>
      Promise.resolve(sessionOf(options.permissions, options.stepUpUntil ?? null)),
    opsUnread: () => Promise.resolve({ unread: 0 }),
    securityUnread: () => Promise.resolve({ unread: 0 }),
    otherAlertDevices: () => Promise.resolve({ devices: [] }),
    ...options.replies,
  });
  const toasts = createToastQueue();
  const queryClient = createQueryClient();
  const routes: RouteObject[] = [
    {
      element: (
        <AppRoot
          app="Master"
          motion="staff"
          wakeUrl="https://bq.example/wake"
          wake={() => Promise.resolve({ awake: true })}
          ping={false}
        >
          <Outlet />
          <ToastRegion queue={toasts} />
        </AppRoot>
      ),
      children: [
        ...dashboardAuthRoutes(),
        {
          element: <SessionLayout />,
          children: [
            {
              errorElement: <RouteError />,
              children: [
                {
                  index: true,
                  handle: { title: 'Ops', permission: gatewayPermissions.opsStatusRead.name },
                  element: <Ops />,
                },
                {
                  path: 'inbox',
                  handle: { title: 'Inbox', permission: INBOX_PERMISSION },
                  element: <Inbox />,
                },
                {
                  path: 'audit',
                  handle: { title: 'Audit', permission: AUDIT_PERMISSION },
                  element: <Audit />,
                },
                {
                  path: 'access',
                  handle: { title: 'Access', permission: identityPermissions.allowlistRead.name },
                  element: <Access />,
                },
                {
                  path: 'staff',
                  handle: { title: 'Staff', permission: identityPermissions.staffRead.name },
                  element: <Staff />,
                },
                {
                  path: 'locations',
                  handle: {
                    title: 'Locations',
                    permission: logisticsPermissions.locationRead.name,
                  },
                  element: <Locations />,
                },
                {
                  path: 'areas',
                  handle: { title: 'Areas', permission: logisticsPermissions.areaRead.name },
                  element: <Areas />,
                },
                {
                  path: 'settings',
                  handle: { title: 'Settings', permission: gatewayPermissions.settingsRead.name },
                  element: <Settings />,
                },
              ],
            },
          ],
        },
      ],
    },
  ];
  const router = createMemoryRouter(routes, { initialEntries: [options.path ?? '/'] });
  const { user } = renderUi(
    <QueryClientProvider client={queryClient}>
      <DashboardAuthProvider
        config={{
          app: 'master',
          appName: 'Master',
          host: HOST,
          client: fake.client,
          events: createSessionEvents(),
          toasts,
        }}
      >
        <MasterProvider client={fake.client} push={options.push ?? fakePush()}>
          <RouterProvider router={router} />
        </MasterProvider>
      </DashboardAuthProvider>
    </QueryClientProvider>,
  );
  return {
    fake,
    user,
    router,
    queryClient,
    /** Reads a route again behind the page, as coming back to the tab does. */
    readAgain: (name: RouteName) =>
      act(() => queryClient.invalidateQueries({ queryKey: fake.client[name].routeKey })),
    where: () => `${router.state.location.pathname}${router.state.location.search}`,
  };
}
