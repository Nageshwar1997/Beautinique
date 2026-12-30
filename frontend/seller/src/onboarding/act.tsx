import { NO_WORD_KINDS, toUiError, type UiError } from '@beautinique/frontend-api-client';
import { Alert } from '@beautinique/frontend-components';
import { useState } from 'react';

/** A call of a button, with its failure for the card; what is there is read again if it may be other. */
export function useAct(readAgain: () => Promise<unknown>) {
  const [isPending, setPending] = useState(false);
  const [failure, setFailure] = useState<UiError>();
  return {
    isPending,
    failure,
    run: async (act: () => Promise<void>) => {
      setPending(true);
      setFailure(undefined);
      try {
        await act();
      } catch (error) {
        const failed = toUiError(error);
        setFailure(failed);
        if (failed.kind === 'conflict' || NO_WORD_KINDS.has(failed.kind)) void readAgain();
      } finally {
        setPending(false);
      }
    },
  };
}

export function Failure({ failure }: { failure: UiError | undefined }) {
  if (failure === undefined) return null;
  return (
    <Alert tone="error" live title={failure.message}>
      {failure.requestId === undefined ? null : <p>Ref {failure.requestId}</p>}
    </Alert>
  );
}
