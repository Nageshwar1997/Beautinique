import { createContext, useContext, type ReactNode } from 'react';

import type { SellerClient } from './client.ts';

// What Seller's own pages need besides the session: its API client.

const SellerContext = createContext<SellerClient | null>(null);

export interface SellerProviderProps {
  client: SellerClient;
  children: ReactNode;
}

export function SellerProvider({ client, children }: SellerProviderProps) {
  return <SellerContext value={client}>{children}</SellerContext>;
}

/** Seller's client; only inside `SellerProvider`. */
export function useSellerClient(): SellerClient {
  const client = useContext(SellerContext);
  if (client === null) throw new Error("Seller's pages work only inside SellerProvider.");
  return client;
}
