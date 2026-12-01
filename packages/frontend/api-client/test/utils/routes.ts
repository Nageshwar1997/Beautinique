import { definePermission, defineRoute } from '@beautinique/shared-contracts';
import { number, strictObject, string, undefined as nothing } from 'zod';

// Routes shaped like the real ones will be, to test the client against.

const orderRead = definePermission({
  name: 'commerce.order.read',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: true,
});

const orderPlace = definePermission({
  name: 'commerce.order.place',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: true,
});

const order = strictObject(
  { orderId: string('orderId is required.'), status: string('status is required.') },
  'An order has orderId and status only.',
);

export const getOrder = defineRoute({
  id: 'commerce.order.get',
  method: 'GET',
  path: '/api/v1/commerce/orders/:orderId',
  summary: 'Read an order',
  apps: ['customer'],
  permission: orderRead,
  rateLimit: 'read',
  params: { orderId: string('orderId is required.') },
  response: order,
});

export const myOrders = defineRoute({
  id: 'commerce.order.mine',
  method: 'GET',
  path: '/api/v1/commerce/orders',
  summary: 'My orders',
  apps: ['customer'],
  permission: orderRead,
  rateLimit: 'read',
  query: { limit: number('limit must be a number.').int('limit must be whole.').optional() },
  response: strictObject({ count: number('count is required.') }, 'The answer has count only.'),
});

export const placeOrder = defineRoute({
  id: 'commerce.order.place',
  method: 'POST',
  path: '/api/v1/commerce/orders',
  summary: 'Place an order',
  apps: ['customer'],
  permission: orderPlace,
  rateLimit: 'place-order',
  idempotency: 'required',
  body: { addressId: string('addressId is required.') },
  response: order,
  status: 201,
});

export const cancelOrder = defineRoute({
  id: 'commerce.order.cancel',
  method: 'POST',
  path: '/api/v1/commerce/orders/:orderId/cancel',
  summary: 'Cancel an order',
  apps: ['customer'],
  permission: orderPlace,
  rateLimit: 'write',
  params: { orderId: string('orderId is required.') },
  response: nothing(),
  status: 204,
});

export const catalogHome = defineRoute({
  id: 'catalog.home.get',
  method: 'GET',
  path: '/api/v1/catalog/home',
  summary: 'The home page',
  apps: ['customer'],
  permission: 'public',
  rateLimit: 'search-public',
  response: strictObject({ title: string('title is required.') }, 'The answer has title only.'),
});

export const refreshSession = defineRoute({
  id: 'identity.session.refresh',
  method: 'POST',
  path: '/api/v1/identity/sessions/refresh',
  summary: 'A new access token for the refresh cookie',
  apps: ['customer'],
  permission: 'public',
  rateLimit: 'sign-in',
  response: nothing(),
  status: 204,
});

export const ROUTES = { getOrder, myOrders, placeOrder, cancelOrder, catalogHome } as const;
