import type { CustomerData } from './data.ts';
import type { CheckAnswer } from './place.tsx';

/**
 * One load for everyone who asks: `load` runs once, and again only after it failed (the network was
 * away), so "Try again" can work.
 */
export function onceLoaded<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | undefined;
  return () => {
    loading ??= load().catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
    return loading;
  };
}

const NOT_LOADED = 'This part of the store did not load. Check your connection and try again.';

/**
 * Asks about a pincode through the data chunk, waiting for it when the person was faster (D-542 rule
 * 1). A chunk that does not come is an answer like any other failure.
 */
export function pincodeAsker(data: () => Promise<Pick<CustomerData, 'checkPincode'>>) {
  return async (pincode: string): Promise<CheckAnswer> => {
    let ready: Pick<CustomerData, 'checkPincode'>;
    try {
      ready = await data();
    } catch {
      return {
        ok: false,
        error: {
          kind: 'offline',
          message: NOT_LOADED,
          requestId: undefined,
          fieldErrors: {},
          retryAfterSeconds: undefined,
          canRetry: true,
        },
      };
    }
    return ready.checkPincode(pincode);
  };
}
