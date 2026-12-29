import { createApiClient, type ApiClient } from '@beautinique/frontend-api-client';
import type { ShellEvents } from '@beautinique/frontend-app-shell';
import {
  identityRoutes,
  logsRoutes,
  type AnyRoute,
  type RouteOutput,
  type STAFF_APPS,
} from '@beautinique/shared-contracts';

import { MY_DEVICES_ROUTES } from './my-devices.tsx';
import type { SessionEvents } from './session-events.ts';

/** A staff app: its session's token is for that app only (SR-031). */
export type StaffApp = (typeof STAFF_APPS)[number];

/**
 * The identity routes of the staff sign-in and session (D-498, D-504), and of "My devices" on the
 * security page (D-535). The app puts them in its one
 * client (docs/RULES.md CR-27) next to its own routes, and `STAFF_REFRESH_ROUTE` as its
 * `refreshRoute`, so a 401 refreshes once and a refused refresh ends the session (D-477).
 */
export const STAFF_AUTH_ROUTES = Object.freeze({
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
export const STAFF_REFRESH_ROUTE = identityRoutes.session.refresh;

export type StaffAuthRoutes = typeof STAFF_AUTH_ROUTES;

/** The app's client, or any client that has these routes among its own. */
export type StaffAuthClient = ApiClient<StaffAuthRoutes>;

/** The session route's answer: kept only in memory, in the query cache (D-498). */
export type CurrentSession = RouteOutput<StaffAuthRoutes['currentSession']>;

/** What every staff app calls: the sign-in and the session, and the app's own errors (SR-099). */
export const STAFF_APP_ROUTES = Object.freeze({
  ...STAFF_AUTH_ROUTES,
  clientErrors: logsRoutes.clientErrors,
});

/** The app's client, or any client that has `STAFF_APP_ROUTES` among its own. */
export type StaffAppClient = ApiClient<typeof STAFF_APP_ROUTES>;

/** What `startStaffApp` gives the app's client. */
export interface StaffClientParts {
  appVersion: string;
  /** The session's store: a refresh that fails ends the session in every tab. */
  sessionEvents: SessionEvents;
  /** The shell's store: a 426 (an old app) and a sleeping server. */
  shellEvents: ShellEvents;
  /** Where `/api` is. @default the app's own origin (Vercel's rewrite, Vite's proxy) */
  baseUrl?: string;
}

export interface StaffClientOptions<
  Routes extends Readonly<Record<string, AnyRoute>>,
> extends StaffClientParts {
  app: StaffApp;
  /** Every route the app calls, `STAFF_APP_ROUTES` among them. */
  routes: Routes;
}

/** A staff app's one API client: on the app's own origin, whose `/api` goes to the gateway (D-480). */
export function createStaffClient<const Routes extends Readonly<Record<string, AnyRoute>>>({
  app,
  routes,
  appVersion,
  sessionEvents,
  shellEvents,
  baseUrl,
}: StaffClientOptions<Routes>): ApiClient<Routes> {
  return createApiClient({
    app,
    appVersion,
    routes,
    refreshRoute: STAFF_REFRESH_ROUTE,
    onSessionEnd: sessionEvents.sessionEnded,
    onAppOutdated: shellEvents.appOutdated,
    onServerAsleep: shellEvents.serverAsleep,
    ...(baseUrl === undefined ? {} : { baseUrl }),
  });
}
