import type { App } from './constants/apps.ts';
import type { PermissionDefinition } from './permission.ts';
import type { AnyRoute } from './route.ts';
import { AUDIT_ROUTES } from './services/audit.ts';
import { CATALOG_ROUTES } from './services/catalog.ts';
import { GATEWAY_ROUTES } from './services/gateway.ts';
import { IDENTITY_ROUTES } from './services/identity.ts';
import { LOGISTICS_ROUTES } from './services/logistics.ts';
import { LOGS_ROUTES } from './services/logs.ts';
import { NOTIFY_ROUTES } from './services/notify.ts';

/**
 * Every route of the contracts (SR-032, D-492): the gateway's manifest is made of them, and a route
 * that is not here cannot be reached. A service's contract joins it with the service.
 */
export const CONTRACT_ROUTES: readonly AnyRoute[] = Object.freeze([
  ...AUDIT_ROUTES,
  ...CATALOG_ROUTES,
  ...GATEWAY_ROUTES,
  ...IDENTITY_ROUTES,
  ...LOGISTICS_ROUTES,
  ...LOGS_ROUTES,
  ...NOTIFY_ROUTES,
]);

/** A permission's name. */
export type PermissionName = PermissionDefinition['name'];

/**
 * The permissions that each app's routes ask for, and those their owner services check after them
 * (`ownerChecks`, D-522), each once in the order of the routes, made once from the routes (CR-40):
 * the session of an app gives only the account's permissions of its app (D-498). An app with only
 * public routes, or none, is not in the map.
 */
export function permissionsByApp(
  routes: readonly AnyRoute[],
): ReadonlyMap<App, readonly PermissionDefinition[]> {
  const byApp = new Map<App, Map<PermissionName, PermissionDefinition>>();
  for (const route of routes) {
    if (route.permission === 'public') continue;
    for (const app of route.apps) {
      let ofApp = byApp.get(app);
      if (ofApp === undefined) {
        ofApp = new Map();
        byApp.set(app, ofApp);
      }
      ofApp.set(route.permission.name, route.permission);
      for (const check of route.ownerChecks) ofApp.set(check.name, check);
    }
  }
  return new Map([...byApp].map(([app, ofApp]) => [app, Object.freeze([...ofApp.values()])]));
}
