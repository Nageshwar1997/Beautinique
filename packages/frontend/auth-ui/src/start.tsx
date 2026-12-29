import { createQueryClient, serverClockOf } from '@beautinique/frontend-api-client';
import {
  createErrorReporter,
  createShellEvents,
  routeTemplate,
} from '@beautinique/frontend-app-shell';
import { createToastQueue } from '@beautinique/frontend-components';
import { systemClock } from '@beautinique/shared-clock';
import type { PasswordApp } from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createBrowserRouter, type RouteObject } from 'react-router';

import type { DashboardAppParts } from './app-routes.tsx';
import type { DashboardAppClient, DashboardClientParts } from './client.ts';
import { DashboardAuthProvider, type AuthPitch } from './config.tsx';
import { createSessionEvents } from './session-events.ts';

// The start of every dashboard app, staff or partner (D-505, D-550, D-551): its one client, stores,
// error reporter and router, made once, then the first render. The app's `main.tsx` is this one call, after its `no-eval.ts`.

export interface DashboardAppOptions<Client extends DashboardAppClient> {
  /** The app in the contracts: `master`. */
  app: PasswordApp;
  /** The name on the header, the tab and the wake screen: "Master". */
  appName: string;
  /** The app's one address, without `https://` (DS-5.10). */
  host: string;
  /** What the app is for, on the brand panel of its sign-in pages (D-516). */
  pitch: AuthPitch;
  /** The build's `__BQ_APP_VERSION__`. */
  appVersion: string;
  /** The build's `__BQ_WAKE_URL__`. */
  wakeUrl: string;
  /** The app's client, by `createDashboardClient` with its own routes. */
  createClient: (parts: DashboardClientParts) => Client;
  /** The app's routes, by `dashboardAppRoutes` with its own pages. */
  routes: (parts: DashboardAppParts) => RouteObject[];
  /** What the app's own pages need besides the session, around the router. */
  Provider?: ComponentType<{ client: Client; children: ReactNode }>;
}

/** Starts a dashboard app in the page's `#root`. Gives back the way to take it down, for tests. */
export function startDashboardApp<Client extends DashboardAppClient>({
  app,
  appName,
  host,
  pitch,
  appVersion,
  wakeUrl,
  createClient,
  routes,
  Provider,
}: DashboardAppOptions<Client>): () => void {
  const sessionEvents = createSessionEvents();
  const shellEvents = createShellEvents();
  const toasts = createToastQueue();
  const queryClient = createQueryClient();
  const client = createClient({ appVersion, sessionEvents, shellEvents });
  // The server's time from every answer (D-507): the shell's idle warning runs on it, and by default
  // the sign-in's step-up and waits.
  const clock = serverClockOf(client) ?? systemClock;

  // The reporter listens before the first render, so an early error is not missed (SR-099). Until
  // the router is made, the page is the root.
  const made: { router?: ReturnType<typeof createBrowserRouter> } = {};
  const reporter = createErrorReporter({
    send: (body) => client.clientErrors({ body }),
    appVersion,
    route: () => (made.router === undefined ? '/' : routeTemplate(made.router.state.matches)),
  });
  const stopReporting = reporter.install();

  const router = createBrowserRouter(routes({ wakeUrl, shellEvents, reporter, toasts, clock }));
  made.router = router;

  const stop = () => {
    router.dispose();
    stopReporting();
    sessionEvents.close();
  };
  const element = document.getElementById('root');
  if (element === null) return stop;
  const root = createRoot(element, {
    onUncaughtError: reporter.report,
    onCaughtError: reporter.report,
  });
  const page = <RouterProvider router={router} />;
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <DashboardAuthProvider
          config={{ app, appName, host, pitch, client, events: sessionEvents, toasts }}
        >
          {Provider === undefined ? page : <Provider client={client}>{page}</Provider>}
        </DashboardAuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
  return () => {
    root.unmount();
    stop();
  };
}
