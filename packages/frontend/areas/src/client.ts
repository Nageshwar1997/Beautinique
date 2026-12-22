import type { ApiClient } from '@beautinique/frontend-api-client';
import { logisticsRoutes } from '@beautinique/shared-contracts';

/**
 * The routes these pages call: an app that shows them spreads them into its client. Choosing a
 * place, a sub-district with its switch, its pincodes, and where a pincode is.
 */
export const AREA_ROUTES = Object.freeze({
  myAreas: logisticsRoutes.mine,
  areaStates: logisticsRoutes.states,
  areaState: logisticsRoutes.stateGet,
  areaDistrict: logisticsRoutes.districtGet,
  area: logisticsRoutes.subDistrictGet,
  areaSwitch: logisticsRoutes.subDistrictSwitch,
  areaPincodes: logisticsRoutes.subDistrictPincodes,
  areaUnmapped: logisticsRoutes.unmappedPincodes,
  pincodePlaces: logisticsRoutes.pincodePlaces,
  pincodeLook: logisticsRoutes.pincodeLook,
  pincodeLookAgain: logisticsRoutes.pincodeLookAgain,
  pincodePrimary: logisticsRoutes.pincodePrimary,
  pincodeOverride: logisticsRoutes.pincodeOverride,
});

/** The save of a hub, for the app of a sub-district's Admin alone (D-529 rule 2, D-537 rule 3). */
export const HUB_ROUTES = Object.freeze({ hubSave: logisticsRoutes.hubSave });

/** The client of an app with these pages; with `hubSave` in it, a hub can be set up and edited. */
export type AreasClient = ApiClient<typeof AREA_ROUTES> & Partial<ApiClient<typeof HUB_ROUTES>>;
