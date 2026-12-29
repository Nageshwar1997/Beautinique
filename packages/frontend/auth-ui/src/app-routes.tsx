import {
  AppRoot,
  NotFoundState,
  RouteError,
  type ErrorReporter,
  type ShellEvents,
} from '@beautinique/frontend-app-shell';
import { Spinner, ToastRegion, type ToastQueue } from '@beautinique/frontend-components';
import type { Clock } from '@beautinique/shared-clock';
import type { ComponentType } from 'react';
import { Outlet, type RouteObject } from 'react-router';

import { staffAuthRoutes, staffSecurityRoute } from './routes.tsx';

// The routes of a staff app around its own pages (D-505, D-550): the root, the sign-in outside the
// session, and inside it the app's pages, then Security, Help, Credits and "Not found". Every staff
// app has the same ones, so they are here once.

/** What `startStaffApp` makes for the app's routes. */
export interface StaffAppParts {
  /** The gateway's `/wake`, on the gateway itself (SR-089). */
  wakeUrl: string;
  shellEvents: ShellEvents;
  reporter: ErrorReporter;
  toasts: ToastQueue;
  /** The server's time, `serverClockOf(client)`: the idle warning runs on it (D-507). */
  clock: Clock;
}

export interface StaffAppRoutesOptions extends StaffAppParts {
  /** The app's name, such as "Master". */
  appName: string;
  /**
   * The session's layout, a `StaffSession` with the app's nav. With `help` it comes from the app's
   * chunk of the pages inside the session: sign-in, the first page of most visits, does not wait for
   * it (DS-10.9).
   */
  layout: () => Promise<ComponentType>;
  /** The app's Help page, a `HelpPage` with a topic for each of its parts. */
  help: () => Promise<ComponentType>;
  /** The app's own pages, the first page (`index`) among them, each with its title. */
  pages: readonly RouteObject[];
}

/** Every page of a staff app: sign-in, setup and reset outside the session, the rest inside it. */
export function staffAppRoutes({
  appName,
  wakeUrl,
  shellEvents,
  reporter,
  toasts,
  clock,
  layout,
  help,
  pages,
}: StaffAppRoutesOptions): RouteObject[] {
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
        <AppRoot
          app={appName}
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
              lazy: async () => ({ Component: await layout() }),
              children: [
                {
                  errorElement: <RouteError />,
                  children: [
                    ...pages,
                    staffSecurityRoute(),
                    {
                      path: 'help',
                      handle: { title: 'Help' },
                      lazy: async () => ({ Component: await help() }),
                    },
                    {
                      path: 'credits',
                      handle: { title: 'Credits' },
                      lazy: async () => ({
                        Component: (await import('./credits.tsx')).StaffCredits,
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
