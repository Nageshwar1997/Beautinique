import {
  DASHBOARD_APP_ROUTES,
  createDashboardClient,
  type DashboardClientParts,
} from '@beautinique/frontend-auth-ui';

import { APP } from './app.ts';

/**
 * Every route Support Desk calls: the staff sign-in and session and the app's own errors (SR-099).
 * Each phase adds the routes of its own pages (21-app-support-desk ST-2 on).
 */
export const SUPPORT_DESK_ROUTES = Object.freeze({ ...DASHBOARD_APP_ROUTES });

/** Support Desk's API client. */
export const createSupportDeskClient = (parts: DashboardClientParts) =>
  createDashboardClient({ app: APP, routes: SUPPORT_DESK_ROUTES, ...parts });
