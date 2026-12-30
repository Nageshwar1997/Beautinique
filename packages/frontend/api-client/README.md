# @beautinique/frontend-api-client

The one typed API client of the apps: axios transport, retry rules, session refresh, idempotency keys, error shape and TanStack Query keys.

## Install

```sh
npm install @beautinique/frontend-api-client @tanstack/react-query zod
```

`@tanstack/react-query` and `zod` are peers, so the app and this package share one QueryClient and one zod. The package has no components, so it has no CSS to import; its `tailwind.css` is there for the rule that every frontend package has one (docs/RULES.md CR-33).

## Usage

```ts
import { createApiClient, createQueryClient, toUiError } from '@beautinique/frontend-api-client';
import { useMutation, useQuery } from '@tanstack/react-query';

import { getOrder, placeOrder, refreshSession } from './contracts.ts';

export const api = createApiClient({
  app: 'customer',
  appVersion: APP_VERSION,
  routes: { getOrder, placeOrder },
  refreshRoute: refreshSession,
  onSessionEnd: () => signOut(), // clear the stores and the cache, then go to sign-in
  onAppOutdated: () => showUpdateBanner(),
  onServerAsleep: () => showWakeScreen(), // the rewrite could not reach a sleeping server
});
export const queryClient = createQueryClient();

// In a screen:
const order = useQuery(api.getOrder.query({ params: { orderId } }));
const place = useMutation(api.placeOrder.mutation());
place.mutate({ body: { addressId } }); // a new idempotency key for this action
const error = toUiError(place.error, api.placeOrder.route); // what the screen shows (DS-6.6)
```

## API

- `createApiClient({ app, appVersion, routes, refreshRoute?, onSessionEnd?, onAppOutdated?, onServerAsleep?, timeoutMs?, baseUrl?, clock? })`: one method per route of the contracts. Call it (`api.getOrder(input, { signal, background, timeoutMs, idempotencyKey })`), or use it with TanStack Query:
  - `api.<route>.query(input)`: `{ queryKey, queryFn }` for `useQuery`, GET only. The first load is the user's own; loading it again (polling, a focused window, an invalidation) goes with `X-Activity: background` (SR-094).
  - `api.<route>.mutation()`: `{ mutationKey, mutationFn }` for `useMutation`, not for a GET. For a route with an idempotency key, every `mutate` gets a new UUIDv7, unless the variables carry `idempotencyKey` (give the same one to "Try again" of the same action).
  - `api.<route>.key(input)`, `api.<route>.routeKey` and `serviceKey(service)`: the query keys `[service, routeId, input]`, `[service, routeId]` and `[service]`, for `invalidateQueries`.
  - `api.<route>.route`: the contract.
