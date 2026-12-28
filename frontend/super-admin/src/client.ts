import { createApiClient } from '@beautinique/frontend-api-client';
import type { ShellEvents } from '@beautinique/frontend-app-shell';
import { AREA_ROUTES, DISTRICT_DELIVERY_ROUTES } from '@beautinique/frontend-areas';
import {
  STAFF_AUTH_ROUTES,
  STAFF_REFRESH_ROUTE,
  type SessionEvents,
} from '@beautinique/frontend-auth-ui';
import { INBOX_ROUTES } from '@beautinique/frontend-inbox';
import { STAFF_ROUTES } from '@beautinique/frontend-staff';
import { identityRoutes, logisticsRoutes, logsRoutes } from '@beautinique/shared-contracts';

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
  ...STAFF_AUTH_ROUTES,
  ...AREA_ROUTES,
  ...DISTRICT_DELIVERY_ROUTES,
  ...STAFF_ROUTES,
  ...INBOX_ROUTES,
  stateStaff: identityRoutes.staff.ofState,
  districtStaff: identityRoutes.staff.ofDistrict,
  clientErrors: logsRoutes.clientErrors,
  districtSwitch: logisticsRoutes.districtSwitch,
  warehouseSave: logisticsRoutes.warehouseSave,
  warehouseArchive: logisticsRoutes.warehouseArchive,
  legal: logisticsRoutes.legal,
  legalAdd: logisticsRoutes.legalAdd,
  legalChange: logisticsRoutes.legalChange,
  legalRemove: logisticsRoutes.legalRemove,
});

export interface SuperAdminClientOptions {
  appVersion: string;
  /** The session's store: a refresh that fails ends the session in every tab. */
  sessionEvents: SessionEvents;
  /** The shell's store: a 426 (an old app) and a sleeping server. */
  shellEvents: ShellEvents;
  /** Where `/api` is. @default the app's own origin (Vercel's rewrite, Vite's proxy) */
  baseUrl?: string;
}

/** Super Admin's API client: on the app's own origin, whose `/api` goes to the gateway (D-480). */
export function createSuperAdminClient({
  appVersion,
  sessionEvents,
  shellEvents,
  baseUrl,
}: SuperAdminClientOptions) {
  return createApiClient({
    app: APP,
    appVersion,
    routes: SUPER_ADMIN_ROUTES,
    refreshRoute: STAFF_REFRESH_ROUTE,
    onSessionEnd: sessionEvents.sessionEnded,
    onAppOutdated: shellEvents.appOutdated,
    onServerAsleep: shellEvents.serverAsleep,
    ...(baseUrl === undefined ? {} : { baseUrl }),
  });
}

export type SuperAdminClient = ReturnType<typeof createSuperAdminClient>;
