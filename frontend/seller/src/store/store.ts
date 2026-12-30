import { toUiError, type UiErrorKind } from '@beautinique/frontend-api-client';
import type { BadgeTone } from '@beautinique/frontend-components';
import type { SellerStore, StoreState, StoreStateStatus } from '@beautinique/shared-contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useSellerClient } from '../seller.tsx';

// The store of an approved seller (D-553 rules 7 and 10), as Home and the pages of its states read
// and keep it.

/** Approved, and the store is a moment behind: its owner's role comes just after (D-553 rule 7). */
const NOT_YET: ReadonlySet<UiErrorKind> = new Set(['forbidden', 'not-found']);
const isNotYet = (error: Error | null) => error !== null && NOT_YET.has(toUiError(error).kind);
const ASK_AGAIN_MS = 5000;

export function useStore() {
  const client = useSellerClient();
  const page = useQuery({
    ...client.store.query(),
    refetchInterval: (query) => (isNotYet(query.state.error) ? ASK_AGAIN_MS : false),
  });
  return { page, isOpening: page.isLoadingError && isNotYet(page.error) };
}

/** Puts an answer about one state on every page. */
export function useKeepState() {
  const client = useSellerClient();
  const queryClient = useQueryClient();
  const { queryKey } = client.store.query();
  return {
    keep: (next: StoreState) => {
      // A read that is on its way is older than this, and would put the old one back.
      void queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<SellerStore>(
        queryKey,
        (store) =>
          store && {
            ...store,
            states: store.states.map((one) =>
              // Two answers may cross: the one that counts more changes is the newer.
              one.stateCode === next.stateCode && one.version <= next.version ? next : one,
            ),
          },
      );
    },
    readAgain: () => queryClient.invalidateQueries({ queryKey }),
  };
}

export const statePath = (stateCode: number) => `/states/${String(stateCode)}`;

export const STATE_WORDS: Readonly<Record<StoreStateStatus, { label: string; tone: BadgeTone }>> =
  Object.freeze({
    toDo: { label: 'Not added', tone: 'neutral' },
    submitted: { label: 'With Seller Ops', tone: 'info' },
    rejected: { label: 'Sent back', tone: 'error' },
    approved: { label: 'Added', tone: 'success' },
  });
