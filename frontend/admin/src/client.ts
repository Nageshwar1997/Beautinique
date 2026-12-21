import { createApiClient } from '@beautinique/frontend-api-client';
import type { ShellEvents } from '@beautinique/frontend-app-shell';
import {
  STAFF_AUTH_ROUTES,
  STAFF_REFRESH_ROUTE,
  type SessionEvents,
} from '@beautinique/frontend-auth-ui';
import { logsRoutes } from '@beautinique/shared-contracts';

import { APP } from './app.ts';

/**
 * Every route Admin calls: the staff sign-in and session, and the app's own errors (SR-099). Each
 * phase adds its pages' routes (18-app-admin ST-2 on).
 */
export const ADMIN_ROUTES = Object.freeze({
  ...STAFF_AUTH_ROUTES,
  clientErrors: logsRoutes.clientErrors,
});

export interface AdminClientOptions {
  appVersion: string;
  /** The session's store: a refresh that fails ends the session in every tab. */
  sessionEvents: SessionEvents;
  /** The shell's store: a 426 (an old app) and a sleeping server. */
  shellEvents: ShellEvents;
  /** Where `/api` is. @default the app's own origin (Vercel's rewrite, Vite's proxy) */
  baseUrl?: string;
}

/** Admin's API client: on the app's own origin, whose `/api` goes to the gateway (D-480). */
export function createAdminClient({
  appVersion,
  sessionEvents,
  shellEvents,
  baseUrl,
}: AdminClientOptions) {
  return createApiClient({
    app: APP,
    appVersion,
    routes: ADMIN_ROUTES,
    refreshRoute: STAFF_REFRESH_ROUTE,
    onSessionEnd: sessionEvents.sessionEnded,
    onAppOutdated: shellEvents.appOutdated,
    onServerAsleep: shellEvents.serverAsleep,
    ...(baseUrl === undefined ? {} : { baseUrl }),
  });
}

export type AdminClient = ReturnType<typeof createAdminClient>;
