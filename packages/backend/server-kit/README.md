# @beautinique/backend-server-kit

Runs a route from its contract: the checks of what comes in and goes out, the actor and authorize, the error shape, idempotency and the rate limit counter.

## Install

```sh
npm install @beautinique/backend-server-kit @beautinique/shared-contracts @beautinique/shared-clock express zod
```

## Usage

```ts
import { createServerKit, createMemoryIdempotencyStore } from '@beautinique/backend-server-kit';
import express from 'express';

const kit = createServerKit({
  clock,
  logger,
  idempotency, // the store of the service (a database); needed by a route with an idempotency key
  actorOf: (request) => request.res?.locals['actor'], // the gateway has checked the session
});

const app = express();
app.use(
  kit.router('commerce', [
    // A route can only be given with its contract (CR-12): `getOrder` is the result of `defineRoute`.
    kit.route(getOrder, async (ctx) => {
      const order = await orders.find(ctx.params.orderId);
      if (order === undefined) throw notFound();
      ctx.authorize({ ownerId: order.customerId }); // 404 for another customer's order (SR-033)
      return { orderId: order.id, status: order.status };
    }),
  ]),
);
app.use((request, response) => kit.notFound(request, response));
```

## API

### Routes

- `createServerKit({ clock, logger, idempotency?, actorOf, onDenied? })`: the kit of a service. `actorOf(request)` gives the `Actor` that the gateway (or its middleware in a bundle) has checked, or `undefined`; if it throws, the answer is 503, not 401 (SR-031). `onDenied(call)` is told of every 403 `FORBIDDEN` of a signed-in actor (`DeniedCall`: the route, its permission or `null`, the actor, the request id, the client IP and the browser, the time) before the answer goes, so audit keeps it (AC-AUDIT-2); a hook that fails or does not answer in `DENIED_REPORT_TIMEOUT_MS` (2 seconds) is logged and the 403 still goes. A 401, a step-up and a 404 are not told.
- `kit.route(contract, handler)`: a route with its code. The handler is given `ctx` with the `params`, `query` and `body` already checked with the strict schemas of the contract (SR-036), the `actor`, the `requestId`, the `grants` that hold the permission and their `scopes`, and `authorize(resource)`, which gives the grants that reach the thing (so the role that allowed it can be kept). It gives what the response schema reads; a field that the contract does not name is a 500 and never leaves.
- `kit.router(service, routes)`: the Express router of a service. A route of another service, or two with one id or at one place, stop the boot. A path is exact (`/orders/` is not `/orders`). A JSON body is read only by a route that has one, up to 100 KB (413 over it, SR-007). One that is cut off or does not unzip is a 400 on `body` with no error line; in a signed call (`kit.facadeRouter`) it is a fault of ours, a logged 500.
- `kit.notFound`: the last middleware of an app: a 404 in the one error shape.
- `createRouteRunner(contract, handler, deps)`: the same without Express: `(request) => response`. It never throws; every error is an answer.

What a request goes through, in this order: the actor (401), the app of its token (403, SR-035), the permission (403) and a fresh step-up (403 `STEP_UP_REQUIRED`, D-185); the path, the query and the body (400, with the place of each field and never its value; a path that cannot be decoded, such as `%zg`, is a 400 before all of these); the idempotency key; the handler; the response schema. The path and the query come as text: a field that the schema wants as a number, a boolean, a date or a list is read from its text, as the typed client of the contracts writes it, and only so: a number is digits, a date is ISO to the millisecond in UTC (`2026-11-26T10:00:00.000Z`), not `2026` or `March 7`.

### Actor and authorize

