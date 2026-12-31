import { dashboardAppRoutes, type DashboardAppParts } from '@beautinique/frontend-auth-ui';
import { INBOX_PERMISSION } from '@beautinique/frontend-inbox';
import { SELLERS_PERMISSION } from '@beautinique/frontend-sellers';
import { logisticsPermissions } from '@beautinique/shared-contracts';
import type { RouteObject } from 'react-router';

import { APP_NAME } from './app.ts';

// The pages inside the session load as one chunk (DS-10.9): sign-in, the first page of most
// visits, does not wait for them.
const pages = () => import('./pages.tsx');
// The sub-district's page, with its table and forms: a chunk of its own.
const subDistrict = () => import('./sub-district.tsx');
// And the sellers' lists and applications, for Seller Ops alone (D-553).
const sellers = () => import('./sellers.tsx');

/** Every page of Admin: sign-in, setup and reset outside the session, the rest inside it. */
export function adminRoutes(parts: DashboardAppParts): RouteObject[] {
  return dashboardAppRoutes({
    ...parts,
    appName: APP_NAME,
    layout: async () => (await pages()).AdminSession,
    help: async () => (await pages()).AdminHelp,
    pages: [
      {
        index: true,
        // No permission of its own: it leads each role to its first page.
        handle: { title: 'Home' },
        lazy: async () => ({ Component: (await pages()).Start }),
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
        path: 'sellers',
        handle: { title: 'Sellers', permission: SELLERS_PERMISSION },
        lazy: async () => ({ Component: (await sellers()).Sellers }),
      },
      {
        path: 'sellers/:applicationId',
        handle: { title: 'Application', permission: SELLERS_PERMISSION },
        lazy: async () => ({ Component: (await sellers()).ApplicationPage }),
      },
      {
        path: 'inbox',
        handle: { title: 'Inbox', permission: INBOX_PERMISSION },
        lazy: async () => ({ Component: (await pages()).Inbox }),
      },
    ],
  });
}
