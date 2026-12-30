import { NO_WORD_KINDS, toUiError, type UiError } from '@beautinique/frontend-api-client';
import { useState } from 'react';

import { useReadSellersAgain } from './provider.tsx';

export interface Answering {
  isPending: boolean;
  /** Why the last answer was not taken. */
  failure: UiError | undefined;
  /** Sends an answer; true once the server took it. */
  send: (route: Parameters<typeof toUiError>[1], act: () => Promise<unknown>) => Promise<boolean>;
}

/**
 * Sends an answer to a seller. Whatever comes of it, what the pages show is read again when it may
 * have changed: after the answer, when somebody else was first, and when no word came back.
 */
export function useAnswer(): Answering {
  const readAgain = useReadSellersAgain();
  const [isPending, setPending] = useState(false);
  const [failure, setFailure] = useState<UiError>();
  return {
    isPending,
    failure,
    send: async (route, act) => {
      setPending(true);
      setFailure(undefined);
      try {
        await act();
        void readAgain();
        return true;
      } catch (error) {
        const failed = toUiError(error, route);
        setFailure(failed);
        if (failed.kind === 'conflict' || NO_WORD_KINDS.has(failed.kind)) await readAgain();
        return false;
      } finally {
        setPending(false);
      }
    },
  };
}