- `authorize(actor, permission, resource, now)`: a pure function (SR-032): `{ allowed: true, grants, scopes }` (the grants in force that reach the resource, and their scopes) or `{ allowed: false, reason }` with `unauthenticated` (401), `forbidden` (403), `not-found` (404, a resource outside every scope) or `step-up-required` (403). With no resource it gives the scopes in force, to filter a list by (SR-033, SR-034). A grant of a seller or an area always names its place by its `id`: one without it is no grant (403), for a list too. A grant has an end (SR-037); `global` holds `national`, which holds `state`, `district`, `subDistrict` and `hub`; a warehouse is inside its district.
- `Actor`, `Grant`, `Scope`, `Resource`, `Area` and the schemas `actorSchema`, `grantSchema`, `scopeSchema`: plain JSON, so an actor can be kept (SR-029) and sent in a signed call. An actor is an account (`accountId`) of a person (`personId`), and a grant names the `role` it came from, so audit can say who did a thing and by which role (D-486). An actor has its `sessionId` and `deviceId` from the server's own record of the session (never from the client), so a browser push subscription can be bound to a session or a device (SR-074, SR-101).

### Errors

- `AppError({ status, code, message, details?, retryAfterSeconds? })` and the common ones: `validationFailed`, `unauthenticated`, `forbidden`, `stepUpRequired`, `notFound`, `conflict` (409, a record that someone else changed first), `payloadTooLarge`, `idempotencyInProgress`, `idempotencyKeyReused`, `rateLimited`, `serviceUnavailable`, `internalError`. A route answers only with the common codes and the ones its contract lists, with the status it lists; any other is a 500 (and is logged). What is thrown that is not an `AppError` is a 500 that says nothing of itself (SR-077), but the MongoDB driver's error of a database that does not answer is a 503 with `Retry-After` 5, by its name (`toAppError`); both are logged.
- `errorBody(error, requestId)`: `{ error: { code, message, details, requestId } }`, with `details` always there (`null` when there is nothing).

### Idempotency

- A route with `idempotency: 'required'` needs the `Idempotency-Key` header (8 to 128 of letters, digits, `-` and `_`). Key + route + caller: the same request gives the first answer; the key with another request is 422 `IDEMPOTENCY_KEY_REUSED`; one that is still running is 409 `IDEMPOTENCY_IN_PROGRESS` (SR-045). The 2xx and 4xx are kept for 48 hours, a 5xx is not. A request that began and never ended frees its key after 60 seconds. When the store cannot say whether a request has run, it does not run: 503.
- `IdempotencyStore` (`begin(id, claim, now)`, `complete(id, claim, response, expiresAt)`, `release(id, claim)`): where the records are kept; the live one is the owner service's database (`createMongoIdempotencyStore` of `@beautinique/backend-mongo`). The `claim` is the request's fingerprint and the end of its lease: `complete` and `release` change the record only while it is still that request's, so a request whose lease ran out never touches the record of the one that took its key. `createMemoryIdempotencyStore()` is for tests and a laptop. A public route cannot ask for a key (it has no caller).

### Rate limit

- `createRateLimiter({ counter, local, fallback })` with `check(class, subject, { limit, windowMs })` and `enforce(...)` (throws 429 or 503, with `Retry-After`). The limits and which key (address or account) are the gateway's (SR-008). When the shared counter is out of reach, the classes that are fail-closed in the contracts (sign-in, codes, starting a payment, review, report, claim) are 503, and the others go on with the small limit of the process (`fallback`). A limit is a whole number of hits from 1 in a whole number of milliseconds from 1: a `fallback` that is not stops the boot, and a limit that is not (a setting read wrong, such as `NaN`) is a fault of the request (`RangeError`), never an open door.
- `createValkeyCounter(client)`: the counter on Valkey, one script (`HIT_SCRIPT`) that counts and sets the window together; `client` needs only `eval(script, numberOfKeys, ...args)` (as `ioredis` has it; tested with `ioredis` on the real Valkey). Give it a connection of its own that fails at once when Valkey is down (`maxRetriesPerRequest: 0`, `enableOfflineQueue: false`), not the job queues' one, so a fail-closed class answers 503 at once. A window is fixed: a caller can have up to twice the limit across the end of one window and the start of the next. `createMemoryCounter(clock)`: the process's own, with at most 10,000 keys.

### Facade (SR-071)

