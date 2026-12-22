import { AreasProvider } from '@beautinique/frontend-areas';
import { createContext, useContext, type ReactNode } from 'react';

import type { SuperAdminClient } from './client.ts';

// What Super Admin's own pages need besides the staff session: its API client, which the shared
// pages of the areas use too.

const SuperAdminContext = createContext<SuperAdminClient | null>(null);

export interface SuperAdminProviderProps {
  client: SuperAdminClient;
  children: ReactNode;
}

export function SuperAdminProvider({ client, children }: SuperAdminProviderProps) {
  return (
    <SuperAdminContext value={client}>
      <AreasProvider client={client}>{children}</AreasProvider>
    </SuperAdminContext>
  );
}

/** Super Admin's API client. */
export function useSuperAdminClient(): SuperAdminClient {
  const client = useContext(SuperAdminContext);
  if (client === null) throw new Error("Super Admin's pages work only inside SuperAdminProvider.");
  return client;
}
