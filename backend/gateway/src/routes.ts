import {
  AUDIT_ROUTES,
  IDENTITY_ROUTES,
  LOGS_ROUTES,
  NOTIFY_ROUTES,
  type AnyRoute,
} from '@beautinique/shared-contracts';

/**
 * Every route of the contracts, which the gateway's manifest is made of (SR-032, D-492): a route
 * that is not here cannot be reached. A service's contract joins it with the service.
 */
export const CONTRACT_ROUTES: readonly AnyRoute[] = Object.freeze([
  ...AUDIT_ROUTES,
  ...IDENTITY_ROUTES,
  ...LOGS_ROUTES,
  ...NOTIFY_ROUTES,
]);
