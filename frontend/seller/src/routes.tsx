import {
  AUTH_PATHS,
  dashboardAppRoutes,
  type DashboardAppParts,
} from '@beautinique/frontend-auth-ui';
import { INBOX_PERMISSION } from '@beautinique/frontend-inbox';
import type { RouteObject } from 'react-router';

import { APP_NAME, DATA_NOTICE_PATH } from './app.ts';

// The pages inside the session load as one chunk (DS-10.9): sign-in, the first page of most
// visits, does not wait for them. The sign-up and the Data notice are chunks of their own too.
const pages = () => import('./pages.tsx');

/** The parts of the application to sell (D-552 rule 3), each with its form in a chunk of its own. */
const applicationPages: RouteObject[] = [
  {
    path: 'application/business',
    handle: { title: 'Business' },
    lazy: async () => ({
      Component: (await import('./onboarding/business.tsx')).BusinessPage,
    }),
  },
  {
    path: 'application/brand',
    handle: { title: 'Brand' },
    lazy: async () => ({ Component: (await import('./onboarding/brand.tsx')).BrandPage }),
  },
  {
    path: 'application/gst',
    handle: { title: 'GST' },
    lazy: async () => ({ Component: (await import('./onboarding/gst.tsx')).GstPage }),
  },
  {
    path: 'application/contacts',
    handle: { title: 'Contacts for customers' },
    lazy: async () => ({ Component: (await import('./onboarding/contacts.tsx')).ContactsPage }),
  },
  {
    path: 'application/agreement',
    handle: { title: 'Agreement' },
    lazy: async () => ({ Component: (await import('./onboarding/agreement.tsx')).AgreementPage }),
  },
  {
    path: 'application/review',
    handle: { title: 'Your application' },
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
        handle: { title: 'One more state' },
        lazy: async () => ({ Component: (await import('./store/state.tsx')).StatePage }),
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
        path: DATA_NOTICE_PATH,
        handle: { title: 'Data notice' },
        lazy: async () => ({ Component: (await import('./data-notice.tsx')).DataNotice }),
      },
    ],
  });
}
