import { ApiError, type ClientResponse } from '@beautinique/shared-contracts';

/** What came of a refresh of the session. */
export type Renewal =
  | { readonly result: 'renewed' }
  | { readonly result: 'ended' }
  /** The server could not say (no answer, busy, a limit): the session may still be good. */
  | { readonly result: 'unknown'; readonly answer: ClientResponse | ApiError };

export interface SessionGuard {
  /** Refreshes the session once for every call that is waiting. */
  renew(): Promise<Renewal>;
}

/**
 * One refresh at a time (SR-028): calls that get a 401 together wait for the same refresh, since
 * two refreshes with the same refresh token look like a stolen token and close the whole family.
 * Only a refresh that the server refuses (401 or 403) ends the session, and `onEnd` is told once
 * for it; a refresh that got no answer leaves the session as it is.
 */
export function createSessionGuard(
  refresh: (() => Promise<ClientResponse>) | undefined,
  onEnd: () => void,
): SessionGuard {
  let pending: Promise<Renewal> | undefined;

  async function run(): Promise<Renewal> {
    let answer: ClientResponse | undefined;
    if (refresh !== undefined) {
      try {
        answer = await refresh();
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        return { result: 'unknown', answer: error };
      }
      if (answer.status >= 200 && answer.status < 300) return { result: 'renewed' };
      if (answer.status !== 401 && answer.status !== 403) return { result: 'unknown', answer };
    }
    onEnd();
    return { result: 'ended' };
  }

  return {
    renew() {
      // `finally` runs after `pending` is set, even when `run` ends without waiting.
      pending ??= run().finally(() => {
        pending = undefined;
      });
      return pending;
    },
  };
}
