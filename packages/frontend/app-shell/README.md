# @beautinique/frontend-app-shell

The shell of every Beautinique app: layout and nav, the wake screen, errors, banners, idle warning, Credits and route titles.

## Install

```sh
npm install @beautinique/frontend-app-shell react-router motion
```

Import the Tailwind CSS of this package and of the packages it renders in every app and playground, or the classes are dropped (docs/RULES.md CR-33):

```css
@import '@beautinique/frontend-styles/tailwind.css';
@import '@beautinique/frontend-icons/tailwind.css';
@import '@beautinique/frontend-components/tailwind.css';
@import '@beautinique/frontend-app-shell/tailwind.css';
```

## Usage

```tsx
// vite.config.ts: the saved theme on <html> before the first paint (SR-005), and the build's
// /.well-known/security.txt (SR-103).
import { gatewayProxy, securityTxt, themeBoot } from '@beautinique/frontend-app-shell/vite';
export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    tailwindcss(),
    themeBoot(),
    securityTxt({ host: 'beautinique-master.vercel.app' }),
  ],
  // On the laptop, /api goes to the laptop's gateway with this app's secret header (SR-002).
  server:
    command === 'serve'
      ? {
          proxy: gatewayProxy({ app: 'master', envFile: '../../backend/gateway/.env.development' }),
        }
      : {},
}));
// The CSP allows the one inline script by its hash: THEME_BOOT_SCRIPT_HASH.
```

A dashboard app takes all of it at once:

```ts
import { dashboardAppConfig } from '@beautinique/frontend-app-shell/vite';
export default defineConfig(({ command }) => {
  const shared = dashboardAppConfig({ app: APP, host: HOST, configUrl: import.meta.url, command });
  return { ...shared, plugins: [react(), tailwindcss(), ...shared.plugins] };
});
```

```tsx
import { createApiClient } from '@beautinique/frontend-api-client';
import {
  AppRoot,
  CreditsPage,
  NotFoundState,
  RouteError,
  DashboardShell,
  createShellEvents,
} from '@beautinique/frontend-app-shell';
import { IconCredits } from '@beautinique/frontend-icons/credits';
import { createBrowserRouter } from 'react-router';

const events = createShellEvents();
const api = createApiClient({
  // ...
  onAppOutdated: events.appOutdated, // 426: the update banner
  onServerAsleep: events.serverAsleep, // the server could not be reached: the wake screen again
});

const router = createBrowserRouter([
  {
    element: <AppRoot app="Master" motion="staff" wakeUrl={WAKE_URL} events={events} />,
    children: [
      { path: 'sign-in', element: <SignIn /> },
      {
        element: (
          <DashboardShell
            appName="Master"
            nav={NAV}
            account={me}
            permissions={me.permissions}
            helpHref="/help"
            creditsHref="/credits"
            onSignOut={signOut}
            idle={{
              idleExpiresAt: me.idleExpiresAt,
              onTouch: touchSession,
              onIdleTimeout: signOutIdle,
              onSignOut: signOut,
            }}
          />
        ),
        children: [
          {
            // Inside the layout, so the header and the nav stay on an error.
            errorElement: <RouteError />,
            children: [
              { index: true, handle: { title: 'Home' }, element: <Home /> },
              {
                path: 'staff',
                handle: { title: 'Staff', permission: 'identity.staff.read' },
                element: <Staff />,
              },
              {
                path: 'credits',
                handle: { title: 'Credits' },
                element: (
                  <CreditsPage>
                    <IconCredits />
                  </CreditsPage>
                ),
              },
              { path: '*', handle: { title: 'Not found' }, element: <NotFoundState /> },
            ],
          },
        ],
      },
    ],
  },
]);
```

## First load

The build keeps every module in a file of its own, and the package has no side effects: an app gets only what it imports. `AppRoot`, `StoreLayout` and the wake screen bring no permissions, no overlay, no axios and no zod. `DashboardShell`, `RouteError` and `ReadProblem` do, so an app with a small budget (Customer, 170 kB, D-542) leaves them out of its first load.

## API

The root and the layouts:

