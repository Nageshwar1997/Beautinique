import { describe, expect, it } from 'vitest';
import { string, strictObject, undefined as nothing } from 'zod';

import { defineRoute, pathParamNames, type AnyRoute } from '../src/index.ts';
import {
  approvePayoutBatch,
  catalogHome,
  getOrder,
  myOrders,
  orderPlace,
  orderRead,
  payoutApprove,
  placeOrder,
} from './utils/sample-contracts.ts';

// A right route to start from; each test changes one thing and expects the refusal.
const base = {
  id: 'commerce.order.get',
  method: 'GET',
  path: '/api/v1/commerce/orders/:orderId',
  summary: 'Read an order',
  apps: ['customer'],
  permission: orderRead,
  rateLimit: 'read',
  params: { orderId: string('orderId is required.') },
  response: strictObject(
    { orderId: string('orderId is required.') },
    'The answer has orderId only.',
  ),
};

function refused(change: Record<string, unknown>): string {
  try {
    defineRoute({ ...base, ...change } as never);
  } catch (error) {
    return error instanceof RangeError ? error.message : 'not a RangeError';
  }
  return 'accepted';
}

describe('defineRoute: what a route is', () => {
  it('CR-12: keeps the whole contract in one place, with the service taken from the id', () => {
    expect(getOrder).toMatchObject({
      id: 'commerce.order.get',
      service: 'commerce',
      method: 'GET',
      path: '/api/v1/commerce/orders/:orderId',
      apps: ['customer', 'seller'],
      rateLimit: 'read',
      idempotency: 'none',
      status: 200,
      stepUp: false,
      cache: undefined,
      errors: {},
    });
    expect(getOrder.permission).toBe(orderRead);
    expect(getOrder.body).toBeUndefined();
    expect(Object.isFrozen(getOrder)).toBe(true);
    // Most routes: their owner checks nothing more than the route's own permission.
    expect(getOrder.ownerChecks).toEqual([]);
    expect(Object.isFrozen(getOrder.ownerChecks)).toBe(true);
  });

  it('D-522: keeps the permissions its owner checks after its own, as a list of its own', () => {
    const checks = [orderPlace, payoutApprove];
    const route = defineRoute({ ...base, ownerChecks: checks } as never) as AnyRoute;
    expect(route.ownerChecks).toEqual(checks);
    expect(route.ownerChecks).not.toBe(checks);
    expect(Object.isFrozen(route.ownerChecks)).toBe(true);
  });

  it("SR-032: the step-up is the permission's, and a public route has none", () => {
    expect(approvePayoutBatch.stepUp).toBe(true);
    expect(placeOrder.stepUp).toBe(false);
    expect(catalogHome.stepUp).toBe(false);
    expect(catalogHome.permission).toBe('public');
  });

  it('SR-036: an unknown field in the params, the query or the body is refused', () => {
    expect(
      placeOrder.body.safeParse({ addressId: 'a', items: [{ variantId: 'v', quantity: 1 }] })
        .success,
    ).toBe(true);
    const withRole = { addressId: 'a', items: [{ variantId: 'v', quantity: 1 }], role: 'admin' };
    expect(placeOrder.body.safeParse(withRole).success).toBe(false);
    expect(getOrder.params.safeParse({ orderId: '1', extra: 1 }).success).toBe(false);
  });

  it('CR-12: a 204 route takes a response that has no body', () => {
    expect(approvePayoutBatch.status).toBe(204);
    expect(approvePayoutBatch.response.safeParse(undefined).success).toBe(true);
  });

  it('CR-12: a public GET can have a cache', () => {
    expect(catalogHome.cache).toEqual({ maxAgeSeconds: 60 });
  });
});

