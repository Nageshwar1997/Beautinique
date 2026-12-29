import {
  DASHBOARD_APP_ROUTES,
  SIGN_UP_ROUTES,
  createDashboardClient,
  type DashboardClientParts,
} from '@beautinique/frontend-auth-ui';

import { APP } from './app.ts';

/**
 * Every route Seller calls: the sign-in and session, the sign-up (D-551) and the app's own errors
 * (SR-099). Each phase adds the routes of its own pages (17-app-seller ST-2 on).
 */
export const SELLER_ROUTES = Object.freeze({ ...DASHBOARD_APP_ROUTES, ...SIGN_UP_ROUTES });

/** Seller's API client. */
export const createSellerClient = (parts: DashboardClientParts) =>
  createDashboardClient({ app: APP, routes: SELLER_ROUTES, ...parts });

export type SellerClient = ReturnType<typeof createSellerClient>;
