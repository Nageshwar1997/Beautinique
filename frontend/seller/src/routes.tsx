import {
  AUTH_PATHS,
  dashboardAppRoutes,
  type DashboardAppParts,
} from '@beautinique/frontend-auth-ui';
import { INBOX_PERMISSION } from '@beautinique/frontend-inbox';
import { catalogPermissions, identityPermissions } from '@beautinique/shared-contracts';
import type { RouteObject } from 'react-router';

import { APP_NAME } from './app.ts';

// The pages inside the session load as one chunk (DS-10.9): sign-in, the first page of most
// visits, does not wait for them. The sign-up and the Data notice are chunks of their own too.
const pages = () => import('./pages.tsx');

/** The application is its owner's: a store's own staff have no part in it (D-554 rule 3). */
const OWNER = catalogPermissions.applicationManage.name;

/** The parts of the application to sell (D-552 rule 3), each with its form in a chunk of its own. */
const applicationPages: RouteObject[] = [
  {
    path: 'application/business',
    handle: { title: 'Business', permission: OWNER },
    lazy: async () => ({
      Component: (await import('./onboarding/business.tsx')).BusinessPage,
    }),
  },
  {
    path: 'application/brand',
    handle: { title: 'Brand', permission: OWNER },
    lazy: async () => ({ Component: (await import('./onboarding/brand.tsx')).BrandPage }),
  },
  {
    path: 'application/gst',
    handle: { title: 'GST', permission: OWNER },
    lazy: async () => ({ Component: (await import('./onboarding/gst.tsx')).GstPage }),
  },
  {
    path: 'application/contacts',
    handle: { title: 'Contacts for customers', permission: OWNER },
    lazy: async () => ({ Component: (await import('./onboarding/contacts.tsx')).ContactsPage }),
  },
  {
    path: 'application/agreement',
    handle: { title: 'Agreement', permission: OWNER },
    lazy: async () => ({ Component: (await import('./onboarding/agreement.tsx')).AgreementPage }),
  },
  {
    path: 'application/review',
    handle: { title: 'Your application', permission: OWNER },
    lazy: async () => ({ Component: (await import('./onboarding/review.tsx')).ReviewPage }),
  },
];

/** Every page of Seller: sign-in, sign-up, setup and reset outside the session, the rest inside it. */
export function sellerRoutes(parts: DashboardAppParts): RouteObject[] {
  return dashboardAppRoutes({
    ...parts,
    appName: APP_NAME,
    layout: async () => (await pages()).SellerSession,
    help: async () => (await pages()).SellerHelp,
    pages: [
      {
        index: true,
        handle: { title: 'Home' },
        lazy: async () => ({ Component: (await pages()).Home }),
      },
      ...applicationPages,
      {
        path: 'states/:stateCode',
        handle: { title: 'One more state', permission: OWNER },
        lazy: async () => ({ Component: (await import('./store/state.tsx')).StatePage }),
      },
      {
        path: 'store/contacts',
        handle: {
          title: 'Who customers reach',
          permission: catalogPermissions.storeContactsChange.name,
        },
        lazy: async () => ({
          Component: (await import('./store/contacts.tsx')).StoreContactsPage,
        }),
      },
      {
        path: 'staff',
        handle: { title: 'Staff', permission: identityPermissions.storeStaffRead.name },
        lazy: async () => ({ Component: (await import('./staff/staff.tsx')).StaffPage }),
      },
      {
        path: 'inbox',
        handle: { title: 'Inbox', permission: INBOX_PERMISSION },
        lazy: async () => ({ Component: (await pages()).Inbox }),
      },
    ],
    publicPages: [
      {
        path: AUTH_PATHS.signUp,
        handle: { title: 'Create your account' },
        lazy: async () => ({ Component: (await import('./sign-up.tsx')).SellerSignUp }),
      },
      {
        path: AUTH_PATHS.dataNotice,
        handle: { title: 'Data notice' },
        lazy: async () => ({ Component: (await import('./data-notice.tsx')).DataNotice }),
      },
    ],
  });
}
