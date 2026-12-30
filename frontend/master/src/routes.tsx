import { dashboardAppRoutes, type DashboardAppParts } from '@beautinique/frontend-auth-ui';
import {
  auditPermissions,
  catalogPermissions,
  gatewayPermissions,
  identityPermissions,
  logisticsPermissions,
} from '@beautinique/shared-contracts';
import type { RouteObject } from 'react-router';

import { APP_NAME } from './app.ts';
import { INBOX_PERMISSION } from './boxes.ts';

// The pages inside the session load as one chunk (DS-10.9): sign-in, the first page of most
// visits, does not wait for them.
const pages = () => import('./pages.tsx');
// The Audit page has a chunk of its own (D-517): its table and calendar wait until it is opened.
const audit = () => import('./audit.tsx');
// The Access page too (D-521): its table and forms wait until it is opened.
const access = () => import('./access.tsx');
// And the Settings page (D-522).
const settings = () => import('./settings.tsx');
// And the Staff page, with its calendar (D-545).
const staff = () => import('./staff.tsx');
// And the Locations page, with the import's checks (D-528).
const locations = () => import('./locations.tsx');
// And the Areas page, with its states' switches and the staff list (D-529).
const areas = () => import('./areas.tsx');
// And the sellers' applications (D-553).
const applications = () => import('./applications.tsx');

/** Every page of Master: sign-in, setup and reset outside the session, the rest inside it. */
export function masterRoutes(parts: DashboardAppParts): RouteObject[] {
  return dashboardAppRoutes({
    ...parts,
    appName: APP_NAME,
    layout: async () => (await pages()).MasterSession,
    help: async () => (await pages()).MasterHelp,
    pages: [
      {
        index: true,
        handle: { title: 'Ops', permission: gatewayPermissions.opsStatusRead.name },
        lazy: async () => ({ Component: (await pages()).Ops }),
      },
      {
        path: 'inbox',
        handle: { title: 'Inbox', permission: INBOX_PERMISSION },
        lazy: async () => ({ Component: (await pages()).Inbox }),
      },
      {
        path: 'audit',
        // The same as AUDIT_PERMISSION; named here so the Audit page's lists stay out of the first load.
        handle: { title: 'Audit', permission: auditPermissions.entriesRead.name },
        lazy: async () => ({ Component: (await audit()).Audit }),
      },
      {
        path: 'access',
        // Its first tab's permission; the page shows each tab by its own.
        handle: {
          title: 'Access',
          permission: identityPermissions.allowlistRead.name,
        },
        lazy: async () => ({ Component: (await access()).Access }),
      },
      {
        path: 'staff',
        handle: { title: 'Staff', permission: identityPermissions.staffRead.name },
        lazy: async () => ({ Component: (await staff()).Staff }),
      },
      {
        path: 'sellers',
        handle: { title: 'Sellers', permission: catalogPermissions.sellerRead.name },
        lazy: async () => ({ Component: (await applications()).Applications }),
      },
      {
        path: 'sellers/:applicationId',
        handle: { title: 'Application', permission: catalogPermissions.sellerRead.name },
        lazy: async () => ({ Component: (await applications()).Application }),
      },
      {
        path: 'locations',
        handle: {
          title: 'Locations',
          permission: logisticsPermissions.locationRead.name,
        },
        lazy: async () => ({ Component: (await locations()).Locations }),
      },
      {
        path: 'areas',
        handle: { title: 'Areas', permission: logisticsPermissions.areaRead.name },
        lazy: async () => ({ Component: (await areas()).Areas }),
      },
      {
        path: 'settings',
        handle: {
          title: 'Settings',
          permission: gatewayPermissions.settingsRead.name,
        },
        lazy: async () => ({ Component: (await settings()).Settings }),
      },
    ],
  });
}
