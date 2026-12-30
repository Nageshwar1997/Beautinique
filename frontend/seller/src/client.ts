import {
  DASHBOARD_APP_ROUTES,
  SIGN_UP_ROUTES,
  createDashboardClient,
  type DashboardClientParts,
} from '@beautinique/frontend-auth-ui';
import { catalogRoutes, identityRoutes } from '@beautinique/shared-contracts';

import { APP } from './app.ts';

/** The application to sell (D-552): its forms, its documents, and what the seller agrees to. */
export const ONBOARDING_ROUTES = Object.freeze({
  application: catalogRoutes.application,
  applicationOptions: catalogRoutes.applicationOptions,
  applicationStart: catalogRoutes.applicationStart,
  applicationBusiness: catalogRoutes.applicationBusiness,
  applicationBrand: catalogRoutes.applicationBrand,
  applicationGst: catalogRoutes.applicationGst,
  applicationContacts: catalogRoutes.applicationContacts,
  applicationSend: catalogRoutes.applicationSend,
  applicationTakeBack: catalogRoutes.applicationTakeBack,
  documentUpload: catalogRoutes.documentUpload,
  documentAdd: catalogRoutes.documentAdd,
  documentRemove: catalogRoutes.documentRemove,
  documentLink: catalogRoutes.documentLink,
  policy: identityRoutes.policies.get,
  policyAgree: identityRoutes.policies.agree,
  sellerNoticeAgree: identityRoutes.policies.sellerNotice,
});

/**
 * Every route Seller calls: the sign-in and session, the sign-up (D-551), the application to sell
 * (D-552) and the app's own errors (SR-099). Each phase adds the routes of its own pages.
 */
export const SELLER_ROUTES = Object.freeze({
  ...DASHBOARD_APP_ROUTES,
  ...SIGN_UP_ROUTES,
  ...ONBOARDING_ROUTES,
});

/** Seller's API client. */
export const createSellerClient = (parts: DashboardClientParts) =>
  createDashboardClient({ app: APP, routes: SELLER_ROUTES, ...parts });

export type SellerClient = ReturnType<typeof createSellerClient>;