- `AppRoot` (`app`, `motion`, `wakeUrl`, `events?`, `demo?` default `true`, `paused?`, `wakeTiming?`, `ping?`, `clock?`, `reporter?`): the root route's element. It puts in `UiProvider` with the router's links (a URL with its own scheme, such as `https:`, `mailto:` or `otpauth:`, stays as it is), the activity tracker, "Skip to content", the demo strip (D-145), the wake screen, the banners, and the tab's title and focus of each page. The routes under it render through its `Outlet`. Give `clock` the API client's `serverClockOf(client)`: the activity tracker and the idle warning then run on the server's time, so a device clock that is ahead or behind moves neither the warning nor the sign-out (D-507).
- `DashboardShell` (the props of `DashboardLayout`, plus `permissions`, `idle?` and `askWho?`): the signed-in layout route of a dashboard app, a staff one or a partner's such as Seller (D-551). The permissions go to `PermissionsProvider` of `frontend-authz`; a route whose `handle.permission` the person lacks shows `PermissionDenied`; `idle` turns on the idle warning.
- `DashboardLayout` (`appName`, `nav`, `account` (`email`, `name?`), `helpHref`, `creditsHref`, `securityHref?`, `onSignOut`, `mainId`): the 64 px header with the logo and the app's name, one link to `/`, the theme and the account menu (the name, or "Signed in as", the email, Security when `securityHref` is given, Help, Credits, Sign out); a 256 px sidebar that folds to 72 px of icons with tooltips, the choice kept under `localStorage` `bq-sidebar` (`SIDEBAR_STORAGE_KEY`); below `lg` the nav in a Sheet. The nav shows only what `filterNav` keeps, and marks the page with `aria-current`.
- `StoreLayout` (`nav`, `homeHref?` default `'/'`, `controls?`, `creditsHref`, `mainId`, `children`): the layout of the Customer app (docs/DESIGN.md DS-5.4, D-542). A 64 px header with the logo (only its mark below 640 px), the app's own `controls` and the theme; the page; a quiet footer with Credits; and below `lg` the pages of `nav` as tabs in a 64 px bar at the bottom, clear of the phone's home bar. From `lg` up the same pages are links in the header. `StoreNavItem` is `{ id, label, href, icon }`; Home comes first, and only its own path marks it.
- `ShellNavItem`: `{ id, label, href?, icon?, badge?, permission?, under?, children? }`; a group has `children`, `badge` is a `Badge` after the label, such as how many wait (its words are in the link's name, folded too), and `under` names the paths whose pages also mark the item, such as `/sub-districts` for an item at `/`.
- Route handles (`ShellRouteHandle`): `{ title?, permission? }`. `pageTitle(matches, app)` gives "Page · App" from the deepest title; `routePermissions(matches)` every permission of the matched routes, each once.
- `RouteAnnouncer`, `SkipLink`, `DemoStrip` and `MAIN_ID` (`'main'`): the parts `AppRoot` uses. A new page moves focus to its `h1` and says its title (DS-8.7), also after a menu or a sheet that gives focus back as it closes; not on the first load and not when only the query changes.

The wake screen (D-349):

- `WakeGate` (`url`, `appName`, `children`, `events?`, `timing?`, `ping?`, `top?`, `wake?`): before the first answer of `/wake` the app is not mounted, so it calls nothing. 1.5 s of only a thin bar, then "Starting up" with a progress bar, a try every 2 s growing to 10 s, and "Try again" after 150 s (`WAKE_TIMING`). While the tab is seen and something was done in the last 30 minutes, a quiet ping every 10 minutes, and one on coming back, however long the rest was: to the tab, or with the first act in a tab whose ping rested; that one waits 5 s for its answer (`WAKE_PING`; `ping={false}` stops it). The interval `/wake` says (`pingMinutes`) wins over `everyMs`, and its `0` stops the ping until the next wake (D-523); `wake` gives a `WakeAnswer`. A failed ping brings the screen back at the next act; the client's `onServerAsleep` brings it at once. A ping that failed without a network (`navigator.onLine`) says nothing of the server: the app stays readable. The second time the app stays mounted under the screen, so what was typed is kept: the screen is then a native modal `<dialog>`, over an open dialog and the toasts too, with everything under it inert, and only the server's answer closes it.
- `wakeProgress(elapsedMs)`: the estimate the bar shows, about 90% at a minute and never 100%.

The idle warning (D-181, DS-6.10):

- `IdleWatcher` (`idleExpiresAt`, `endsAt?`, `onTouch`, `onIdleTimeout`, `onSignOut`, `timing?`): two minutes before the end, a dialog counts down with "Stay signed in" and "Sign out". With `endsAt`, the session's last moment (12 hours for staff, 30 days for a seller), no act moves the end past it: 10 minutes before it `SessionLimitNotice` says when it ends, and once the end without an act is that moment, the warning says "Your session is ending" with "Sign out" and "OK", and no "Stay signed in" (D-504). An act tells the server through `onTouch` at most every 5 minutes (`touchEveryMs`), the session route's own call being the first; `onTouch` may give the new end time. A call that fails moves nothing: "Stay signed in" closes the warning only once `onTouch` has answered, and says so when it did not; a press in time is waited for, also past the end, in every tab of the app and for at most a minute (`stayWaitMs`). `onIdleTimeout` is the end of the time, `onSignOut` the "Sign out" of the warning: the person's own sign-out while the session still lives. The clock is looked at every 10 seconds too, so after the computer's sleep the warning or the end comes within that time. The tabs of the app share the end time, the touches and "stay" over `BroadcastChannel` `bq-activity`, only times, never data. A screen reader hears "2 minutes left" and "1 minute left", not every second. `IDLE_TIMING` holds the staff's numbers; an app whose session lives longer without an act gives its own `timing` (`idleMs`).
- `IdleWarning` (`isOpen`, `secondsLeft`, `onStay`, `onSignOut`, `canStay?`, `staying?`, `onClose?`) and `SessionLimitNotice` (`isOpen`, `endsAt`, `onClose`): the dialogs alone.
- `ActivityProvider`, `useActivity()` and `createActivityTracker(clock)`: the person's acts (`pointerdown`, `keydown`, `wheel`, `touchstart`; not a scroll, which code also makes) for the wake ping and the idle warning; `AppRoot` puts one in.

Errors and banners (DS-6.6 to DS-6.8):

- `ErrorState` (`error` from `toUiError`, `onRetry?`, `headingLevel?`, `actions?`): the kind's title (`ERROR_TITLES`), the server's message and its Ref. "Try again" only when `error.canRetry`; a 409 offers "Show the latest"; a 429 or 503 waits for `Retry-After` with a countdown; a 426 reloads.
- `ReadProblem` (`page` from `useQuery`, `route`, `what` such as "The settings"): a read that failed, above what it is for, with "Try again"; nothing while the read is well. When an earlier read gave something, the page keeps it, and the message says that it is from before. A page returns `ErrorState` in its place only on `isLoadingError`: on `isError` it would also take off an open dialog and what is typed in it.
- `RouteError` (`page?`): the `errorElement` of a pathless route around a layout's pages. A loader only reads, so "Try again" shows for every API error that can pass (`PASSING_ERROR_KINDS`), and loads the page again; a 404 response shows `NotFoundState`. Any other error is the page's own code, which broke or did not come (the network, or a new version of the app): `PageNotLoaded`, and the reporter hears of it. Never the error's own text. With `page` it brings its own `<main>`: put one more above the layout and the pages outside it, below `AppRoot`, or a layout whose chunk does not come ends in the router's own error screen.
- `PageNotLoaded`: a whole page that did not load, with "Load again", which asks for the page's files past the browser's cache (5 s at most) and loads the app anew; never by itself. It needs no API client, so an app with a small first load has it too.
- `RefCopy` (`requestId`): "Ref: req_…" with a copy button; a blocked clipboard selects the Ref instead.
- `PermissionDenied` (`permission?`, `askWho?`, `headingLevel?`, `homeHref?`) and `NotFoundState`: a page the person cannot open names the permission and who gives it; something not there, or outside their scope, says only "Not found".
- `UpdateBanner`, `PausedBanner` (the server's message) and `OfflineBanner`; `useOnline()`. `createShellEvents()` is the store the API client tells: `appOutdated`, `serverAsleep`, `subscribe` and `snapshot`.
- `useRetryCountdown(seconds, clock?)`: the seconds left of a `Retry-After`.

The errors the server hears of, and Help (D-505):

- `createErrorReporter` (`send`, `appVersion`, `route`, `clock?`, `limit?` default `CLIENT_ERRORS_PER_PAGE_LOAD` (10), `pageLoadId?`): `report(error)`, `reportViolation(event)` and `install(target?)`, which listens to `error`, `unhandledrejection` and `securitypolicyviolation` and gives back the function that stops it. Each report is the logs route's `clientErrorBody`: the page load's id, the route's template, a short type and a cleaned message. One error goes once, a failed send says nothing, and a CSP block names only its directive and origin. Give it to `AppRoot` as `reporter`; `useErrorReporter()` reads it.
- `cleanErrorText(text, maxLength)`: the text cut first (an address the cut goes through is left out whole), then emails, long tokens, a URL's query and fragment, `Bearer` values, JWTs, recovery codes, phone numbers and long numbers masked.
- `routeTemplate(matches)`: the matched routes' paths joined, such as `/orders/:id`, never the ids themselves.
- `HelpPage` (`appName`, `host`, `signInHelp`, `children?` of `HelpTopic`, `reportHref?`) and `HelpTopic` (`title`, `children`): the one Help page of the dashboard apps: "In <App>", "Signing in", the app's one address, and "Report a security problem".
- `LIVE_GATEWAY_ORIGIN`, `LAPTOP_GATEWAY_ORIGIN`, `SECURITY_REPORT_URL` and `SECURITY_TXT_PATH` (also from `./vite`).
- From `./vite`: `securityTxt({ host, contact?, clock? })`, a build plugin that writes `/.well-known/security.txt` (Contact, an Expires 364 days on, Canonical), and `securityTxtText` for its text; `gatewayProxy({ app, envFile, target? })`, the dev server's `/api` proxy with `EDGE_SECRET_HEADER` from the gateway's `GATEWAY_APP_SECRETS`; `dashboardAppConfig({ app, host, configUrl, command, gatewayOrigin? })`, the whole config of a dashboard app in `frontend/<app>/` but React's and Tailwind's plugins: the two plugins above, `__BQ_APP_VERSION__` (its `package.json`) and `__BQ_WAKE_URL__`, the build and the dev server's proxy. A build calls live's gateway, or the one of the environment's `BQ_GATEWAY_ORIGIN` (D-550).

The rest:

- `CreditsPage` (`children`: the credits of the packages the app uses) and `FontCredits`: the one Credits page (DS-6.15), with the fonts of `frontend-styles` and the trademark line.
- `Card` (`title`, `index`, `id?`, `headingLevel?`, `aside?`): a card of a dashboard page with its heading, rising in after the one before it. `Choices` (`label`, `items` of `ChoiceItem`, `countLabel?`): the tabs or the filter of a page, as links, so the address keeps them.
- `safeReturnTo(value, signIn?)`, `signInPath(returnTo, signIn?)`, `readReturnTo(search, signIn?)` and `RETURN_TO_PARAM`: the page to come back to after sign-in, only a path of this app (never another host, `//`, a backslash or a control character).
- `THEME_BOOT_SCRIPT` and `THEME_BOOT_SCRIPT_HASH` (also from `./vite` with `themeBoot()`): the inline script that puts the saved theme on `<html>`, and its CSP hash.

## Development

- `npm test -w @beautinique/frontend-app-shell`: the unit tests with coverage (jsdom, fake timers for the wake screen and the idle warning).
- `npm run test:browser -w @beautinique/frontend-app-shell`: the playground in Chromium (port 4317), with axe in all four themes, reflow, focus, reduced motion and the flows.
- `npm run playground -w @beautinique/frontend-app-shell`: the playground (port 5179), a mock of a staff app with a Vite mock of `/wake`; add `?slow` to the address to see the wake screen.

## Visibility

Really: **public**. It is the screens' frame: layout, wake screen, error states and banners. It holds no secret, no key and no business rule; the permissions it reads only hide, and the server decides on every call. Every package is published publicly (D-445); this is only to understand it.
