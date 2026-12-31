import { InboxProvider } from '@beautinique/frontend-inbox';
import { createContext, useContext, type ReactNode } from 'react';

import type { SellerClient } from './client.ts';

// What Seller's own pages need besides the session: its API client, and the inbox's.

const SellerContext = createContext<SellerClient | null>(null);

export interface SellerProviderProps {
  client: SellerClient;
  children: ReactNode;
}

export function SellerProvider({ client, children }: SellerProviderProps) {
  return (
    <SellerContext value={client}>
      <InboxProvider client={client}>{children}</InboxProvider>
    </SellerContext>
  );
}

/** Seller's client; only inside `SellerProvider`. */
export function useSellerClient(): SellerClient {
  const client = useContext(SellerContext);
  if (client === null) throw new Error("Seller's pages work only inside SellerProvider.");
  return client;
}
