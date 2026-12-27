import { createApiClient } from '@beautinique/frontend-api-client';
import type { ShellEvents } from '@beautinique/frontend-app-shell';
import { DELIVERY_ROUTES } from '@beautinique/frontend-areas';
import {
  STAFF_AUTH_ROUTES,
  STAFF_REFRESH_ROUTE,
  type SessionEvents,
} from '@beautinique/frontend-auth-ui';
import {
  auditRoutes,
  gatewayRoutes,
  identityRoutes,
  logisticsRoutes,
  logsRoutes,
  notifyRoutes,
} from '@beautinique/shared-contracts';

import { APP } from './app.ts';

/**
 * Every route Master calls: the staff sign-in and session, the app's own errors (SR-099), the ops
 * page, the two alert boxes, this device's alerts (D-508) and the other devices' (D-535), the Ops
 * page's "Last 7 days" (D-526),
 * the Audit page's three lists (D-517),
 * the Access page's allowlist, kill switches and end of every other session (D-521), the
 * Settings page (D-522), the Locations page's location master and its import (D-528), and the
 * Areas page's states, their switches and the staff list (D-529) and its delivery settings (D-538),
 * and the Staff page's people, their roles in places and their invites (D-545), and the roles that
 * Master makes (D-546).
 */
export const MASTER_ROUTES = Object.freeze({
  ...STAFF_AUTH_ROUTES,
  clientErrors: logsRoutes.clientErrors,
  opsStatus: gatewayRoutes.opsStatus,
  retryDeadLetter: gatewayRoutes.retryDeadLetter,
  retryFailedTimer: gatewayRoutes.retryFailedTimer,
  recordBackup: gatewayRoutes.recordBackup,
  opsInbox: notifyRoutes.opsInbox.list,
  opsUnread: notifyRoutes.opsInbox.unreadCount,
  opsRead: notifyRoutes.opsInbox.markRead,
  securityInbox: notifyRoutes.securityInbox.list,
  securityUnread: notifyRoutes.securityInbox.unreadCount,
  securityRead: notifyRoutes.securityInbox.markRead,
  alertDevice: notifyRoutes.alertDevice.get,
  alertDeviceOn: notifyRoutes.alertDevice.subscribe,
  alertDeviceTest: notifyRoutes.alertDevice.test,
  alertDeviceOff: notifyRoutes.alertDevice.unsubscribe,
  otherAlertDevices: notifyRoutes.alertDevice.others,
  removeAlertDevice: notifyRoutes.alertDevice.remove,
  alertDays: notifyRoutes.alertDays,
  auditEntries: auditRoutes.entries,
  securityEvents: auditRoutes.securityEvents,
  requestLogs: auditRoutes.requestLogs,
  allowlist: identityRoutes.allowlist.list,
  allowlistAdd: identityRoutes.allowlist.add,
  allowlistRemove: identityRoutes.allowlist.remove,
  endAllSessions: identityRoutes.sessions.endAll,
  staff: identityRoutes.staff.list,
  roleGive: identityRoutes.staff.giveRole,
  roleChange: identityRoutes.staff.changeRole,
  roleRemove: identityRoutes.staff.removeRole,
  authenticatorReset: identityRoutes.authenticator.reset,
  invites: identityRoutes.invites.list,
  inviteCreate: identityRoutes.invites.create,
  inviteSendAgain: identityRoutes.invites.sendAgain,
  inviteCancel: identityRoutes.invites.cancel,
  subRoles: identityRoutes.subRoles.list,
  subRoleCreate: identityRoutes.subRoles.create,
  subRoleChange: identityRoutes.subRoles.change,
  subRoleRemove: identityRoutes.subRoles.remove,
  killSwitches: gatewayRoutes.killSwitches,
  setKillSwitch: gatewayRoutes.setKillSwitch,
  settings: gatewayRoutes.settings,
  setSetting: gatewayRoutes.setSetting,
  location: logisticsRoutes.location,
  locationImports: logisticsRoutes.imports,
  locationImport: logisticsRoutes.importGet,
  locationImportCreate: logisticsRoutes.importCreate,
  locationImportPart: logisticsRoutes.importPart,
  locationImportCheck: logisticsRoutes.importCheck,
  locationImportApply: logisticsRoutes.importApply,
  ...DELIVERY_ROUTES,
  areaStateSwitch: logisticsRoutes.stateSwitch,
  staffPlan: logisticsRoutes.staffPlan,
  staffPlanChange: logisticsRoutes.staffPlanChange,
  waitlist: logisticsRoutes.waitlist,
  waitlistDistrict: logisticsRoutes.waitlistDistrict,
});

export interface MasterClientOptions {
  appVersion: string;
  /** The session's store: a refresh that fails ends the session in every tab. */
  sessionEvents: SessionEvents;
  /** The shell's store: a 426 (an old app) and a sleeping server. */
  shellEvents: ShellEvents;
  /** Where `/api` is. @default the app's own origin (Vercel's rewrite, Vite's proxy) */
  baseUrl?: string;
}

/** Master's API client: on the app's own origin, whose `/api` goes to the gateway (D-480). */
export function createMasterClient({
  appVersion,
  sessionEvents,
  shellEvents,
  baseUrl,
}: MasterClientOptions) {
  return createApiClient({
    app: APP,
    appVersion,
    routes: MASTER_ROUTES,
    refreshRoute: STAFF_REFRESH_ROUTE,
    onSessionEnd: sessionEvents.sessionEnded,
    onAppOutdated: shellEvents.appOutdated,
    onServerAsleep: shellEvents.serverAsleep,
    ...(baseUrl === undefined ? {} : { baseUrl }),
  });
}

export type MasterClient = ReturnType<typeof createMasterClient>;
