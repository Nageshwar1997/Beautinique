import { definePermission, defineRoute } from '@beautinique/shared-contracts';
import { strictObject, string, undefined as nothing } from 'zod';

// The playground's own routes: a read and an order with a key, both behind a session, and the
// refresh. The fake server of `fake-server.ts` answers them as each scenario says.

const demoRead = definePermission({
  name: 'catalog.demo.read',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: true,
});

const demoPlace = definePermission({
  name: 'commerce.demo.place',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: true,
});

const answer = strictObject({ value: string('value is required.') }, 'The answer has value only.');

export const readDemo = defineRoute({
  id: 'catalog.demo.read',
  method: 'GET',
  path: '/api/v1/catalog/demo/:scenario',
  summary: 'A read that answers as its scenario says',
  apps: ['customer'],
  permission: demoRead,
  rateLimit: 'read',
  params: { scenario: string('scenario is required.') },
  query: { run: string('run is required.') },
  response: answer,
});

export const placeDemo = defineRoute({
  id: 'commerce.demo.place',
  method: 'POST',
  path: '/api/v1/commerce/demo/:scenario',
  summary: 'An order with an idempotency key that answers as its scenario says',
  apps: ['customer'],
  permission: demoPlace,
  rateLimit: 'place-order',
  idempotency: 'required',
  params: { scenario: string('scenario is required.') },
  query: { run: string('run is required.') },
  body: { note: string('note is required.') },
  response: answer,
  status: 201,
});

export const refreshDemo = defineRoute({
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
