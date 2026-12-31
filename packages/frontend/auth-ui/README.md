# @beautinique/frontend-auth-ui

The sign-in and the session of Beautinique's dashboard apps, the staff's and the partners' (such as Seller): the two sign-in steps, the first setup with its QR code, the password reset, the step-up, new recovery codes, sign-out, and the session route that gives the shell its permissions and idle time. The sign-up of a partner app, an entry of its own. And "My devices", a card for every app: where the account is signed in, and signing the others out.

## Install

```sh
npm install @beautinique/frontend-auth-ui react-router motion @tanstack/react-query react-hook-form zod
```

Import the Tailwind CSS of this package and of the packages it renders in every app and playground, or the classes are dropped (docs/RULES.md CR-33):

```css
@import '@beautinique/frontend-styles/tailwind.css';
@import '@beautinique/frontend-icons/tailwind.css';
@import '@beautinique/frontend-components/tailwind.css';
@import '@beautinique/frontend-forms/tailwind.css';
@import '@beautinique/frontend-authz/tailwind.css';
@import '@beautinique/frontend-api-client/tailwind.css';
@import '@beautinique/frontend-app-shell/tailwind.css';
@import '@beautinique/frontend-auth-ui/tailwind.css';
```

## Usage

A dashboard app is its pages and one call (D-550, D-551):

```tsx
// client.ts
// Only pages.tsx and the pages import this: it stays out of the first load.
export const MASTER_ROUTES = Object.freeze({ ...DASHBOARD_APP_ROUTES, ...masterRoutes });
export type MasterClient = ApiClient<typeof MASTER_ROUTES>;

// pages.tsx: the layout gives the pages their client.
export const MasterSession = () => (
  <MasterProvider client={usePagesClient(MASTER_ROUTES)}>
    <SessionLayout /> {/* a DashboardSession with the app's nav */}
  </MasterProvider>
);

// routes.tsx: the pages inside the session are one lazy chunk.
const pages = () => import('./pages.tsx');
export const masterRoutesOf = (parts: DashboardAppParts) =>
  dashboardAppRoutes({
    ...parts,
    appName: 'Master',
    layout: async () => (await pages()).MasterSession,
    help: async () => (await pages()).MasterHelp, // a HelpPage
    pages: [
      {
        index: true,
        handle: { title: 'Home' },
        lazy: async () => ({ Component: (await pages()).Home }),
      },
    ],
  });

// main.tsx, after the app's own no-eval.ts
startDashboardApp({
  app: 'master',
  appName: 'Master',
  host: 'beautinique-master.vercel.app',
  pitch: MASTER_PITCH,
  appVersion: __BQ_APP_VERSION__,
  wakeUrl: __BQ_WAKE_URL__,
  routes: masterRoutesOf,
});
```

The same by hand, from its parts:

```tsx
import { createApiClient, createQueryClient } from '@beautinique/frontend-api-client';
import { AppRoot } from '@beautinique/frontend-app-shell';
import { ToastRegion, createToastQueue } from '@beautinique/frontend-components';
import {
  DASHBOARD_AUTH_ROUTES,
  DASHBOARD_REFRESH_ROUTE,
  DashboardAuthProvider,
  DashboardSession,
  createSessionEvents,
  dashboardAuthRoutes,
  dashboardSecurityRoute,
} from '@beautinique/frontend-auth-ui';

// Made once, before the first render.
const events = createSessionEvents();
const toasts = createToastQueue();
const queryClient = createQueryClient();
const client = createApiClient({
  app: 'master',
  appVersion: APP_VERSION,
  routes: { ...DASHBOARD_AUTH_ROUTES, ...masterRoutes },
  refreshRoute: DASHBOARD_REFRESH_ROUTE,
  onSessionEnd: events.sessionEnded,
});

const router = createBrowserRouter([
  {
    element: (
      <AppRoot app="Master" motion="staff" wakeUrl={WAKE_URL}>
        <Outlet />
        <ToastRegion queue={toasts} />
      </AppRoot>
    ),
    children: [
      {
        // Above the session too: a page's own code may not come (a new version of the app).
        errorElement: <RouteError page />,
        children: [
          ...dashboardAuthRoutes(), // /sign-in, /setup, /reset-password
          {
            element: (
              <DashboardSession
                nav={NAV}
                helpHref="/help"
                creditsHref="/credits"
                askWho="a Super Admin"
              />
            ),
            children: [
              { errorElement: <RouteError />, children: [...pages, dashboardSecurityRoute()] },
            ],
          },
        ],
      },
    ],
  },
]);

<QueryClientProvider client={queryClient}>
  <DashboardAuthProvider
    config={{
      app: 'master',
      appName: 'Master',
      host: 'beautinique-master.vercel.app',
      client,
      events,
      toasts,
    }}
  >
    <RouterProvider router={router} />
  </DashboardAuthProvider>
</QueryClientProvider>;
```

