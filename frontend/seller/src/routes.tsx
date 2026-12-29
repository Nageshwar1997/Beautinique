import {
  AUTH_PATHS,
  dashboardAppRoutes,
  type DashboardAppParts,
} from '@beautinique/frontend-auth-ui';
import type { RouteObject } from 'react-router';

import { APP_NAME, DATA_NOTICE_PATH } from './app.ts';

// The pages inside the session load as one chunk (DS-10.9): sign-in, the first page of most
// visits, does not wait for them. The sign-up and the Data notice are chunks of their own too.
const pages = () => import('./pages.tsx');

/** Every page of Seller: sign-in, sign-up, setup and reset outside the session, the rest inside it. */
export function sellerRoutes(parts: DashboardAppParts): RouteObject[] {
  return dashboardAppRoutes({
    ...parts,
    appName: APP_NAME,
    layout: async () => (await pages()).SessionLayout,
    help: async () => (await pages()).SellerHelp,
    pages: [
      {
        index: true,
        handle: { title: 'Home' },
        lazy: async () => ({ Component: (await pages()).Home }),
      },
    ],
    publicPages: [
      {
        path: AUTH_PATHS.signUp,
        handle: { title: 'Create your account' },
        lazy: async () => ({ Component: (await import('./sign-up.tsx')).SellerSignUp }),
      },
      {
        path: DATA_NOTICE_PATH,
        handle: { title: 'Data notice' },
        lazy: async () => ({ Component: (await import('./data-notice.tsx')).DataNotice }),
      },
    ],
  });
}