describe('defineRoute: what it refuses', () => {
  it('CR-12: an id or a path that does not follow the form, or a path of another service', () => {
    expect(refused({ id: 'order.get' })).toContain('<service>.<resource>.<action>');
    expect(refused({ id: 'shop.order.get' })).toContain('<service>.<resource>.<action>');
    expect(refused({ path: '/orders/:orderId' })).toContain('not /api/v1/commerce/');
    expect(refused({ path: '/api/v1/commerce/Orders/:orderId' })).toContain('lowercase');
    expect(refused({ path: '/api/v1/catalog/orders/:orderId' })).toContain('not /api/v1/commerce/');
    expect(refused({ path: '/api/v1/commerce' })).toContain('not /api/v1/commerce/');
  });

  it('CR-12: the :name parts of the path and the params must be the same', () => {
    expect(refused({ params: undefined })).toContain('(orderId) and the params ()');
    expect(
      refused({
        params: { orderId: string('orderId is required.'), extra: string('extra is required.') },
      }),
    ).toContain('(orderId) and the params (extra, orderId)');
    expect(refused({ params: { id: string('id is required.') } })).toContain(
      '(orderId) and the params (id)',
    );
  });

  it('CR-12: an app named twice', () => {
    expect(refused({ apps: ['customer', 'customer'] })).toContain('names an app twice');
  });

  it('D-522: an owner check on a public route, or one named twice', () => {
    const publicGet = {
      id: 'catalog.home.get',
      path: '/api/v1/catalog/home',
      permission: 'public',
      params: undefined,
    };
    expect(refused({ ...publicGet, ownerChecks: [orderRead] })).toContain(
      'is public, so its owner checks no permission',
    );
    expect(refused({ ...publicGet, ownerChecks: [] })).toBe('accepted');
    expect(refused({ ownerChecks: [orderRead, orderRead] })).toContain(
      'names an owner check twice',
    );
    expect(refused({ ownerChecks: [orderRead] })).toBe('accepted');
  });

  it('SR-045, CR-12: a GET with a body or with an idempotency key', () => {
    expect(refused({ body: { note: string('note is required.') } })).toContain('GET with a body');
    expect(refused({ idempotency: 'required' })).toContain('GET with an idempotency key');
    expect(refused({ idempotency: 'none' })).toBe('accepted');
  });

  it('CR-12: a cache only on a public GET, for a whole number of seconds from 1', () => {
    expect(refused({ cache: { maxAgeSeconds: 60 } })).toContain('only a public GET');
    const publicGet = {
      id: 'catalog.home.get',
      path: '/api/v1/catalog/home',
      permission: 'public',
      params: undefined,
    };
    expect(refused({ ...publicGet, cache: { maxAgeSeconds: 60 } })).toBe('accepted');
    expect(refused({ ...publicGet, cache: { maxAgeSeconds: 0 } })).toContain('from 1');
    expect(refused({ ...publicGet, cache: { maxAgeSeconds: 1.5 } })).toContain('from 1');
    expect(refused({ ...publicGet, method: 'POST', cache: { maxAgeSeconds: 60 } })).toContain(
      'only a public GET',
    );
  });

  it('CR-12: a 204 whose response needs a body', () => {
    expect(refused({ status: 204 })).toContain('answers 204');
    expect(refused({ status: 204, response: nothing('The answer has no body.') })).toBe('accepted');
  });
});

describe('defineRoute: the messages of the parts of a request', () => {
  const messages = (
    schema: { safeParse(value: unknown): { error?: { issues: { message: string }[] } } },
    value: unknown,
  ) => schema.safeParse(value).error?.issues.map((issue) => issue.message);

  it('SR-036: a field that the route does not name is refused, and the message says the route and what it takes', () => {
    expect(messages(getOrder.params, { orderId: '1', extra: 1 })).toEqual([
      'The path of commerce.order.get takes only orderId.',
    ]);
    expect(
      messages(placeOrder.body, {
        addressId: 'a',
        items: [{ variantId: 'v', quantity: 1 }],
        role: 'admin',
      }),
    ).toEqual(['The body of commerce.order.place takes only addressId, items.']);
  });

  it('SR-036: the query says it too, and a field of the route says its own message', () => {
    expect(messages(myOrders.query, { page: 2 })).toEqual([
      'The query of commerce.order.mine takes only cursor, limit.',
    ]);
    expect(messages(myOrders.query, { limit: 0 })).toEqual(['limit must be at least 1.']);
    expect(messages(getOrder.params, {})).toEqual(['orderId is required.']);
  });

  it('SR-036: a part with no field says that it takes nothing', () => {
    const route = defineRoute({
      id: 'catalog.home.refresh',
      method: 'POST',
      path: '/api/v1/catalog/refresh',
      summary: 'Refresh the home page',
      apps: ['master'],
      permission: orderRead,
      rateLimit: 'write',
      params: {},
      query: {},
      body: {},
      response: nothing('The answer has no body.'),
      status: 204,
    });

    expect(messages(route.params, { x: 1 })).toEqual([
      'The path of catalog.home.refresh takes nothing.',
    ]);
    expect(messages(route.query, { x: 1 })).toEqual([
      'The query of catalog.home.refresh takes nothing.',
    ]);
    expect(messages(route.body, { x: 1 })).toEqual([
      'The body of catalog.home.refresh takes nothing.',
    ]);
    expect(route.body.safeParse({}).success).toBe(true);
  });
});

describe('pathParamNames', () => {
  it('CR-12: gives the :name parts in order', () => {
    expect(pathParamNames('/api/v1/commerce/orders/:orderId/lines/:lineId')).toEqual([
      'orderId',
      'lineId',
    ]);
    expect(pathParamNames('/api/v1/commerce/orders')).toEqual([]);
  });
});

describe('defineRoute: the edges (RULES RT-22)', () => {
  const twoParts = '/api/v1/commerce/orders/:orderId/lines/:lineId';

  it('CR-12: path parts in any order match the same params', () => {
    expect(
      refused({
        path: twoParts,
        params: {
          orderId: string('orderId is required.'),
          lineId: string('lineId is required.'),
        },
      }),
    ).toBe('accepted');
  });

  it('CR-12: the message names every part and every param, in order', () => {
    expect(refused({ path: twoParts })).toContain(
      'has the path parts (lineId, orderId) and the params (orderId), which are not the same',
    );
  });

  it('CR-12: a cache of one second is the shortest there is', () => {
    expect(
      refused({
        id: 'catalog.home.get',
        path: '/api/v1/catalog/home',
        permission: 'public',
        params: undefined,
        cache: { maxAgeSeconds: 1 },
      }),
    ).toBe('accepted');
  });
});
