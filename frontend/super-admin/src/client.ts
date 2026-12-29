import { AREA_ROUTES, DISTRICT_DELIVERY_ROUTES } from '@beautinique/frontend-areas';
import {
  DASHBOARD_APP_ROUTES,
  createDashboardClient,
  type DashboardClientParts,
} from '@beautinique/frontend-auth-ui';
import { INBOX_ROUTES } from '@beautinique/frontend-inbox';
import { STAFF_ROUTES } from '@beautinique/frontend-staff';
import { identityRoutes, logisticsRoutes } from '@beautinique/shared-contracts';

import { APP } from './app.ts';

/**
 * Every route Super Admin calls: the staff sign-in and session, the app's own errors (SR-099), the
 * pages of the areas (D-537), a district's switch, main warehouse and delivery settings, which it
 * only reads (D-538 rule 1), a state's legal checklist (D-541 rule 8), the Staff page and who
 * answers for the places of a state and of a district (D-547), and the person's own inbox (D-549).
 * A hub's save is not here: its Admin keeps the hub's record, and the service refuses it to this
 * app (D-529 rule 2).
 */
export const SUPER_ADMIN_ROUTES = Object.freeze({
  ...DASHBOARD_APP_ROUTES,
  ...AREA_ROUTES,
  ...DISTRICT_DELIVERY_ROUTES,
  ...STAFF_ROUTES,
  ...INBOX_ROUTES,
  stateStaff: identityRoutes.staff.ofState,
  districtStaff: identityRoutes.staff.ofDistrict,
  districtSwitch: logisticsRoutes.districtSwitch,
  warehouseSave: logisticsRoutes.warehouseSave,
  warehouseArchive: logisticsRoutes.warehouseArchive,
  legal: logisticsRoutes.legal,
  legalAdd: logisticsRoutes.legalAdd,
  legalChange: logisticsRoutes.legalChange,
  legalRemove: logisticsRoutes.legalRemove,
});

/** Super Admin's API client. */
export const createSuperAdminClient = (parts: DashboardClientParts) =>
  createDashboardClient({ app: APP, routes: SUPER_ADMIN_ROUTES, ...parts });

export type SuperAdminClient = ReturnType<typeof createSuperAdminClient>;
