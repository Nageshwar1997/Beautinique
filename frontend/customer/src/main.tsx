// First: zod without eval, before any package makes a schema (see no-eval.ts).
import './no-eval.ts';

import {
  createErrorReporter,
  createShellEvents,
  routeTemplate,
} from '@beautinique/frontend-app-shell';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createBrowserRouter } from 'react-router';

import { onceLoaded, pincodeAsker } from './load-data.ts';
import { customerRoutes } from './routes.tsx';
import './styles.css';

const shellEvents = createShellEvents();

// The API client, the contracts and zod, asked for at once and never waited for: the store shows
// first, and a check pressed before they are here waits for them (D-542 rule 1).
const data = onceLoaded(async () => {
  const { createCustomerClient, createData } = await import('./data.ts');
  return createData(createCustomerClient({ appVersion: __BQ_APP_VERSION__, shellEvents }));
});
data().catch(() => undefined);

// The reporter listens before the first render, so an early error is not missed (SR-099). Until the
// router is made, the page is the root.
const made: { router?: ReturnType<typeof createBrowserRouter> } = {};
const reporter = createErrorReporter({
  send: async (report) => (await data()).sendError(report),
  appVersion: __BQ_APP_VERSION__,
  route: () => (made.router === undefined ? '/' : routeTemplate(made.router.state.matches)),
});
reporter.install();

const router = createBrowserRouter(
  customerRoutes({ wakeUrl: __BQ_WAKE_URL__, shellEvents, reporter, ask: pincodeAsker(data) }),
);
made.router = router;

const element = document.getElementById('root');
if (element) {
  createRoot(element, {
    onUncaughtError: reporter.report,
    onCaughtError: reporter.report,
  }).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
