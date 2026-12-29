import { useCallback, useEffect, useRef, useState } from 'react';

import type { DashboardAuthClient } from './client.ts';
import { useDashboardAuth } from './config.tsx';

// The person's own sign-out while the server has not answered it. The session's cookies are
// HttpOnly, so only the server's answer takes them away: until then this browser can still open the
// account. The mark stays in the browser, over a restart of it too, and the next visit finishes the
// sign-out before it opens anything. It says nothing of who it was (CR-28, SR-027).
const MARK = 'bq-signing-out';

/** Where the browser keeps nothing (storage blocked or full), the mark lasts as long as the page. */
let unsaved = false;

export function isSigningOut(): boolean {
  try {
    return unsaved || localStorage.getItem(MARK) !== null;
  } catch {
    return unsaved;
  }
}

/** The person signed out: `/sign-in` sends it, and nothing of the account opens before the answer. */
export function markSigningOut(): void {
  try {
    localStorage.setItem(MARK, '1');
  } catch {
    unsaved = true;
  }
}

/** The server answered, or a new sign-in took the old session's place. */
export function markSignedOut(): void {
  unsaved = false;
  try {
    localStorage.removeItem(MARK);
  } catch {
    // Nothing was kept, so nothing is left behind.
  }
}

/** Sends the person's sign-out: the mark is there before the call and goes with the answer. */
async function sendSignOut(client: DashboardAuthClient, signal?: AbortSignal): Promise<void> {
  markSigningOut();
  await client.signOut({}, signal === undefined ? {} : { signal });
  markSignedOut();
}

export interface UnfinishedSignOut {
  /** `undefined`: there is none, or it is finished. */
  state: 'trying' | 'failed' | undefined;
  tryAgain: () => void;
}

/** Finishes a marked sign-out: as the page opens, when the network is back, and when asked. */
export function useUnfinishedSignOut(): UnfinishedSignOut {
  const { client } = useDashboardAuth();
  const [state, setState] = useState<UnfinishedSignOut['state']>(() =>
    isSigningOut() ? 'trying' : undefined,
  );
  const sent = useRef<AbortController>(undefined);
  const tryAgain = useCallback(() => {
    // The answer of an older try is not waited for: it would take a newer session's cookies away.
    sent.current?.abort();
    // Another tab finished it, or someone signed in there since: that session stays.
    if (!isSigningOut()) {
      setState(undefined);
      return;
    }
    const { signal } = (sent.current = new AbortController());
    setState('trying');
    sendSignOut(client, signal).then(
      () => {
        setState(undefined);
      },
      () => {
        if (!signal.aborted) setState('failed');
      },
    );
  }, [client]);
  const open = state !== undefined;
  useEffect(() => {
    if (!open) return;
    tryAgain();
    const onStorage = () => {
      if (!isSigningOut()) tryAgain();
    };
    window.addEventListener('online', tryAgain);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', tryAgain);
      window.removeEventListener('storage', onStorage);
    };
  }, [open, tryAgain]);
  return { state, tryAgain };
}
