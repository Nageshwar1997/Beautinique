import type { ApiClient } from '@beautinique/frontend-api-client';
import { identityRoutes, logisticsRoutes } from '@beautinique/shared-contracts';

/**
 * The routes that the Staff page calls: an app that shows it spreads them into its client. The
 * people, their roles in places and the invites, as far as the person's own area goes (D-547 rule
 * 1), and the places to choose from.
 */
export const STAFF_ROUTES = Object.freeze({
  staff: identityRoutes.staff.list,
  givenRoles: identityRoutes.staff.roles,
  roleGive: identityRoutes.staff.giveRole,
  roleChange: identityRoutes.staff.changeRole,
  roleRemove: identityRoutes.staff.removeRole,
  invites: identityRoutes.invites.list,
  inviteCreate: identityRoutes.invites.create,
  inviteSendAgain: identityRoutes.invites.sendAgain,
  inviteCancel: identityRoutes.invites.cancel,
  myAreas: logisticsRoutes.mine,
  areaStates: logisticsRoutes.states,
  areaState: logisticsRoutes.stateGet,
  areaDistrict: logisticsRoutes.districtGet,
});

/** The client of an app with the Staff page. */
export type StaffClient = ApiClient<typeof STAFF_ROUTES>;
