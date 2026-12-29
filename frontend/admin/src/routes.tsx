import {
  AppRoot,
  NotFoundState,
  RouteError,
  type ErrorReporter,
  type ShellEvents,
} from '@beautinique/frontend-app-shell';
import { staffAuthRoutes, staffSecurityRoute } from '@beautinique/frontend-auth-ui';
import { Spinner, ToastRegion, type ToastQueue } from '@beautinique/frontend-components';
import { INBOX_PERMISSION } from '@beautinique/frontend-inbox';
import type { Clock } from '@beautinique/shared-clock';
import { logisticsPermissions } from '@beautinique/shared-contracts';
import { Outlet, type RouteObject } from 'react-router';

import { APP_NAME } from './app.ts';

export interface AdminRoutesOptions {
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
// The sub-district's page, with its table and forms: a chunk of its own.
const subDistrict = () => import('./sub-district.tsx');

/** While the first page's chunk loads. */
function Loading() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner size="lg" label={`Loading ${APP_NAME}`} />
    </div>
  );
}

/** Every page of Admin: sign-in, setup and reset outside the session, the rest inside it. */
export function adminRoutes({
  wakeUrl,
  shellEvents,
  reporter,
  toasts,
  clock,
}: AdminRoutesOptions): RouteObject[] {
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
                      handle: {
                        title: 'Choose a sub-district',
                        permission: logisticsPermissions.areaRead.name,
                      },
                      lazy: async () => ({ Component: (await pages()).ChooseSubDistrict }),
                    },
                    {
                      path: 'sub-districts/:code',
                      handle: {
                        title: 'Sub-district',
                        permission: logisticsPermissions.areaRead.name,
                      },
                      lazy: async () => ({ Component: (await subDistrict()).SubDistrictPage }),
                    },
                    {
                      path: 'inbox',
                      handle: { title: 'Inbox', permission: INBOX_PERMISSION },
                      lazy: async () => ({ Component: (await pages()).Inbox }),
                    },
                    staffSecurityRoute(),
                    {
                      path: 'help',
                      handle: { title: 'Help' },
                      lazy: async () => ({ Component: (await pages()).AdminHelp }),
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
