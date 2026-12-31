import { dashboardAppRoutes, type DashboardAppParts } from '@beautinique/frontend-auth-ui';
import { INBOX_PERMISSION } from '@beautinique/frontend-inbox';
import { identityPermissions, logisticsPermissions } from '@beautinique/shared-contracts';
import type { RouteObject } from 'react-router';

import { APP_NAME } from './app.ts';

// The pages inside the session load as one chunk (DS-10.9): sign-in, the first page of most
// visits, does not wait for them.
const pages = () => import('./pages.tsx');
const district = () => import('./district.tsx');
const subDistrict = () => import('./sub-district.tsx');
const state = () => import('./state.tsx');
// With its forms and calendar (D-547).
const staff = () => import('./staff.tsx');

/** Every page of Super Admin: sign-in, setup and reset outside the session, the rest inside it. */
export function superAdminRoutes(parts: DashboardAppParts): RouteObject[] {
  const permission = logisticsPermissions.areaRead.name;
  // Whoever answers for a whole state (D-541 rule 7).
  const ofState = logisticsPermissions.legalManage.name;
  return dashboardAppRoutes({
    ...parts,
    appName: APP_NAME,
    layout: async () => (await pages()).SuperAdminSession,
    help: async () => (await pages()).SuperAdminHelp,
    pages: [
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
    ],
  });
}
