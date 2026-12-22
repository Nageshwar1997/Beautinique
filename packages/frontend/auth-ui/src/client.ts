import type { ApiClient } from '@beautinique/frontend-api-client';
import { identityRoutes, type RouteOutput, type STAFF_APPS } from '@beautinique/shared-contracts';

import { MY_DEVICES_ROUTES } from './my-devices.tsx';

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
