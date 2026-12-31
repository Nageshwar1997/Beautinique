import {
  AppRoot,
  NotFoundState,
  RouteError,
  type AppRootProps,
  type ErrorReporter,
  type ShellEvents,
} from '@beautinique/frontend-app-shell';
import { Spinner, ToastRegion, type ToastQueue } from '@beautinique/frontend-components';
import type { Clock } from '@beautinique/shared-clock';
import type { ComponentType } from 'react';
import { Outlet, type RouteObject } from 'react-router';

import { useDashboardAuth } from './config.tsx';
import { dashboardAuthRoutes, dashboardSecurityRoute } from './routes.tsx';

// The routes of a dashboard app around its own pages (D-505, D-550, D-551): the root, the sign-in
// outside the session, and inside it the app's pages, then Security, Help, Credits and "Not found".
// Every staff and partner app has the same ones, so they are here once.

/** What `startDashboardApp` makes for the app's routes. */
export interface DashboardAppParts {
  /** The gateway's `/wake`, on the gateway itself (SR-089). */
  wakeUrl: string;
  shellEvents: ShellEvents;
  reporter: ErrorReporter;
  toasts: ToastQueue;
  /** The server's time, `serverClockOf(client)`: the idle warning runs on it (D-507). */
  clock: Clock;
}

export interface DashboardAppRoutesOptions extends DashboardAppParts {
  /** The app's name, such as "Master". */
  appName: string;
  /**
   * The session's layout, a `DashboardSession` with the app's nav. With `help` it comes from the app's
   * chunk of the pages inside the session: sign-in, the first page of most visits, does not wait for
   * it (DS-10.9).
   */
  layout: () => Promise<ComponentType>;
  /** The app's Help page, a `HelpPage` with a topic for each of its parts. */
  help: () => Promise<ComponentType>;
  /** The app's own pages, the first page (`index`) among them, each with its title. */
  pages: readonly RouteObject[];
  /** The app's own pages outside the session, such as a sign-up (D-551), each with its title. */
  publicPages?: readonly RouteObject[];
}

interface DashboardRootProps extends Omit<AppRootProps, 'motion' | 'children'> {
  toasts: ToastQueue;
}

/** The shell around every page: how much its components move is the family's (DS-4). */
function DashboardRoot({ toasts, ...shell }: DashboardRootProps) {
  const { family } = useDashboardAuth();
  return (
    <AppRoot motion={family} {...shell}>
      <Outlet />
      <ToastRegion queue={toasts} />
    </AppRoot>
  );
}

/** Every page of a dashboard app: sign-in, setup and reset outside the session, the rest inside it. */
export function dashboardAppRoutes({
  appName,
  wakeUrl,
  shellEvents,
  reporter,
  toasts,
  clock,
  layout,
  help,
  pages,
  publicPages = [],
}: DashboardAppRoutesOptions): RouteObject[] {
  /** While the first page's chunk loads. */
  const Loading = () => (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner size="lg" label={`Loading ${appName}`} />
    </div>
  );
  return [
    {
      HydrateFallback: Loading,
      element: (
        <DashboardRoot
          app={appName}
          wakeUrl={wakeUrl}
          events={shellEvents}
          reporter={reporter}
          clock={clock}
          toasts={toasts}
        />
      ),
      children: [
        {
          // Above the session's layout too: its chunk, or the setup's, may not come after a new version.
          errorElement: <RouteError page />,
          children: [
            ...dashboardAuthRoutes(),
            ...publicPages,
            {
              lazy: async () => ({ Component: await layout() }),
              children: [
                {
                  errorElement: <RouteError />,
                  children: [
                    ...pages,
                    dashboardSecurityRoute(),
                    {
                      path: 'help',
                      handle: { title: 'Help' },
                      lazy: async () => ({ Component: await help() }),
                    },
                    {
                      path: 'credits',
                      handle: { title: 'Credits' },
                      lazy: async () => ({
                        Component: (await import('./credits.tsx')).DashboardCredits,
                      }),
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
