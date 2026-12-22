import { ApiError, errorBodySchema, type ClientResponse } from '@beautinique/shared-contracts';

/** What came of a refresh of the session. */
export type Renewal =
  | { readonly result: 'renewed' }
  /** `code`: the error of the refused refresh, which may say why the session ended. */
  | { readonly result: 'ended'; readonly code?: string }
  /** The server could not say (no answer, busy, a limit): the session may still be good. */
  | { readonly result: 'unknown'; readonly answer: ClientResponse | ApiError };

export interface SessionGuard {
  /** Where the session is now: taken when a call is sent, and given back with its 401. */
  mark(): number;
  /** A call sent at `sentAt` got a 401: refresh once for all the calls that wait. */
  renew(sentAt: number): Promise<Renewal>;
  /** A call sent at `sentAt` got a 401 even after a good refresh: the session is over. */
  end(sentAt: number): void;
}

/**
 * One refresh at a time (SR-028): calls that get a 401 together wait for the same refresh, since
 * two refreshes with the same refresh token look like a stolen token and close the whole family.
 * A call sent before a refresh ended, whose 401 comes only after it, takes that refresh's outcome
 * instead of starting another. Only a refresh that the server refuses (401 or 403) ends the
 * session, and `onEnd` is told once for it, with the refusal's error code; a refresh that got no
 * answer leaves the session as it is.
 */
export function createSessionGuard(
  refresh: (() => Promise<ClientResponse>) | undefined,
  onEnd: (code?: string) => void,
): SessionGuard {
  // Counts the refreshes (and ends) that have finished; `last` is the latest one's outcome.
  let generation = 0;
  let last: Renewal = { result: 'renewed' };
  let pending: Promise<Renewal> | undefined;

  function settle(outcome: Renewal): Renewal {
    generation += 1;
    last = outcome;
    if (outcome.result === 'ended') onEnd(outcome.code);
    return outcome;
  }

  async function run(): Promise<Renewal> {
    if (refresh === undefined) return { result: 'ended' };
    let answer: ClientResponse;
    try {
      answer = await refresh();
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      return { result: 'unknown', answer: error };
    }
    if (answer.status >= 200 && answer.status < 300) return { result: 'renewed' };
    if (answer.status === 401 || answer.status === 403) {
      const refusal = errorBodySchema.safeParse(answer.body);
      return { result: 'ended', ...(refusal.success ? { code: refusal.data.error.code } : {}) };
    }
    return { result: 'unknown', answer };
  }

  return {
    mark: () => generation,
    renew(sentAt) {
      if (pending !== undefined) return pending;
      // A refresh ended after this call was sent: its 401 is that old session's, already handled.
      if (sentAt < generation && last.result !== 'unknown') return Promise.resolve(last);
      // `finally` runs after `pending` is set, even when `run` ends without waiting.
      pending = run()
        .then(settle)
        .finally(() => {
          pending = undefined;
        });
      return pending;
    },
    end(sentAt) {
      if (sentAt < generation && last.result === 'ended') return;
      settle({ result: 'ended' });
    },
  };
}
