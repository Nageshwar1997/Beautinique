import { createApiClient, type ApiClient } from '@beautinique/frontend-api-client';
import type { ShellEvents } from '@beautinique/frontend-app-shell';
import {
  identityRoutes,
  logsRoutes,
  type AnyRoute,
  type PasswordApp,
  type RouteOutput,
} from '@beautinique/shared-contracts';

import { MY_DEVICES_ROUTES } from './my-devices.tsx';
import type { SessionEvents } from './session-events.ts';

/**
 * The identity routes of the sign-in and the session (D-498, D-504), and of "My devices" on the
 * security page (D-535). The app puts them in its one
 * client (docs/RULES.md CR-27) next to its own routes, and `DASHBOARD_REFRESH_ROUTE` as its
 * `refreshRoute`, so a 401 refreshes once and a refused refresh ends the session (D-477).
 */
export const DASHBOARD_AUTH_ROUTES = Object.freeze({
  signInPassword: identityRoutes.signIn.password,
  signInAuthenticator: identityRoutes.signIn.authenticator,
  setupAuthenticator: identityRoutes.setup.authenticator,
  setupFinish: identityRoutes.setup.finish,
  passwordResetCode: identityRoutes.passwordReset.code,
  passwordResetFinish: identityRoutes.passwordReset.finish,
  stepUp: identityRoutes.authenticator.stepUp,
  newRecoveryCodes: identityRoutes.authenticator.recoveryCodes,
  currentSession: identityRoutes.session.current,
  signOut: identityRoutes.session.signOut,
  ...MY_DEVICES_ROUTES,
});

/** The client's `refreshRoute`: a new access token for the refresh cookie. */
export const DASHBOARD_REFRESH_ROUTE = identityRoutes.session.refresh;

export type DashboardAuthRoutes = typeof DASHBOARD_AUTH_ROUTES;

/** The routes of the sign-up (D-551), for the client of an app whose people make their own account. */
export const SIGN_UP_ROUTES = Object.freeze({
  signUpState: identityRoutes.signUp.state,
  signUpCode: identityRoutes.signUp.code,
  signUpEmail: identityRoutes.signUp.email,
  signUpFinish: identityRoutes.signUp.finish,
});

/** The app's client, or any client that has `SIGN_UP_ROUTES` among its own. */
export type SignUpClient = ApiClient<typeof SIGN_UP_ROUTES>;

/** The app's client, or any client that has these routes among its own. */
export type DashboardAuthClient = ApiClient<DashboardAuthRoutes>;

/** The session route's answer: kept only in memory, in the query cache (D-498). */
export type CurrentSession = RouteOutput<DashboardAuthRoutes['currentSession']>;

/** What every dashboard app calls: the sign-in and the session, and the app's own errors (SR-099). */
export const DASHBOARD_APP_ROUTES = Object.freeze({
  ...DASHBOARD_AUTH_ROUTES,
  clientErrors: logsRoutes.clientErrors,
});

/** The app's client, or any client that has `DASHBOARD_APP_ROUTES` among its own. */
export type DashboardAppClient = ApiClient<typeof DASHBOARD_APP_ROUTES>;

/** What `startDashboardApp` gives the app's client. */
export interface DashboardClientParts {
  appVersion: string;
  /** The session's store: a refresh that fails ends the session in every tab. */
  sessionEvents: SessionEvents;
  /** The shell's store: a 426 (an old app) and a sleeping server. */
  shellEvents: ShellEvents;
  /** Where `/api` is. @default the app's own origin (Vercel's rewrite, Vite's proxy) */
  baseUrl?: string;
}

export interface DashboardClientOptions<
  Routes extends Readonly<Record<string, AnyRoute>>,
> extends DashboardClientParts {
  app: PasswordApp;
  /** Every route the app calls, `DASHBOARD_APP_ROUTES` among them. */
  routes: Routes;
}

/** An app's one API client: on the app's own origin, whose `/api` goes to the gateway (D-480). */
export function createDashboardClient<const Routes extends Readonly<Record<string, AnyRoute>>>({
  app,
  routes,
  appVersion,
  sessionEvents,
  shellEvents,
  baseUrl,
}: DashboardClientOptions<Routes>): ApiClient<Routes> {
  return createApiClient({
    app,
    appVersion,
    routes,
    refreshRoute: DASHBOARD_REFRESH_ROUTE,
    onSessionEnd: sessionEvents.sessionEnded,
    onAppOutdated: shellEvents.appOutdated,
    onServerAsleep: shellEvents.serverAsleep,
    ...(baseUrl === undefined ? {} : { baseUrl }),
  });
}
