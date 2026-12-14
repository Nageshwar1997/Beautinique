// The end of a session, outside React (D-504 rule 6): the API client says a refresh was refused,
// and the tabs of the app tell each other "signed out". The message carries nothing about the
// person: each tab clears its own cache and stores and goes to sign-in.

/** The `BroadcastChannel` the tabs of one app share for the session's end. */
export const SESSION_CHANNEL = 'bq-session';

/** The one message on the channel. */
export interface SessionMessage {
  kind: 'signedOut';
}

export interface SessionEvents {
  /** For `createApiClient({ onSessionEnd })`: the server refused the refresh. */
  sessionEnded: () => void;
  /** Told when the API client ends the session in this tab. */
  onSessionEnded: (listener: () => void) => () => void;
  /** Tell the other tabs: a sign-out here, or a new sign-in that replaced the session. */
  broadcastSignedOut: () => void;
  /** Told when another tab of the app signed out or signed in again. */
  onSignedOutElsewhere: (listener: () => void) => () => void;
  /** Closes the channel (tests, and an app that unmounts for good). */
  close: () => void;
}

const isSignedOut = (data: unknown): data is SessionMessage =>
  typeof data === 'object' &&
  data !== null &&
  (data as Record<string, unknown>)['kind'] === 'signedOut';

/**
 * The store of the session's end; one per app, made before the first render, so its
 * `sessionEnded` goes to `createApiClient` and the store to `StaffAuthProvider`. One channel per
 * tab: a tab never hears its own message.
 */
export function createSessionEvents(): SessionEvents {
  const ended = new Set<() => void>();
  const elsewhere = new Set<() => void>();
  let channel: BroadcastChannel | null = null;

  const open = (): BroadcastChannel | null => {
    if (channel !== null) return channel;
    if (typeof BroadcastChannel === 'undefined') return null;
    channel = new BroadcastChannel(SESSION_CHANNEL);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (!isSignedOut(event.data)) return;
      for (const listener of [...elsewhere]) listener();
    };
    return channel;
  };

  const listen = (set: Set<() => void>, listener: () => void) => {
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  };

  return {
    sessionEnded: () => {
      for (const listener of [...ended]) listener();
    },
    onSessionEnded: (listener) => listen(ended, listener),
    broadcastSignedOut: () => {
      const message: SessionMessage = { kind: 'signedOut' };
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
