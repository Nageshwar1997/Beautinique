# @beautinique/shared-contracts

Routes, events, permissions, error codes and settings keys in one place: the route manifest, the typed client base and the OpenAPI document are made from them.

## Install

```sh
npm install @beautinique/shared-contracts zod
```

`zod` (version 4) is a peer dependency, because the schemas of the contracts are part of your own types.

## Usage

A route is told once. Everything else (the gateway's manifest, the typed client, `openapi.json`) is made from it, so nothing can drift apart.

```ts
import { array, number, strictObject, string } from 'zod';
import {
  buildOpenApi,
  buildRouteManifest,
  createClient,
  definePermission,
  defineRoute,
  openApiJson,
} from '@beautinique/shared-contracts';

const orderPlace = definePermission({
  name: 'commerce.order.place',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: true,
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
  body: {
    addressId: string('addressId is required.'),
    items: array(
      strictObject(
        {
          variantId: string('variantId is required.'),
          quantity: number('quantity must be a number.')
            .int('quantity must be a whole number.')
            .min(1, 'quantity must be at least 1.'),
        },
        'An item has variantId and quantity only.',
      ),
      'items must be a list.',
    ).min(1, 'items must have at least 1 item.'),
  },
  response: strictObject(
    { orderId: string('orderId is required.') },
    'The answer has orderId only.',
  ),
  status: 201,
});

// The gateway lets through only what is in the manifest.
const manifest = buildRouteManifest([placeOrder]);

// The real spec of the API, made from the same routes.
const openapi = openApiJson(
  buildOpenApi([placeOrder], { title: 'Beautinique API', version: '1.0.0' }),
);

// An app: one function per route, typed from the contract.
const client = createClient({ placeOrder }, send);
const { orderId } = await client.placeOrder({ body }, { idempotencyKey });
```

## API

### Routes

- `defineRoute(route)`: the contract of a route (docs/ARCHITECTURE.md §5 rule 1): `id` (`<service>.<resource>.<action>`), `method`, `path` (`/api/v1/<service>/...`, with `:name` for a changing part), `summary`, `apps`, `permission` (a permission, or `'public'`), `rateLimit`, `idempotency` (`'required'` or `'none'`), `cache` (a public GET only), `params`, `query`, `body`, `response`, `status` (200 if not told) and `errors`.
  - `params`, `query` and `body` are given as the fields of an object, and the package makes them strict objects: a field that the contract does not name is refused (SR-036). The `params` must be exactly the `:name` parts of the path.
  - A route that is not `'public'` asks for a permission, so it is 401 without a session (SR-032). Its step-up is the permission's.
  - It throws a `RangeError` for a route that contradicts itself: an id or path that does not follow the form or is of another service, an app named twice, a GET with a body or an idempotency key, a cache that is not on a public GET, a 204 whose response needs a body.
- `buildRouteManifest(routes)`: what the gateway needs (SR-032, SR-035): per route the id, the apps, the permission name (`null` for a public route), the step-up, the rate limit class and whether it is fail-closed, the idempotency and the cache time. Sorted by path and method. Two routes with one id, or one method and one place in the path (whatever the `:name`), are refused.
- `createRouteMatcher(manifest)`: the lookup of the route of a real request, made once when the service boots (a trie of the path parts, one for each method). It gives `(method, pathname) => ManifestEntry | undefined`, and a request costs the parts of its path, not the number of routes. A written part (`/orders/mine`) wins over a `:name` part (`/orders/:orderId`) at the first place where two routes differ, and the `:name` is the way back when the written one ends without a route. Two routes of one method at one place are refused.
- `uncontractedRoutes(manifest, registered)`: the registered routes that have no contract. There should be none: a route without a contract stops the boot, or the CI (CR-12).
- `buildOpenApi(routes, info)` and `openApiJson(document)`: the OpenAPI 3.1 document (`openapi.json`) with the same routes in the same order, whatever order they were given in. The request is described by the input of the schemas and the answer by their output; the error answers are listed by status, with the codes of the route and the common ones its shape implies.

### The client

- `createClient(routes, transport)`: one function per route, with the input and the answer typed from the contract. A success is checked with the route's schema, without the fields it does not know: v1 only adds, so an open page still reads the answer of a newer server. `transport(request, { route, signal, timeoutMs })` sends a `ClientRequest` and gives back `{ status, body, retryAfterSeconds? }`; the app's client gives it, with its timeout, retry and headers (axios, `@beautinique/frontend-api-client`). `RequestOptions` takes the `idempotencyKey`, a `signal` that stops the call, `background`, which sends `X-Activity: background` (SR-094), and a `timeoutMs` of its own.
- `APP_HEADER` (`X-Beautinique-App`, the custom header of SR-030, with the app's name), `APP_VERSION_HEADER` (`X-App-Version`), `ACTIVITY_HEADER` (`X-Activity`) and `BACKGROUND_ACTIVITY`: the names the gateway and the client both read. `WAKE_PING_HEADER` (`X-Beautinique-Ping`): the background ping's interval in whole minutes that `/wake` gives an app (`0` = no ping; D-523).
- `ApiError`: `status`, `code`, `message`, `details`, `requestId` and `retryAfterSeconds` (429, 503). A call with no answer is one too, with the status 0. A part that all of whose fields may be left out can be left out too.
- `buildRequest(route, input, options)`: the request itself, checked with the route's schemas: the path parts are written (and encoded) into the URL, the query is in the order of its keys, the body is JSON, and a route with `idempotency: 'required'` needs `options.idempotencyKey`.
- `ApiError`: what an error answer becomes: `status`, `code`, `message`, `details` and `requestId`. An answer that is not in the one error shape becomes an `ApiError` with the code `INTERNAL`, and nothing of its body.

### Events

- `defineEvent({ type, version, data, description })`: an event (docs/ARCHITECTURE.md §3). The type is `<service>.<aggregate>.<pastTense>` and the service is the producer. `schema` is the envelope for this event: another producer, type or version, or a field of `data` that is not named, is refused (SR-071). A secret, a code or personal data (`otp`, `password`, `token`, `deliveryCode`, `pan`, `address` and the like) cannot be a field of `data`: pass an id instead. `isForbiddenDataKey(name)` tells such a name, in any case.
- `eventEnvelopeSchema`: the envelope of every event (`eventId`, `type`, `version`, `occurredAt`, `producer`, `aggregate`, `actor`, `correlationId`, `causationId`, `data`). `EVENT_MAX_BYTES` is 16 KB.

### Audit (D-486)

- `defineAuditActions(service, { '<thing>.<pastTense>': { description, shown } })`: the actions a service audits (`<service>.<thing>.<pastTense>`), each with the fields whose value may be shown; a shown field is a plain name and never one that `isForbiddenDataKey` tells. It gives `{ service, event, actions }`: `event` is `<service>.audit.recorded` (version `AUDIT_RECORDED_VERSION`), written in the transaction of the change; its schema refuses an action of no list, the value of a field the action does not show, and a field named twice.
- The data of an entry: `action`, `actor` (`accountId`, `personId`, `role`, `app`, `sessionId`; `null` for a job of the system), `target` (`type`, `id`), `scope` (of the grant that allowed it, or `null`), `changes` (at most `AUDIT_CHANGES_MAX`), `reason`, `result` (`AUDIT_RESULTS`: `succeeded`, `denied`), `ip`, `browser` and `requestId`; the time is the event's `occurredAt`.
- `auditChanges(action, before, after)`: the changed fields of a thing (`null` when it did not exist before or no longer does), in order of name: a field on the action's list with its value before and after (text of at most `AUDIT_VALUE_MAX_LENGTH` characters, a number, true, false, null, or a date as its UTC text; another value stops the producer), every other one only by name (`{ field, shown: false }`). A field that is the same on both sides, in any order of keys, is not there.

### Permissions, settings and errors

- `definePermission({ name, scope, authenticator, stepUp, subRoleAllowed })`: `<service>.<resource>.<action>`, the scope it applies to, and the flags of docs/ARCHITECTURE.md §11 rule 1. A step-up needs an authenticator.
- `defineSetting({ key, title, group, unit, schema, defaultValue, description, change? })`: a settings key (`<service>.<name>`, in camelCase), its `title` and `group` on Master's page, what its number counts (`unit`, one of `SETTING_UNITS`), the shape of its value and a default that passes it. `change` is the permission that changes it from Master: one of its own service, with a step-up, and then the value is a whole number with a lowest and a highest value (`bounds`). Without `change` it changes only with a release (D-522).
- `COMMON_ERRORS`, `defineErrors(service, codes)`, `errorBodySchema`: the codes every service uses (`STEP_UP_REQUIRED` is a 403 that asks the app for a fresh authenticator code, D-185), the codes of one service (`COMMERCE_STOCK_UNAVAILABLE` for `defineErrors('commerce', { STOCK_UNAVAILABLE: 409 })`, so two services never share a code), and the one error body `{ error: { code, message, details, requestId } }`.
- `SERVICES`, `APPS`, `RATE_LIMIT_CLASSES`, `SCOPE_TYPES`, `HTTP_METHODS`: the lists the names above are taken from.

### Services

The real contracts are here too, one file per service (`src/services/<service>.ts`), from the main entry, so an app's client and the service share one: its routes with their shapes and limits (`<service>Routes`), its permissions, its error codes, its audit list and the events that another service reads. The files:

- notify: `notifyRoutes` (and `NOTIFY_ROUTES`, the list), `notifyPermissions`, the shapes `inboxItemSchema`, `inboxPageSchema` (`INBOX_PAGE_MAX` items a page), `unreadCountSchema` and `alertDeviceSchema`, `ALERT_BOXES` (`ops`, `security`) and `isAllowedPushEndpoint(endpoint)`: an `https` endpoint on its own port, with no user or password, on a browser push service (`PUSH_HOSTS`, or Edge's `<name>.notify.windows.com`), the only place a subscription may send to.
- audit: `auditRoutes` and `auditPermissions`, and `AUDIT_PRODUCERS`, the lists of `defineAuditActions` whose `<service>.audit.recorded` audit takes in; a service joins it when its module is built.
- gateway: `gatewayRoutes` (Master's Ops, kill switches and settings), `gatewayPermissions`, `gatewayErrors`, `gatewayAuditActions`, and `KILL_SWITCHES` and `SETTINGS_SERVICES`, the lists they work on.
- identity: `identityRoutes`, `identityPermissions`, `identityErrors`, `identityAuditActions`, `identityKillSwitches` (sign-ups), and the limits and cookie names a sign-in needs. `PASSWORD_APPS` are the apps that sign in with a password and then the authenticator (`STAFF_APPS` and `SIGN_UP_APPS`), `SIGN_UP_APPS` those whose people make their own account, and `DATA_NOTICE_VERSIONS` the version of the Data notice that each of them shows now: the notice's text and its version change together. `SELLER_NOTICE_VERSION` is the same for the notice a seller agrees to before their business's details are taken, and `POLICIES` are the texts kept in versions as data (the seller agreement), with `policySchema`, the shape of one.
- catalog: `catalogRoutes` (a seller's application with its documents, and the answer to it), `catalogPermissions`, `catalogErrors`, `catalogAuditActions`, its event `sellerStatusChangedEvent`, `catalogMediaPurposes` (the private documents of an application), and the shapes of the form's sections (`SELLER_SECTIONS`).
- logistics: `logisticsRoutes`, `logisticsPermissions`, `logisticsErrors`, `logisticsAuditActions`, its events `areaChangedEvent`, `waitlistOpenedEvent` and `staffShortChangedEvent` (a hub or a warehouse short of staff for `STAFF_SHORT_MINUTES`), the shapes of the location file with its checks, and the delivery settings with their promise (`delivery-settings.ts`, a file of its own).
- logs: `logsRoutes` and `logsPermissions`, with what an app may report of its own errors.
- media: `mediaErrors`, `mediaPermissions`, `mediaAuditActions` and `mediaSettings`. The purposes a file may have are each made in the contract of the service that owns them (`defineMediaPurpose`), and `MEDIA_PURPOSES` (`media-purposes.ts`) is the list of them all.

The package is built with a file for each module and has no side effects, so an app's bundle holds only the services whose contracts it uses. A service's permissions and audit list that another contract file needs sit in a small file of their own (`catalog-access.ts`), so that they do not bring its forms along.

What only one service uses stays in it: its settings (media's are here), its inner calls and its database.

## Visibility

This package should really be private. The contracts of the real services list every route, every permission and every event, which is a map of the whole API, of who may call what, and of how far it is guarded. Private packages are not on npm's free plan (docs/OPERATIONS.md §11 rule 6), so it is published publicly. So what is published is that map: the structure, the shared parts, and the real definitions of the files above. Nothing may depend on it being unknown: every check is on the server (SR-032, SR-035), and no secret, address of a server or person's data is ever written here. Every package is published publicly; this is only to understand it (docs/RULES.md CR-36).
