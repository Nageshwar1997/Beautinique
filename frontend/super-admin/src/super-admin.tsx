import { AreasProvider } from '@beautinique/frontend-areas';
import { InboxProvider } from '@beautinique/frontend-inbox';
import { StaffProvider } from '@beautinique/frontend-staff';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { SuperAdminClient } from './client.ts';

// What Super Admin's own pages need besides the staff session: its API client, which the shared
// pages of the areas and of the staff and the person's own inbox use too.

const SuperAdminContext = createContext<SuperAdminClient | null>(null);

export interface SuperAdminProviderProps {
  client: SuperAdminClient;
  children: ReactNode;
}

export function SuperAdminProvider({ client, children }: SuperAdminProviderProps) {
  // The pages of a state and of a district say who answers for their places.
  const alsoRead = useMemo(
    () => [client.stateStaff.routeKey, client.districtStaff.routeKey],
    [client],
  );
  return (
    <SuperAdminContext value={client}>
      <AreasProvider client={client}>
        <StaffProvider client={client} alsoRead={alsoRead}>
          <InboxProvider client={client}>{children}</InboxProvider>
        </StaffProvider>
      </AreasProvider>
    </SuperAdminContext>
  );
}

/** Super Admin's API client. */
export function useSuperAdminClient(): SuperAdminClient {
  const client = useContext(SuperAdminContext);
  if (client === null) throw new Error("Super Admin's pages work only inside SuperAdminProvider.");
  return client;
}
