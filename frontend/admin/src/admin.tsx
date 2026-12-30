import { AreasProvider } from '@beautinique/frontend-areas';
import { InboxProvider } from '@beautinique/frontend-inbox';
import { SellersProvider } from '@beautinique/frontend-sellers';
import type { ReactNode } from 'react';

import type { AdminClient } from './client.ts';

export interface AdminProviderProps {
  client: AdminClient;
  children: ReactNode;
}

/** What Admin's pages need besides the staff session: its client, for the areas, the inbox and the sellers. */
export function AdminProvider({ client, children }: AdminProviderProps) {
  return (
    <AreasProvider client={client}>
      <InboxProvider client={client}>
        <SellersProvider client={client} answers={client}>
          {children}
        </SellersProvider>
      </InboxProvider>
    </AreasProvider>
  );
}
