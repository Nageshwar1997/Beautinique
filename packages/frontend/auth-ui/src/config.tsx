import { clientWithRoutes, serverClockOf, type ApiClient } from '@beautinique/frontend-api-client';
import type { ToastQueue } from '@beautinique/frontend-components';
import { systemClock, type Clock } from '@beautinique/shared-clock';
import type { AnyRoute, PasswordApp } from '@beautinique/shared-contracts';
import { createContext, useContext, useMemo, useRef, type ReactNode } from 'react';

import type { DashboardAuthClient } from './client.ts';
import { dashboardFamilyOf, type DashboardFamily } from './family.ts';
import type { SessionEvents } from './session-events.ts';

/** The pages of the sign-in and the session (D-504 rule 8). */
export const AUTH_PATHS = Object.freeze({
  signIn: '/sign-in',
  setup: '/setup',
  resetPassword: '/reset-password',
  security: '/account/security',
  /** Only in the apps whose people make their own account (D-551). */
  signUp: '/sign-up',
  /** The app's Data notice, in the same apps (D-551 rule 4). */
  dataNotice: '/data-notice',
});

/** Why the sign-in page opened, said above its form. */
export type SignInNotice =
  | 'ready'
  | 'maybeReady'
  | 'maybeJoined'
  | 'reset'
  | 'maybeReset'
  | 'idle'
  | 'limit'
  | 'ended'
  | 'otherDevice';

/** What one page leaves for the next: in memory only, never in the URL or the history. */
export interface SignInHandoff {
  email?: string;
  notice?: SignInNotice;
}

/** One thing the app does, on the sign-in pages' brand panel (D-516). */
export interface AuthPitchPoint {
  /** An icon of `frontend-icons`, at 20 px. */
  icon: ReactNode;
  title: string;
  text: string;
}

/** What the app is for, beside the sign-in, the setup and the reset on wide screens (D-516). */
export interface AuthPitch {
  /** A short line, such as "Run Beautinique from one place." */
  headline: string;
  /** Up to three. */
  points: readonly AuthPitchPoint[];
}

export interface DashboardAuthConfig {
  /** The app: its session's token is for this app only (SR-031). */
  app: PasswordApp;
  /** The app's name, such as "Master". */
  appName: string;
  /** The app's own host, such as `beautinique-master.vercel.app`, on the sign-in pages (DS-5.10). */
  host: string;
  /** The app's headline and points on the brand panel; without it the panel shows the brand only. */
  pitch?: AuthPitch;
  /** The app's one API client, with `DASHBOARD_AUTH_ROUTES` among its routes. */
  client: DashboardAuthClient;
  /** From `createSessionEvents()`, whose `sessionEnded` the client was given as `onSessionEnd`. */
  events: SessionEvents;
  /** The app's toasts (its `ToastRegion` shows them): "Verified for 5 minutes", few codes left. */
  toasts: ToastQueue;
  /**
   * The app's own stores, cleared with the query cache and the toasts at every end of a session
   * (SR-095).
   */
  onClear?: () => void;
  /**
   * The server's time on this device (D-507): the step-up, the session's last moment and the waits
   * of the sign-in pages.
   * @default the client's `serverClockOf(client)`, the same clock `AppRoot` gets
   */
  clock?: Clock;
}

export interface DashboardAuth extends Omit<DashboardAuthConfig, 'clock' | 'onClear'> {
  /** Whose app it is: staff, or a partner such as a seller. */
  family: DashboardFamily;
  clock: Clock;
  /** Closes every toast and clears the app's own stores. */
  onClear: () => void;
  /** Leave a note for the next page. */
  handOff: (handoff: SignInHandoff) => void;
  /** The note, as it is: read it once, on the first render. */
  peekHandoff: () => SignInHandoff;
  /** Forget the note, once the page has it. */
  clearHandoff: () => void;
}

const DashboardAuthContext = createContext<DashboardAuth | null>(null);

export interface DashboardAuthProviderProps {
  config: DashboardAuthConfig;
  children: ReactNode;
}

const nothing = () => undefined;

/** Around the app's router: what the sign-in pages and the session need. */
export function DashboardAuthProvider({ config, children }: DashboardAuthProviderProps) {
  const handoff = useRef<SignInHandoff>({});
  const {
    app,
    appName,
    host,
    pitch,
    client,
    events,
    toasts,
    onClear = nothing,
    clock = serverClockOf(client) ?? systemClock,
  } = config;
  const value = useMemo<DashboardAuth>(
    () => ({
      app,
      family: dashboardFamilyOf(app),
      appName,
      host,
      ...(pitch === undefined ? {} : { pitch }),
      client,
      events,
      toasts,
      onClear: () => {
        // The toasts are the last account's too (SR-095).
        for (const { id } of toasts.getSnapshot()) toasts.close(id);
        onClear();
      },
      clock,
      handOff: (next) => {
        handoff.current = next;
      },
      peekHandoff: () => handoff.current,
      clearHandoff: () => {
        handoff.current = {};
      },
    }),
    [app, appName, host, pitch, client, events, toasts, onClear, clock],
  );
  return <DashboardAuthContext.Provider value={value}>{children}</DashboardAuthContext.Provider>;
}

/** The sign-in's settings; only under `DashboardAuthProvider`. */
export function useDashboardAuth(): DashboardAuth {
  const auth = useContext(DashboardAuthContext);
  if (auth === null)
    throw new Error('useDashboardAuth needs a DashboardAuthProvider around the router.');
  return auth;
}

/**
 * The app's one client with `routes`: those of the pages that load after the first load, whose
 * contracts come with them (DS-10.9, D-506). `routes` is made once, outside the component.
 */
export function usePagesClient<const Routes extends Readonly<Record<string, AnyRoute>>>(
  routes: Routes,
): ApiClient<Routes> {
  const { client } = useDashboardAuth();
  return useMemo(() => clientWithRoutes(client, routes), [client, routes]);
}
