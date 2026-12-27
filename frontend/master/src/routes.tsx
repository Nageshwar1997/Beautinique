import {
  AppRoot,
  NotFoundState,
  RouteError,
  type ErrorReporter,
  type ShellEvents,
} from '@beautinique/frontend-app-shell';
import { staffAuthRoutes, staffSecurityRoute } from '@beautinique/frontend-auth-ui';
import { Spinner, ToastRegion, type ToastQueue } from '@beautinique/frontend-components';
import type { Clock } from '@beautinique/shared-clock';
import {
  auditPermissions,
  gatewayPermissions,
  identityPermissions,
  logisticsPermissions,
} from '@beautinique/shared-contracts';
import { Outlet, type RouteObject } from 'react-router';

import { APP_NAME } from './app.ts';
import { INBOX_PERMISSION } from './boxes.ts';

export interface MasterRoutesOptions {
  wakeUrl: string;
  shellEvents: ShellEvents;
  reporter: ErrorReporter;
  toasts: ToastQueue;
  /** The server's time, `serverClockOf(client)`: the idle warning runs on it (D-507). */
  clock: Clock;
}

// The pages inside the session load as one chunk (DS-10.9): sign-in, the first page of most
// visits, does not wait for them.
const pages = () => import('./pages.tsx');
// The Audit page has a chunk of its own (D-517): its table and calendar wait until it is opened.
const audit = () => import('./audit.tsx');
// The Access page too (D-521): its table and forms wait until it is opened.
const access = () => import('./access.tsx');
// And the Settings page (D-522).
const settings = () => import('./settings.tsx');
// And the Staff page, with its calendar (D-545).
const staff = () => import('./staff.tsx');
// And the Locations page, with the import's checks (D-528).
const locations = () => import('./locations.tsx');
// And the Areas page, with its states' switches and the staff list (D-529).
const areas = () => import('./areas.tsx');

/** While the first page's chunk loads. */
function Loading() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner size="lg" label={`Loading ${APP_NAME}`} />
    </div>
  );
}

/** Every page of Master: sign-in, setup and reset outside the session, the rest inside it. */
export function masterRoutes({
  wakeUrl,
  shellEvents,
  reporter,
  toasts,
  clock,
}: MasterRoutesOptions): RouteObject[] {
  return [
    {
      HydrateFallback: Loading,
      element: (
        <AppRoot
          app={APP_NAME}
          motion="staff"
          wakeUrl={wakeUrl}
          events={shellEvents}
          reporter={reporter}
          clock={clock}
        >
          <Outlet />
          <ToastRegion queue={toasts} />
        </AppRoot>
      ),
      children: [
        {
          // Above the session's layout too: its chunk, or the setup's, may not come after a new version.
          errorElement: <RouteError page />,
          children: [
            ...staffAuthRoutes(),
            {
              lazy: async () => ({ Component: (await pages()).SessionLayout }),
              children: [
                {
                  errorElement: <RouteError />,
                  children: [
                    {
                      index: true,
                      handle: { title: 'Ops', permission: gatewayPermissions.opsStatusRead.name },
                      lazy: async () => ({ Component: (await pages()).Ops }),
                    },
                    {
                      path: 'inbox',
                      handle: { title: 'Inbox', permission: INBOX_PERMISSION },
                      lazy: async () => ({ Component: (await pages()).Inbox }),
                    },
                    {
                      path: 'audit',
                      // The same as AUDIT_PERMISSION; named here so the Audit page's lists stay out of the first load.
                      handle: { title: 'Audit', permission: auditPermissions.entriesRead.name },
                      lazy: async () => ({ Component: (await audit()).Audit }),
                    },
                    {
                      path: 'access',
                      // Its first tab's permission; the page shows each tab by its own.
                      handle: {
                        title: 'Access',
                        permission: identityPermissions.allowlistRead.name,
                      },
                      lazy: async () => ({ Component: (await access()).Access }),
                    },
                    {
                      path: 'staff',
                      handle: { title: 'Staff', permission: identityPermissions.staffRead.name },
                      lazy: async () => ({ Component: (await staff()).Staff }),
                    },
                    {
                      path: 'locations',
                      handle: {
                        title: 'Locations',
                        permission: logisticsPermissions.locationRead.name,
                      },
                      lazy: async () => ({ Component: (await locations()).Locations }),
                    },
                    {
                      path: 'areas',
                      handle: { title: 'Areas', permission: logisticsPermissions.areaRead.name },
                      lazy: async () => ({ Component: (await areas()).Areas }),
                    },
                    {
                      path: 'settings',
                      handle: {
                        title: 'Settings',
                        permission: gatewayPermissions.settingsRead.name,
                      },
                      lazy: async () => ({ Component: (await settings()).Settings }),
                    },
                    staffSecurityRoute(),
                    {
                      path: 'help',
                      handle: { title: 'Help' },
                      lazy: async () => ({ Component: (await pages()).MasterHelp }),
                    },
                    {
                      path: 'credits',
                      handle: { title: 'Credits' },
                      lazy: async () => ({ Component: (await pages()).Credits }),
                    },
                    { path: '*', handle: { title: 'Not found' }, element: <NotFoundState /> },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ];
}
