import type { ApiClient } from '@beautinique/frontend-api-client';
import { AREA_ROUTES, HUB_ROUTES } from '@beautinique/frontend-areas';
import { DASHBOARD_APP_ROUTES } from '@beautinique/frontend-auth-ui';
import { INBOX_ROUTES } from '@beautinique/frontend-inbox';
import { SELLERS_ANSWER_ROUTES, SELLERS_READ_ROUTES } from '@beautinique/frontend-sellers';

/**
 * Every route Admin calls: the staff sign-in and session, the app's own errors (SR-099), the
 * sub-districts' pages (D-534), the save of a hub, which is this app's alone (D-537 rule 3), the
 * person's own inbox (D-549), and the sellers' applications with their answers (D-553).
 */
export const ADMIN_ROUTES = Object.freeze({
  ...DASHBOARD_APP_ROUTES,
  ...AREA_ROUTES,
  ...HUB_ROUTES,
  ...INBOX_ROUTES,
  ...SELLERS_READ_ROUTES,
  ...SELLERS_ANSWER_ROUTES,
});

/** The app's one client with the routes of its pages, which come with them (DS-10.9, D-506). */
export type AdminClient = ApiClient<typeof ADMIN_ROUTES>;
