// First: zod without eval, before any package makes a schema (see no-eval.ts).
import './no-eval.ts';
import { createQueryClient, serverClockOf } from '@beautinique/frontend-api-client';
import {
  createErrorReporter,
  createShellEvents,
  routeTemplate,
} from '@beautinique/frontend-app-shell';
import { AreasProvider } from '@beautinique/frontend-areas';
import { StaffAuthProvider, createSessionEvents } from '@beautinique/frontend-auth-ui';
import { createToastQueue } from '@beautinique/frontend-components';
import { InboxProvider } from '@beautinique/frontend-inbox';
import { systemClock } from '@beautinique/shared-clock';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createBrowserRouter } from 'react-router';

import { APP, APP_NAME, HOST } from './app.ts';
import { createAdminClient } from './client.ts';
import { ADMIN_PITCH } from './pitch.tsx';
import { adminRoutes } from './routes.tsx';
import './styles.css';

const sessionEvents = createSessionEvents();
const shellEvents = createShellEvents();
const toasts = createToastQueue();
const queryClient = createQueryClient();
const client = createAdminClient({ appVersion: __BQ_APP_VERSION__, sessionEvents, shellEvents });
// The server's time from every answer (D-507): the shell's idle warning runs on it, and by default
// the sign-in's step-up and waits.
const clock = serverClockOf(client) ?? systemClock;

// The reporter listens before the first render, so an early error is not missed (SR-099). Until the
// router is made, the page is the root.
const made: { router?: ReturnType<typeof createBrowserRouter> } = {};
const reporter = createErrorReporter({
  send: (body) => client.clientErrors({ body }),
  appVersion: __BQ_APP_VERSION__,
  route: () => (made.router === undefined ? '/' : routeTemplate(made.router.state.matches)),
});
reporter.install();

const router = createBrowserRouter(
  adminRoutes({ wakeUrl: __BQ_WAKE_URL__, shellEvents, reporter, toasts, clock }),
);
made.router = router;

const element = document.getElementById('root');
if (element) {
  createRoot(element, {
    onUncaughtError: reporter.report,
    onCaughtError: reporter.report,
  }).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <StaffAuthProvider
          config={{
            app: APP,
            appName: APP_NAME,
            host: HOST,
            pitch: ADMIN_PITCH,
            client,
            events: sessionEvents,
            toasts,
          }}
        >
          <AreasProvider client={client}>
            <InboxProvider client={client}>
              <RouterProvider router={router} />
            </InboxProvider>
          </AreasProvider>
        </StaffAuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