An app whose people make their own account adds the sign-up as a page outside the session, a chunk of its own: `@beautinique/frontend-auth-ui/sign-up` is in no staff app's code (D-551).

```tsx
// client.ts: SIGN_UP_ROUTES beside DASHBOARD_APP_ROUTES.
// sign-up.tsx
import { SignUpPage } from '@beautinique/frontend-auth-ui/sign-up';
export const SellerSignUp = () => <SignUpPage app="seller" client={useSellerClient()} />;

// routes.tsx, in dashboardAppRoutes, with the app's Data notice at AUTH_PATHS.dataNotice
publicPages: [
  {
    path: AUTH_PATHS.signUp,
    handle: { title: 'Create your account' },
    lazy: async () => ({ Component: (await import('./sign-up.tsx')).SellerSignUp }),
  },
],
```

An action that needs a fresh code goes through the step-up, with one idempotency key for both tries:

```tsx
const stepUp = useStepUp();
const idempotencyKey = newIdempotencyKey(clock);
await stepUp.run(
  () => client.resetAuthenticator({ params: { accountId } }, { idempotencyKey }),
  `Reset the authenticator of ${email}`,
);
```

## API

A whole dashboard app (D-550):

- `startDashboardApp` (`app`, `appName`, `host`, `pitch`, `appVersion`, `wakeUrl`, `routes`, `createClient?`): makes the app's one client, its stores, the error reporter (which listens before the first render) and the router, and renders into `#root`. The client has `DASHBOARD_APP_ROUTES`; the pages inside the session bring their own. It gives back a function that stops it all, for tests.
- `dashboardAppRoutes` (`appName`, `layout`, `help`, `pages`, `publicPages?`, and the `DashboardAppParts` that `startDashboardApp` gives): the root, `dashboardAuthRoutes()`, the app's own pages outside the session (`publicPages`, such as a sign-up), and inside the session the app's pages, then Security, Help, Credits and "Not found", each with its error screen. The layout, Help and Credits load only when they are asked for.
- `createDashboardClient` (`app`, `routes`, `appVersion`, `sessionEvents`, `shellEvents`, `baseUrl?`): the app's API client, which refreshes with `DASHBOARD_REFRESH_ROUTE` and tells the stores. `DASHBOARD_APP_ROUTES`: `DASHBOARD_AUTH_ROUTES` and logs' `clientErrors`. `DashboardAppClient`, `DashboardClientParts`.
- `usePagesClient(routes)`: the app's one client with the routes of pages that load later, whose contracts come with their chunk and not with the first load (DS-10.9, D-506).
- `DashboardSignInHelp` (`children?`): the "Signing in" part of a Help page: a lost phone, a forgotten password, and who resets the authenticator (`children` in place of the words of the app's family, "Ask the Master ..." for the staff).
- `dashboardFamilyOf(app)` (`DashboardFamily`): `staff`, whose accounts come from an invite, or `partner`, whose people sign up by themselves. It decides the words of the sign-in pages ("Work email" or "Email"), whether sign-in offers "Create your account", whether the password reset asks for the authenticator at once, and how long the shell waits without an act: 30 minutes for the staff, 7 days for a partner (D-181).

The setup of an app, by its parts:

- `DASHBOARD_AUTH_ROUTES` and `DASHBOARD_REFRESH_ROUTE`: the identity routes these pages call, for the app's one client, and the client's `refreshRoute` (a 401 refreshes once; a refused refresh ends the session, D-477). `DashboardAuthClient`, `DashboardAuthRoutes`, `CurrentSession`.
- `createSessionEvents()`: the store of the session's end. `sessionEnded(code?)` goes to `createApiClient({ onSessionEnd })`: the code `IDENTITY_SIGNED_OUT_ELSEWHERE` of a refused refresh means another device signed this one out (D-535), which every listener hears as `SessionEndCause` (`byOtherDevice`). The tabs of the app tell each other "signed out" over `BroadcastChannel` `bq-session` (`SESSION_CHANNEL`), a message with nothing about the person, only whether another device did it. A tab never hears its own message. `close()` for tests.
- `DashboardAuthProvider` (`config`: `app`, `appName`, `host`, `client`, `events`, `toasts`, `onClear?`, `clock?`) and `useDashboardAuth()`: around the router. `onClear` clears the app's own stores at every end of a session, with the query cache and the toasts. One page leaves the next a note (the email, why sign-in opened) in memory only, never in the URL or the history. `clock` defaults to the client's `serverClockOf(client)`, the clock the app gives `AppRoot` too: the step-up, the session's last moment and the waits run on the server's time (D-507).
- `dashboardAuthRoutes()`: `/sign-in`, `/setup` (a chunk of its own, with the QR code's library) and `/reset-password` (`AUTH_PATHS`), each with its title. `dashboardSecurityRoute()`: `/account/security`, under `DashboardSession`.

The pages (an answer with `Retry-After`, such as a 429, holds the form it came to: its button counts down, and whole digits do not send it by themselves, also in the step-up dialog):

- `SignInPage`: the email and the password, then the authenticator's code (six digits send it) or a recovery code. A leaked password leads to the reset; a step that ran out starts again with the email kept. A new session clears what another account left in memory, here and in the other tabs, warns when 3 recovery codes or fewer are left, and opens the page the person came from (`returnTo`, only a path of the app). While it stands open and another tab signs in, it goes on with that session, to its own `returnTo`: it asks the session route when it hears "signed out", which a sign-in says too. The app's own host is written under the form (DS-5.10). An account of a store's staff may have no authenticator (D-554): in a browser that is new to it a code goes to its email, with "Resend code" (4 codes in all), and in one it knows the password is enough; where its role now needs an authenticator, the key, the first code and the recovery codes come before the app. Those steps are a chunk of their own. While the person's last sign-out has no answer from the server, the page says "You are not signed out yet" in place of the form, with "Try again".
- `SetupPage` (lazy, through the route): the invite's code or the setup token (pasted, never in a URL); the QR code (`QRCodeSVG` of `qrcode.react`, dark on light in both themes, with its text) and the key in groups of four with "Copy key", and on a phone "Open in authenticator app" (`otpauth://`); the new password (12 to 128 characters, nothing else) and the first code; then the recovery codes, once. Then sign-in with the email filled in. An invite of a store says its role and asks for the two ticks of a new account too, and where the role needs no authenticator there is only the password (D-554 rules 4 and 6). When a last try had no answer and the code is spent at the next one, the account may be ready: sign-in says so, and to make new recovery codes. A refused code leads to sign-in as well.
- `CopyButton` (`text`, `label`, `copiedLabel`, `target`, and a `Button`'s props): copies a code shown once, such as the setup token that Master hands over, and says so; with no clipboard it selects `target`, to copy by hand.
- `LeaveGuard` (`title`, `stay`, children): while it is on the page, leaving asks first, for what is shown once: the app's own question for a link or Back, the browser's for a reload. The end of the session never waits for it. `RecoveryCodesView` has it already.
- `SignUpPage` (`app`, `client`), from `@beautinique/frontend-auth-ui/sign-up` (D-551): a person makes their own account at one go. The name, the email and two empty ticks ("I am 18 or older", and the app's Data notice at `AUTH_PATHS.dataNotice`, which opens beside the form); the email's code, good for 10 minutes in that browser; the password with a new authenticator, within 30 minutes; and the recovery codes, once. Then sign-in with the email filled in. The account is there only after the last call, and the page says the same whether the email has an account or not (SR-019). At most `MAX_SIGN_UP_CODES` (3) codes. While the owner has paused sign-ups the page says so in place of the form. Its client has `SIGN_UP_ROUTES` (`SignUpClient`) among its routes.
- `ResetPasswordPage`: the email (the same answer whether it has an account), then the email's code with its end time, the new password and the authenticator's code or a recovery code; in a partner app the page asks for those two only once the server says that the account has an authenticator (D-554 rule 7). "Resend code" after 60 s (`RESEND_AFTER_MS`), 4 codes in all, the first and 3 resends (`MAX_CODES`); a new code is a new form. When a try had no answer and the codes are spent at the next one, the password may be changed: sign-in says so.
- `SecurityPage`: `MyDevices`, then the account's authenticator. An account whose role asks for none (`identity.authenticator.add` in its session) can add one, in a chunk of its own: the password again, the key and its first code, and the recovery codes, once (D-554 rule 7). An account that has one gets new recovery codes with a fresh code. The old ones stop working and every other device is signed out (the page says so before and after), so `MyDevices` loads again. After an answer that was lost the page says that the old codes may no longer work, until new ones are shown.
- `MyDevices` (`client`, `toasts`, `email`), D-535: the account's live sessions in every app, this one first with its last moment, each with its app, its browser, when it signed in and when it was last used. "Sign out" of a row ends that session with one click; "Sign out of all other devices" asks first, with how many end. When an answer is lost (`NO_WORD_KINDS` of the client), the list is read again and says how it went; when that fails too, it is "Not known whether ...". It uses nothing of the dashboard session, so an app that is not a dashboard app puts the same card in its own page: its client has `MY_DEVICES_ROUTES` (part of `DASHBOARD_AUTH_ROUTES`) among its routes. `MyDevicesClient`, `MyDevicesProps`.
- `AuthPage` (`title`, `subtitle`, `stepKey`, `wide?`, `footer?`): the card of these pages, the steps sliding in turn. A new step takes the focus on the heading, which `subtitle` describes, unless a field of it has the focus (DS-8.9).
- `RecoveryCodesView` (`codes`, `email`, `appName`, `continueLabel`, `onContinue`, `clock`): the codes in a grid, "Copy all", "Download" (a `.txt` made in the browser) and "Print" (only the codes, in a hidden frame); "Continue" waits for "I saved them". Leaving before it asks first: "Leave without saving your codes?" for a link or the back button (`useBlocker`, so it needs a data router, and a page has only one), the browser's own question for the rest. The end of the session never waits for the answer. `recoveryCodesText`, `fewCodesMessage` and `FEW_RECOVERY_CODES` (3).

The session:

- `DashboardSession` (`nav`, `helpHref`, `creditsHref`, `askWho?`, `children?`): the layout route of the signed-in pages. Its first call is the session route (`GET /api/v1/identity/me`), whose answer lives only in the query cache; meanwhile the shape of the layout. The answer gives `DashboardShell` the account, the permissions (`PermissionsProvider`) and both ends of the session (`IdleWatcher`, whose "Stay signed in" calls the route again and whose "Sign out" is the one of the account menu). Every end of the session (sign-out, no act for too long, the session's last moment, a refused refresh, another tab, another device) clears the cache and the stores and opens sign-in, saying why and with the page to come back to; only the person's own sign-out opens a plain sign-in. No end waits with the page open: a sign-out goes to sign-in at once, which sends it to the server, and the two ends by time cover the page till the server has answered. A sign-out counts only once the server has answered: until then the browser keeps a mark in `localStorage` (`bq-signing-out`, nothing about the person), and the next visit goes to sign-in and finishes the sign-out before it asks for the session. It is tried again on the browser's `online` too. An app opened after another device signed it out says so too, as long as that session would have lasted at the most.
- `useDashboardSession()`: `{ session, signOut }`.
- `useStepUp()` and `StepUpProvider`: `run(send, action)` sends at once while the last code is fresh (more than 5 s left, `STEP_UP_MARGIN_MS`), else asks first; a 403 `STEP_UP_REQUIRED` asks and sends the same request once more. Two actions at once share one dialog. Closing the dialog rejects with `StepUpCancelled` (`isStepUpCancelled`).
- `StepUpDialog` (`action`, `isOpen`, `onVerified`, `onCancel`): "Confirm it's you", the action's name, the six digits or a recovery code, and "Verified for 5 minutes".

## Development

- `npm test -w @beautinique/frontend-auth-ui`: the unit tests with coverage (jsdom, a client whose routes answer from the test).
- `npm run test:browser -w @beautinique/frontend-auth-ui`: the playground in Chromium (port 4318), with axe in all four themes, reflow, focus, reduced motion and the flows, on the real API client.
- `npm run playground -w @beautinique/frontend-auth-ui`: the playground (port 5180), a staff app on a fake identity in Vite (`playground/fake-identity.ts`); add `?rules` to the address to see its accounts and codes.

## Visibility

Really: **public**. It is the screens of the sign-in and their calls to the public routes of the contracts. It holds no secret and no key: the password, the codes and the invite's or setup code go straight to identity, which checks everything; the session lives in cookies the page cannot read, and its answer only in memory. In `localStorage` there is at most the mark of a sign-out the server has not answered. Every package is published publicly (D-445); this is only to understand it.
