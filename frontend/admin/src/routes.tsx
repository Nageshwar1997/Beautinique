import { dashboardAppRoutes, type DashboardAppParts } from '@beautinique/frontend-auth-ui';
import { INBOX_PERMISSION } from '@beautinique/frontend-inbox';
import { logisticsPermissions } from '@beautinique/shared-contracts';
import type { RouteObject } from 'react-router';

import { APP_NAME } from './app.ts';

// The pages inside the session load as one chunk (DS-10.9): sign-in, the first page of most
// visits, does not wait for them.
const pages = () => import('./pages.tsx');
// The sub-district's page, with its table and forms: a chunk of its own.
const subDistrict = () => import('./sub-district.tsx');

/** Every page of Admin: sign-in, setup and reset outside the session, the rest inside it. */
export function adminRoutes(parts: DashboardAppParts): RouteObject[] {
  return dashboardAppRoutes({
    ...parts,
    appName: APP_NAME,
    layout: async () => (await pages()).SessionLayout,
    help: async () => (await pages()).AdminHelp,
    pages: [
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
    ],
  });
}
