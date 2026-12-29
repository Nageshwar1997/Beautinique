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
import { identityPermissions, logisticsPermissions } from '@beautinique/shared-contracts';
import { Outlet, type RouteObject } from 'react-router';

import { APP_NAME } from './app.ts';

export interface SuperAdminRoutesOptions {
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
const district = () => import('./district.tsx');
const subDistrict = () => import('./sub-district.tsx');
const state = () => import('./state.tsx');
// With its forms and calendar (D-547).
const staff = () => import('./staff.tsx');

/** While the first page's chunk loads. */
function Loading() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner size="lg" label={`Loading ${APP_NAME}`} />
    </div>
  );
}

/** Every page of Super Admin: sign-in, setup and reset outside the session, the rest inside it. */
export function superAdminRoutes({
  wakeUrl,
  shellEvents,
  reporter,
  toasts,
  clock,
}: SuperAdminRoutesOptions): RouteObject[] {
  const permission = logisticsPermissions.areaRead.name;
  // Whoever answers for a whole state (D-541 rule 7).
  const ofState = logisticsPermissions.legalManage.name;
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
                      handle: { title: 'Choose a district', permission },
                      lazy: async () => ({ Component: (await pages()).ChooseDistrict }),
                    },
                    {
                      path: 'districts/:code',
                      handle: { title: 'District', permission },
                      lazy: async () => ({ Component: (await district()).DistrictPage }),
                    },
                    {
                      path: 'sub-districts/:code',
                      handle: { title: 'Sub-district', permission },
                      lazy: async () => ({ Component: (await subDistrict()).SubDistrictPage }),
                    },
                    {
                      path: 'states',
                      handle: { title: 'Choose a state', permission: ofState },
                      lazy: async () => ({ Component: (await pages()).ChooseState }),
                    },
                    {
                      path: 'states/:code',
                      handle: { title: 'State', permission: ofState },
                      lazy: async () => ({ Component: (await state()).StatePage }),
                    },
                    {
                      path: 'staff',
                      handle: { title: 'Staff', permission: identityPermissions.staffRead.name },
                      lazy: async () => ({ Component: (await staff()).Staff }),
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
                      lazy: async () => ({ Component: (await pages()).SuperAdminHelp }),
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
