import type { ApiClient } from '@beautinique/frontend-api-client';
import { logisticsRoutes } from '@beautinique/shared-contracts';

/**
 * The routes these pages call: an app that shows them spreads them into its client. Choosing a
 * place, a sub-district with its switch, its pincodes and its delivery, and where a pincode is.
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
  deliverySubDistrict: logisticsRoutes.deliverySubDistrict,
});

/**
 * The save and the archive of a hub, for the app of a sub-district's Admin alone (D-529 rule 2,
 * D-537 rule 3, D-548).
 */
export const HUB_ROUTES = Object.freeze({
  hubSave: logisticsRoutes.hubSave,
  hubArchive: logisticsRoutes.hubArchive,
});

/** The read of a district's delivery settings, for the app with a page of a district (D-538). */
export const DISTRICT_DELIVERY_ROUTES = Object.freeze({
  deliveryDistrict: logisticsRoutes.deliveryDistrict,
});

/**
 * What `DeliveryTab` calls: the delivery settings of every level, their changes, and the places to
 * choose from. For the app that changes them alone (D-538 rule 5).
 */
export const DELIVERY_ROUTES = Object.freeze({
  areaStates: logisticsRoutes.states,
  areaState: logisticsRoutes.stateGet,
  areaDistrict: logisticsRoutes.districtGet,
  deliveryIndia: logisticsRoutes.deliveryIndia,
  deliveryIndiaChange: logisticsRoutes.deliveryIndiaChange,
  deliveryState: logisticsRoutes.deliveryState,
  deliveryStateChange: logisticsRoutes.deliveryStateChange,
  deliveryDistrict: logisticsRoutes.deliveryDistrict,
  deliveryDistrictChange: logisticsRoutes.deliveryDistrictChange,
  deliverySubDistrict: logisticsRoutes.deliverySubDistrict,
  deliverySubDistrictChange: logisticsRoutes.deliverySubDistrictChange,
});

/** The client of the app with `DeliveryTab`. */
export type DeliveryClient = ApiClient<typeof DELIVERY_ROUTES>;

/**
 * The client of an app with these pages; with `HUB_ROUTES` in it a hub can be set up, edited and
 * archived, and with `deliveryDistrict` a refresh reads a district's delivery again too.
 */
export type AreasClient = ApiClient<typeof AREA_ROUTES> &
  Partial<ApiClient<typeof HUB_ROUTES>> &
  Partial<ApiClient<typeof DISTRICT_DELIVERY_ROUTES>>;
