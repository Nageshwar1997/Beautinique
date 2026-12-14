import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { MasterClient } from './client.ts';
import { browserPush, type PushPlatform } from './push.ts';

// What Master's own pages need besides the staff session: its API client, and the browser's push
// (D-508), which a test gives as a fake.

interface MasterValue {
  client: MasterClient;
  push: PushPlatform;
}

const MasterContext = createContext<MasterValue | null>(null);

export interface MasterProviderProps {
  client: MasterClient;
  /** @default the browser's own service worker and push */
  push?: PushPlatform;
  children: ReactNode;
}

export function MasterProvider({ client, push, children }: MasterProviderProps) {
  const value = useMemo(() => ({ client, push: push ?? browserPush() }), [client, push]);
  return <MasterContext value={value}>{children}</MasterContext>;
}

function useMaster(): MasterValue {
  const value = useContext(MasterContext);
  if (value === null) throw new Error("Master's pages work only inside MasterProvider.");
  return value;
}

/** Master's API client. */
export function useMasterClient(): MasterClient {
  return useMaster().client;
}

/** The browser's push, for "Alerts on this device". */
export function usePush(): PushPlatform {
  return useMaster().push;
}
