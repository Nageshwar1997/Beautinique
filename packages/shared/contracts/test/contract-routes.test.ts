import { describe, expect, it } from 'vitest';

import {
  AUDIT_ROUTES,
  CATALOG_ROUTES,
  CONTRACT_ROUTES,
  defineRoute,
  GATEWAY_ROUTES,
  IDENTITY_ROUTES,
  identityPermissions,
  LOGISTICS_ROUTES,
  LOGS_ROUTES,
  NOTIFY_ROUTES,
  permissionsByApp,
  SETTINGS_CHANGE_PERMISSIONS,
  STAFF_APPS,
} from '../src/index.ts';
import {
  catalogHome,
  getOrder,
  myOrders,
  orderPlace,
  orderRead,
  payoutApprove,
  placeOrder,
} from './utils/sample-contracts.ts';

describe('every route of the contracts (SR-032, D-492)', () => {
  it('is each service’s routes, in order, each once, and cannot be changed', () => {
    expect(CONTRACT_ROUTES).toEqual([
      ...AUDIT_ROUTES,
      ...CATALOG_ROUTES,
      ...GATEWAY_ROUTES,
      ...IDENTITY_ROUTES,
      ...LOGISTICS_ROUTES,
      ...LOGS_ROUTES,
      ...NOTIFY_ROUTES,
    ]);
    const ids = CONTRACT_ROUTES.map((route) => route.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.isFrozen(CONTRACT_ROUTES)).toBe(true);
  });
});

describe('the permissions of each app’s routes (D-498)', () => {
  it('gives an app the permissions its routes ask for, each once, and none of a public route', () => {
    const byApp = permissionsByApp([placeOrder, getOrder, myOrders, catalogHome]);
    expect([...byApp.keys()]).toEqual(['customer', 'seller']);
    expect(byApp.get('customer')).toEqual([orderPlace, orderRead]);
    expect(byApp.get('seller')).toEqual([orderRead]);
    expect(Object.isFrozen(byApp.get('customer'))).toBe(true);
  });

  it('leaves out an app with only public routes, and gives nothing for no routes', () => {
    expect(permissionsByApp([catalogHome]).size).toBe(0);
    expect(permissionsByApp([]).size).toBe(0);
  });

  it('gives every app the session’s permission, and Master its allowlist', () => {
    const byApp = permissionsByApp(CONTRACT_ROUTES);
    for (const app of STAFF_APPS)
      expect(byApp.get(app), app).toContain(identityPermissions.sessionRead);
    expect(byApp.get('customer')).toContain(identityPermissions.sessionRead);
    expect(byApp.get('master')).toContain(identityPermissions.allowlistRead);
    expect(byApp.get('admin')).not.toContain(identityPermissions.allowlistRead);
    const names = byApp.get('master')?.map((permission) => permission.name) ?? [];
    expect(new Set(names).size).toBe(names.length);
  });

  it('D-522: gives the permissions an owner checks after the route’s own, each once', () => {
    const withChecks = defineRoute({
      id: 'commerce.order.check',
      method: 'GET',
      path: '/api/v1/commerce/orders/:orderId/check',
      summary: 'Check an order',
      apps: ['seller'],
      permission: orderRead,
      ownerChecks: [payoutApprove, orderRead],
      rateLimit: 'read',
      params: getOrder.params.shape,
      response: getOrder.response,
    });
    const byApp = permissionsByApp([withChecks, getOrder]);
    expect(byApp.get('seller')).toEqual([orderRead, payoutApprove]);
    expect(byApp.get('customer')).toEqual([orderRead]);
    // Master's session carries the services' own permissions of its settings.
    const master = permissionsByApp(CONTRACT_ROUTES).get('master') ?? [];
    for (const permission of Object.values(SETTINGS_CHANGE_PERMISSIONS)) {
      expect(master).toContain(permission);
    }
    expect(permissionsByApp(CONTRACT_ROUTES).get('admin') ?? []).not.toContain(
      SETTINGS_CHANGE_PERMISSIONS.identity,
    );
  });
});
