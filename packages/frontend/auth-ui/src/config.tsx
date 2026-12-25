import { serverClockOf } from '@beautinique/frontend-api-client';
import type { ToastQueue } from '@beautinique/frontend-components';
import { systemClock, type Clock } from '@beautinique/shared-clock';
import { createContext, useContext, useMemo, useRef, type ReactNode } from 'react';

import type { StaffApp, StaffAuthClient } from './client.ts';
import type { SessionEvents } from './session-events.ts';

/** The pages of the staff sign-in and session (D-504 rule 8). */
export const STAFF_AUTH_PATHS = Object.freeze({
  signIn: '/sign-in',
  setup: '/setup',
  resetPassword: '/reset-password',
  security: '/account/security',
});

/** Why the sign-in page opened, said above its form. */
export type SignInNotice =
  'ready' | 'maybeReady' | 'reset' | 'maybeReset' | 'idle' | 'limit' | 'ended' | 'otherDevice';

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

export interface StaffAuthConfig {
  /** The staff app: its session's token is for this app only (SR-031). */
  app: StaffApp;
  /** The app's name, such as "Master". */
  appName: string;
  /** The app's own host, such as `beautinique-master.vercel.app`, on the sign-in pages (DS-5.10). */
  host: string;
  /** The app's headline and points on the brand panel; without it the panel shows the brand only. */
  pitch?: AuthPitch;
  /** The app's one API client, with `STAFF_AUTH_ROUTES` among its routes. */
  client: StaffAuthClient;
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

export interface StaffAuth extends Omit<StaffAuthConfig, 'clock' | 'onClear'> {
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

const StaffAuthContext = createContext<StaffAuth | null>(null);

export interface StaffAuthProviderProps {
  config: StaffAuthConfig;
  children: ReactNode;
}

const nothing = () => undefined;

/** Around the app's router: what the sign-in pages and the session need. */
export function StaffAuthProvider({ config, children }: StaffAuthProviderProps) {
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
  const value = useMemo<StaffAuth>(
    () => ({
      app,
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
  return <StaffAuthContext.Provider value={value}>{children}</StaffAuthContext.Provider>;
}

/** The staff sign-in's settings; only under `StaffAuthProvider`. */
export function useStaffAuth(): StaffAuth {
  const auth = useContext(StaffAuthContext);
  if (auth === null) throw new Error('useStaffAuth needs a StaffAuthProvider around the router.');
  return auth;
}