- `defineFacade(service, { call: { input, output } })`, `createFacadeClient(facade, transport)`: one definition, both modes (docs/ARCHITECTURE.md §2.4 rule 10). `inProcessTransport(facade, implementation)` in a bundle; `signedHttpTransport({ baseUrl, key, clock, timeoutMs? })` in a split: it sends the request id in `x-request-id` too, and a call waits at most `timeoutMs` (`FACADE_CALL_TIMEOUT_MS`, 10 seconds, well inside the gateway's 30) for its answer, then fails with a `TimeoutError`. Both pass JSON only, check the input and the output with the schemas, and give the same `AppError` for an error of the owner.
- `kit.facadeRouter(facade, implementation, { verifier })`: `POST /internal/<service>/<call>` in the service that owns the facade. `signCall`, `createVerifier(keys, clock)`: HMAC-SHA256 over the call's name, the time, a nonce and the hash of the body (the actor is in it); constant-time compare, a window of a minute either side, a nonce is used once: it is kept until its call's own time is out of the window, so a call signed by a clock that is ahead cannot be sent again while it is in time; keys have ids so they can be changed one at a time. A call that is not signed right is 401 and says no reason. Once the envelope is read, an answer and a log carry its `requestId` (of the safe shape, as the gateway makes it); what is refused is at most 20 issues, as a route's.

### Client IP (SR-003)

- `clientIpOf({ socketIp, forwardedFor, proxyHops, viaApp })`: the client's IP. With no proxy it is the connection's; behind `proxyHops` proxies, `X-Forwarded-For` is read from the right, so only what the trusted proxies wrote counts, and a request through an app's rewrite (`viaApp`) trusts one hop more. An entry that is not an IP gives the connection's address.
- `networkOf(ip)`: what an address is counted by: an IPv4 address itself, an IPv6 one its /64.
- `CLIENT_IP_HEADER` (`x-beautinique-client-ip`): where the gateway hands the IP to the services, after it drops one that came from outside.

### Browser

- `browserOf(userAgent)`: a browser in a few plain words ("Chrome on Windows", "Safari on iOS"), for an email, a session or an alert device to name it. It is made only of its own words, never of the header's text; a header that says nothing known gives `NO_BROWSER` ("A browser").

### Service module

- `ServiceModule`: what a backend service gives the composition root (the gateway): its `service`, its `router` (when it has routes), the `facades` it owns, the services whose facades it `calls`, its `readiness` checks for `/ready`, the `fakes` it runs now (none live: a production boot stops otherwise, SR-102), its event `inboxes` (`ServiceInbox`: the subscriber and `receive(request)`, as `createInbox` of `@beautinique/backend-events` gives it), and `start()` and `stop()`. The gateway joins the modules in one process (bundle) or runs each in its own (split); a service never imports the gateway.
- `probe()` of a `ServiceModule` (optional): the service's part of the ops snapshot (`ServiceMeasures`: `outboxAgeSeconds`, `deadLetters`, `dbPoolWaitMs`), which the composition root gives the logs service's monitor.
- `bindFacade(facade, implementation)`: a facade and the functions that answer it, typed together, for `facades`.
- `FacadeResolver`: how a service gets the client of another service's facade, in either mode.
- `createOwedAlerts({ logger })`: a service's alerts that notify did not take. `tell({ kind, key }, work, failure)` runs the call that raises or resolves an alert; when it fails, `failure` is the log line and the call is held, by its kind and key (the last word on a key stands; at most `OWED_ALERTS_MAX`, 100, then the oldest goes; what notify's schema refuses is not held). `tellOwed()` is the service's beat: it tells what is held again, up to the first that is not taken. In memory only: an alert of a timer's job is thrown instead, so that the job tries again.
- `ReadinessCheck`: `{ name, check }`; the name is what `/ready` shows (`mongo:logs`, `redis`), never a host or a version.

## Visibility

Private in truth. How `authorize` reads a scope, how the rate limit is counted and which classes fail closed, and how the calls between services are signed, tell an attacker where the walls are. It is published publicly like every package (docs/RULES.md CR-36), and its safety does not rest on the code being hidden but on the keys, which are never in the package.
