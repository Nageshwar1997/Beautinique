import { usePermissions } from '@beautinique/frontend-authz';
import { catalogPermissions } from '@beautinique/shared-contracts';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { SellersAnswerClient, SellersReadClient } from './client.ts';

interface Sellers {
  client: SellersReadClient;
  answers: SellersAnswerClient | null;
}
const SellersContext = createContext<Sellers | null>(null);

export interface SellersProviderProps {
  /** The app's own client, made with `SELLERS_READ_ROUTES` in its routes. */
  client: SellersReadClient;
  /**
   * The same client where Seller Ops answers, with `SELLERS_ANSWER_ROUTES` too. Without it the pages
   * only show: no document opens and nothing is answered (D-553 rule 4).
   */
  answers?: SellersAnswerClient;
  children: ReactNode;
}

/** Gives the pages of the sellers' applications the app's API client. */
export function SellersProvider({ client, answers, children }: SellersProviderProps) {
  const value = useMemo(() => ({ client, answers: answers ?? null }), [client, answers]);
  return <SellersContext value={value}>{children}</SellersContext>;
}

/** The app's client, and what the person does with it here; only inside `SellersProvider`. */
export function useSellers() {
  const sellers = useContext(SellersContext);
  if (sellers === null) throw new Error('The sellers’ pages work only inside SellersProvider.');
  const { client, answers } = sellers;
  const { can } = usePermissions();
  const may = (permission: { name: Parameters<typeof can>[0] }) =>
    answers !== null && can(permission.name) ? answers : null;
  return {
    client,
    /** To open a document with; null for who may not (D-552 rule 8). */
    opens: may(catalogPermissions.documentOpen),
    /** To approve or send back with. */
    decides: may(catalogPermissions.sellerDecide),
    /** To answer an appeal with: the Lead's. */
    appeals: may(catalogPermissions.appealAnswer),
  };
}

/** Reads the lists, the counts and the open application again, after an answer or a Refresh. */
export function useReadSellersAgain(): () => Promise<unknown> {
  const { client } = useSellers();
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [client.sellerQueue, client.sellerCounts, client.sellerReview, client.storeStateQueue].map(
        ({ routeKey }) => queryClient.invalidateQueries({ queryKey: routeKey }),
      ),
    );
}
