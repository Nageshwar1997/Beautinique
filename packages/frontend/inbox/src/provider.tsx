import { createContext, useContext, type ReactNode } from 'react';

import type { InboxClient } from './client.ts';

const InboxContext = createContext<InboxClient | null>(null);

export interface InboxProviderProps {
  /** The app's own client, made with `INBOX_ROUTES` in its routes. */
  client: InboxClient;
  children: ReactNode;
}

/** Gives the person's own inbox and its bell the app's API client. */
export function InboxProvider({ client, children }: InboxProviderProps) {
  return <InboxContext value={client}>{children}</InboxContext>;
}

/** The app's client; only inside `InboxProvider`. */
export function useInboxClient(): InboxClient {
  const client = useContext(InboxContext);
  if (client === null) throw new Error("A person's own inbox works only inside InboxProvider.");
  return client;
}
