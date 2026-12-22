import { createContext, useContext, type ReactNode } from 'react';

import type { AdminClient } from './client.ts';

// What Admin's own pages need besides the staff session: its API client.

const AdminContext = createContext<AdminClient | null>(null);

export interface AdminProviderProps {
  client: AdminClient;
  children: ReactNode;
}

export function AdminProvider({ client, children }: AdminProviderProps) {
  return <AdminContext value={client}>{children}</AdminContext>;
}

/** Admin's API client. */
export function useAdminClient(): AdminClient {
  const client = useContext(AdminContext);
  if (client === null) throw new Error("Admin's pages work only inside AdminProvider.");
  return client;
}