- `createQueryClient()`: the app's QueryClient. The query's own retry is off (the transport retries), answers stay fresh 30 s unless the screen says (`DEFAULT_STALE_TIME_MS`, DS-10.11), and polling stops in a hidden tab. A mutation goes out at once or fails at once, also without a network: it never waits to run later.
- `prefetch(queryClient, api.<route>.query(input))`: loads an answer early, as a background fetch; a failure is quiet.
- `resetApiState(queryClient)`: forgets every answer, on sign-out, at the end of a session and when another account signs in (SR-095).
- `toUiError(error, route?)`: any error of a call, read for the screen: `kind` (`validation`, `auth`, `forbidden`, `step-up`, `not-found`, `conflict`, `too-large`, `unprocessable`, `outdated`, `rate-limited`, `unavailable`, `offline`, `timeout`, `unknown`), `message`, `requestId` (shown as "Ref"), `fieldErrors` (400, 422; by the field's path in the body, `email` and not `body.email`), `retryAfterSeconds` (429, 503) and `canRetry` (only for a GET or a call with an idempotency key, and an error that can pass).
- `PASSING_ERROR_KINDS`: the kinds that can pass on their own (`offline`, `timeout`, `unavailable`, `rate-limited`, `unknown`), for a screen that knows its call was a read, such as a route loader.
- `NO_WORD_KINDS`: the kinds that do not say whether the server did the work (`offline`, `timeout`, `unavailable`, `unknown`). A change may have been made: the screen reads again before it says how it went, and never says "not done" from the failure alone.
- `outcomeOf(failure, readAgain, isDone)`: how a change that failed went: `done`, `notDone` or `unknown` (`ChangeOutcome`). A refusal is `notDone` with no read; for a kind of `NO_WORD_KINDS` it reads again (`readAgain` gives `undefined` when that fails too), and `isDone` says whether what is there now has the change (`undefined`: it does not tell).
- `clientWithRoutes(client, routes)`: the same client with other routes, for the pages that load after an app's first load: the calls go over the one transport, so the session, its refresh and the server's time are one, and the contracts come with the pages (DS-10.9, D-506). A test's client that has every route itself is given back as it is.
- `serverClockOf(client)`: the client's clock on the server's time (D-507): the device's clock plus the gap that every answer's `Date` header shows. Before the first answer the gap is 0; one that moves by less than `OFFSET_TOLERANCE_MS` (1 s) is the header's rounding and is kept. The app gives it to `AppRoot` and the staff sign-in, so the idle warning, the sign-out and the step-up follow the server even when the device's clock is ahead or behind. `createServerClock(base?)` makes one on its own, for tests. `createApiClient`'s `clock` is the device's clock under it.
- `sendFile(upload, file, { signal?, onProgress? })`: puts a file at the address that the server signed (`SignedUpload`), straight to the storage, with nothing of the app in it. It fails with `ABORTED`, `NETWORK_ERROR`, `TIMEOUT` (10 minutes) or `UPLOAD_FAILED`, and never tries again by itself: ask the server for a new address first.
- `newIdempotencyKey(clock?)`: a UUIDv7 (docs/ARCHITECTURE.md §10.1 rule 4).
- `wakeServer(url, { signal?, timeoutMs? })`: calls the server's `/wake` straight on Render, with no cookie and no custom header (§5 rule 14). It gives `{ awake, pingMinutes? }` (`WakeAnswer`): `awake` once it answers 2xx, and `pingMinutes` when that answer says the background ping's interval in `X-Beautinique-Ping` (whole minutes, `0` = no ping; D-523). It uses the browser's `fetch`, not axios, and the build keeps every module in a file of its own: the wake screen brings neither axios nor zod into an app's first load (D-542). When `signal` stops it, it rejects with the signal's own reason.
- `refreshPageFiles()`: asks for the page's own scripts and styles past the browser's cache, 5 s at most, before the app is loaded again; it never rejects. A file that was once not there may be kept as missing, and a reload alone does not ask for it. The app shell's "Load again" uses it.
- `ApiError` (from the contracts), `CLIENT_ERRORS` (`NETWORK_ERROR`, `TIMEOUT`, `ABORTED`, with the status 0), `DEFAULT_TIMEOUT_MS` (15 s), `MAX_RETRIES` (2), `MAX_RETRY_AFTER_SECONDS` (10).

## How a call goes

1. The contracts check the input and build the request. The transport adds `X-Beautinique-App` (the app's name, the custom header of SR-030), `X-App-Version` (§5 rule 5) and `Accept`, and sends it with axios to the app's own host (`/api/*`, which the host sends to the gateway). A full URL never leaves for another host (`allowAbsoluteUrls: false`); no token is ever in JavaScript, the session cookies go by themselves (SR-027), and axios's XSRF cookie is off.
2. A call takes 15 s at most, or its own `timeoutMs` (docs/RULES.md RT-47).
3. Only a GET or a call with an idempotency key is sent again, and only when there was no answer (network, timeout) or the server was busy (503): twice at most, after about 0.5 s and 1.5 s with a little jitter, or after the server's `Retry-After` when it is 10 s or less (§5 rule 11). A 429 is not sent again: the screen counts down.
4. A 401 on a signed-in route refreshes the session once (`refreshRoute`, in the background), and the calls that get a 401 together wait for that one refresh (SR-028); then the same request goes once more. A call sent before a refresh ended, whose 401 comes only after it, takes that refresh's outcome and starts no other. A refresh the server refuses (401, 403) ends the session: `onSessionEnd(code?)` is told once, with the error code of the refusal, which may say why (`IDENTITY_SIGNED_OUT_ELSEWHERE`, D-535). A refresh that got no answer, or a busy one, leaves the session, and the call fails that way.
5. A 426 tells `onAppOutdated` once. A 502, 503, 504 or 429 without the API's JSON (from the rewrite or the host's edge, which could not reach a sleeping server, D-349 rule 5) tells `onServerAsleep` every time; with it, it is the server's own answer.
6. The answer: an error in the one shape becomes an `ApiError`; anything else that is not JSON (an edge or a proxy page) is an `INTERNAL` error with a plain message, never its text; a success is checked with the route's schema (CR-2), without the fields it does not know, which a newer server may add.
7. Every answer's `Date` header moves the client's server clock (D-507), and a `Retry-After` date and the idempotency keys use that time. A browser shows `Date` only on the app's own origin, which is where the apps call (`/api/*`); on another origin the clock stays on the device's time.

## Development

`npm test` runs the real axios against a local HTTP server (127.0.0.1): the headers, every path of the retry, timeouts and aborts, one refresh for many 401s, the end of a session, the 426, pages that are not JSON, the query keys and the background header, the UUIDv7 and `toUiError` for every status. `npm run test:browser` builds the playground and checks it in Chromium: axe and reflow through `checkPlayground`, and every scenario of the fake API (axios's XHR path). `npm run playground` serves it on port 5175.

## Visibility

Private in spirit (D-445): the client is made from the contracts and shows the map of the whole API. It is published like every package; the routes themselves are the contracts', and the server checks every permission (docs/RULES.md CR-29).
