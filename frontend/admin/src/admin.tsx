import { AreasProvider } from '@beautinique/frontend-areas';
import { InboxProvider } from '@beautinique/frontend-inbox';
import type { ReactNode } from 'react';

import type { AdminClient } from './client.ts';

export interface AdminProviderProps {
  client: AdminClient;
  children: ReactNode;
}

/** What Admin's pages need besides the staff session: its client, for the areas and the own inbox. */
export function AdminProvider({ client, children }: AdminProviderProps) {
  return (
    <AreasProvider client={client}>
      <InboxProvider client={client}>{children}</InboxProvider>
    </AreasProvider>
  );
}
