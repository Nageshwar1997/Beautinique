import type { ApiClient } from '@beautinique/frontend-api-client';
import { DELIVERY_ROUTES } from '@beautinique/frontend-areas';
import { DASHBOARD_APP_ROUTES } from '@beautinique/frontend-auth-ui';
import { SELLERS_READ_ROUTES } from '@beautinique/frontend-sellers';
import { STAFF_ROUTES } from '@beautinique/frontend-staff';
import {
  auditRoutes,
  gatewayRoutes,
  identityRoutes,
  logisticsRoutes,
  notifyRoutes,
} from '@beautinique/shared-contracts';

/**
 * Every route Master calls: the staff sign-in and session, the app's own errors (SR-099), the ops
 * page, the two alert boxes, this device's alerts (D-508) and the other devices' (D-535), the Ops
 * page's "Last 7 days" (D-526),
 * the Audit page's three lists (D-517),
 * the Access page's allowlist, kill switches and end of every other session (D-521), the
 * Settings page (D-522), the Locations page's location master and its import (D-528), and the
 * Areas page's states, their switches and the staff list (D-529) and its delivery settings (D-538),
 * and the Staff page's people, their roles in places and their invites (D-545), and the roles that
 * Master makes (D-546), and the sellers' applications, to read only (D-553 rule 4).
 */
export const MASTER_ROUTES = Object.freeze({
  ...DASHBOARD_APP_ROUTES,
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
  ...STAFF_ROUTES,
  authenticatorReset: identityRoutes.authenticator.reset,
  sellers: identityRoutes.sellers.list,
  ...SELLERS_READ_ROUTES,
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

/** The app's one client with the routes of its pages, which come with them (DS-10.9, D-506). */
export type MasterClient = ApiClient<typeof MASTER_ROUTES>;
