// First: zod without eval, before the contracts make a schema (see no-eval.ts).
import './no-eval.ts';
import {
  createApiClient,
  serverClockOf,
  toUiError,
  type ApiClient,
} from '@beautinique/frontend-api-client';
import type { ClientErrorReport, ShellEvents } from '@beautinique/frontend-app-shell';
import { istDay, istDayStart, nextIstDay, systemClock } from '@beautinique/shared-clock';
import { logisticsRoutes, logsRoutes, type PincodeCheck } from '@beautinique/shared-contracts';

import { APP } from './app.ts';
import type { CheckAnswer } from './place.tsx';

// Everything that talks to the API: the client, its axios, the contracts and zod. `main.tsx` imports
// it at once, but as a chunk of its own, so the first load stays small (D-542 rule 1). Nothing else
// in the app may import a value from the contracts or the API client: types only.

/** Every route the Customer app calls: the public check of a pincode, and its own errors (SR-099). */
export const CUSTOMER_ROUTES = Object.freeze({
  clientErrors: logsRoutes.clientErrors,
  pincodeCheck: logisticsRoutes.pincodeCheck,
});

export type CustomerClient = ApiClient<typeof CUSTOMER_ROUTES>;

export interface CustomerClientOptions {
  appVersion: string;
  /** The shell's store: a 426 (an old app) and a sleeping server. */
  shellEvents: ShellEvents;
  /** Where `/api` is. @default the app's own origin (Vercel's rewrite, Vite's proxy) */
  baseUrl?: string;
}

/** The app's API client: on the app's own origin, whose `/api` goes to the gateway (D-480). */
export function createCustomerClient({
  appVersion,
  shellEvents,
  baseUrl,
}: CustomerClientOptions): CustomerClient {
  return createApiClient({
    app: APP,
    appVersion,
    routes: CUSTOMER_ROUTES,
    onAppOutdated: shellEvents.appOutdated,
    onServerAsleep: shellEvents.serverAsleep,
    ...(baseUrl === undefined ? {} : { baseUrl }),
  });
}

/**
 * How long the words of an answer stay true: until the first cut-off in it, or the next midnight in
 * India, when "today" and "tomorrow" move on. `null` when it has no delivery day at all.
 */
export function goodForMs(check: PincodeCheck, now: Date): number | null {
  if (check.status !== 'known') return null;
  const cutOffs = check.states.flatMap(({ delivery }) =>
    delivery?.promise ? [Date.parse(delivery.promise.orderBefore)] : [],
  );
  if (cutOffs.length === 0) return null;
  const midnight = istDayStart(nextIstDay(istDay(now))).getTime();
  return Math.max(0, Math.min(midnight, ...cutOffs) - now.getTime());
}

/** What the rest of the app asks of the API. */
export interface CustomerData {
  /** Asks about a pincode; a failure is an answer too, in the words of the error map. */
  checkPincode: (pincode: string) => Promise<CheckAnswer>;
  sendError: (report: ClientErrorReport) => Promise<unknown>;
}

export function createData(client: CustomerClient): CustomerData {
  // The server's time from every answer (D-507): "today" is its day, not a wrong device's.
  const clock = serverClockOf(client) ?? systemClock;
  return {
    checkPincode: async (pincode) => {
      try {
        const check = await client.pincodeCheck({ params: { pincode } });
        const at = clock.now();
        return { ok: true, check, at, goodForMs: goodForMs(check, at) };
      } catch (error) {
        return { ok: false, error: toUiError(error, CUSTOMER_ROUTES.pincodeCheck) };
      }
    },
    sendError: (body) => client.clientErrors({ body }),
  };
}
