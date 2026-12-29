// The end of a session, outside React (D-504 rule 6): the API client says a refresh was refused,
// and the tabs of the app tell each other "signed out". The message carries nothing about the
// person, only whether another device did it (D-535): each tab clears its own cache and stores and
// goes to sign-in.

import type { identityErrors } from '@beautinique/shared-contracts';

type IdentityErrorCode = keyof typeof identityErrors;

/** The `BroadcastChannel` the tabs of one app share for the session's end. */
export const SESSION_CHANNEL = 'bq-session';

/** The one message on the channel. */
export interface SessionMessage {
  kind: 'signedOut';
  /** The session was signed out from another device's "My devices" (D-535 rule 3). */
  byOtherDevice?: true;
}

/** What is known of why a session ended. */
export interface SessionEndCause {
  /** Another device of the account signed it out (D-535 rule 3). */
  byOtherDevice: boolean;
}

/** The refused refresh's code when another device ended the session. */
const SIGNED_OUT_ELSEWHERE: IdentityErrorCode = 'IDENTITY_SIGNED_OUT_ELSEWHERE';

export interface SessionEvents {
  /** For `createApiClient({ onSessionEnd })`: the server refused the refresh, with its code. */
  sessionEnded: (code?: string) => void;
  /** Told when the API client ends the session in this tab. */
  onSessionEnded: (listener: (end: SessionEndCause) => void) => () => void;
  /** Tell the other tabs: a sign-out here, or a new sign-in that replaced the session. */
  broadcastSignedOut: (cause?: SessionEndCause) => void;
  /** Told when another tab of the app signed out or signed in again. */
  onSignedOutElsewhere: (listener: (end: SessionEndCause) => void) => () => void;
  /** Closes the channel (tests, and an app that unmounts for good). */
  close: () => void;
}

const isSignedOut = (data: unknown): data is SessionMessage =>
  typeof data === 'object' &&
  data !== null &&
  (data as Record<string, unknown>)['kind'] === 'signedOut';

/**
 * The store of the session's end; one per app, made before the first render, so its
 * `sessionEnded` goes to `createApiClient` and the store to `DashboardAuthProvider`. One channel per
 * tab: a tab never hears its own message.
 */
export function createSessionEvents(): SessionEvents {
  const ended = new Set<(end: SessionEndCause) => void>();
  const elsewhere = new Set<(end: SessionEndCause) => void>();
  let channel: BroadcastChannel | null = null;

  const open = (): BroadcastChannel | null => {
    if (channel !== null) return channel;
    if (typeof BroadcastChannel === 'undefined') return null;
    channel = new BroadcastChannel(SESSION_CHANNEL);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (!isSignedOut(event.data)) return;
      const end = { byOtherDevice: event.data.byOtherDevice === true };
      for (const listener of [...elsewhere]) listener(end);
    };
    return channel;
  };

  const listen = (
    set: Set<(end: SessionEndCause) => void>,
    listener: (end: SessionEndCause) => void,
  ) => {
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  };

  return {
    sessionEnded: (code) => {
      const end = { byOtherDevice: code === SIGNED_OUT_ELSEWHERE };
      for (const listener of [...ended]) listener(end);
    },
    onSessionEnded: (listener) => listen(ended, listener),
    broadcastSignedOut: (cause) => {
      const message: SessionMessage = {
        kind: 'signedOut',
        ...(cause?.byOtherDevice === true ? { byOtherDevice: true } : {}),
      };
      open()?.postMessage(message);
    },
    onSignedOutElsewhere: (listener) => {
      open();
      return listen(elsewhere, listener);
    },
    close: () => {
      channel?.close();
      channel = null;
      ended.clear();
      elsewhere.clear();
    },
  };
}
