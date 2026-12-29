import { dashboardAppRoutes, type DashboardAppParts } from '@beautinique/frontend-auth-ui';
import type { RouteObject } from 'react-router';

import { APP_NAME } from './app.ts';

// The pages inside the session load as one chunk (DS-10.9): sign-in, the first page of most
// visits, does not wait for them.
const pages = () => import('./pages.tsx');

/** Every page of Support Desk: sign-in, setup and reset outside the session, the rest inside it. */
export function supportDeskRoutes(parts: DashboardAppParts): RouteObject[] {
  return dashboardAppRoutes({
    ...parts,
    appName: APP_NAME,
    layout: async () => (await pages()).SessionLayout,
    help: async () => (await pages()).SupportDeskHelp,
    pages: [
      {
        index: true,
        handle: { title: 'Home' },
        lazy: async () => ({ Component: (await pages()).Home }),
      },
    ],
  });
}
