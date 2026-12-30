import { AREA_ROUTES, HUB_ROUTES } from '@beautinique/frontend-areas';
import {
  DASHBOARD_APP_ROUTES,
  createDashboardClient,
  type DashboardClientParts,
} from '@beautinique/frontend-auth-ui';
import { INBOX_ROUTES } from '@beautinique/frontend-inbox';

import { APP } from './app.ts';

/**
 * Every route Admin calls: the staff sign-in and session, the app's own errors (SR-099), the
 * sub-districts' pages (D-534), the save of a hub, which is this app's alone (D-537 rule 3), and
 * the person's own inbox (D-549).
 */
export const ADMIN_ROUTES = Object.freeze({
  ...DASHBOARD_APP_ROUTES,
  ...AREA_ROUTES,
  ...HUB_ROUTES,
  ...INBOX_ROUTES,
});

/** Admin's API client. */
export const createAdminClient = (parts: DashboardClientParts) =>
  createDashboardClient({ app: APP, routes: ADMIN_ROUTES, ...parts });

export type AdminClient = ReturnType<typeof createAdminClient>;
