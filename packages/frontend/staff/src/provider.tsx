import { useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { StaffClient } from './client.ts';

interface StaffValue {
  client: StaffClient;
  alsoRead: readonly QueryKey[];
}

const StaffContext = createContext<StaffValue | null>(null);
const NOTHING: readonly QueryKey[] = Object.freeze([]);

export interface StaffProviderProps {
  /** The app's own client, made with `STAFF_ROUTES` in its routes. */
  client: StaffClient;
  /**
   * The query keys of the app's own reads that a change of the staff makes old, such as who answers
   * for a district. Outside the component, or the pages are drawn again with each render of the app.
   */
  alsoRead?: readonly QueryKey[];
  children: ReactNode;
}

/** Gives the Staff page the app's API client. */
export function StaffProvider({ client, alsoRead = NOTHING, children }: StaffProviderProps) {
  const value = useMemo(() => ({ client, alsoRead }), [client, alsoRead]);
  return <StaffContext value={value}>{children}</StaffContext>;
}

function useStaffValue(): StaffValue {
  const value = useContext(StaffContext);
  if (value === null) throw new Error('The Staff page works only inside StaffProvider.');
  return value;
}

/** The app's client; only inside `StaffProvider`. */
export function useStaffClient(): StaffClient {
  return useStaffValue().client;
}

/**
 * Reads the whole page again, not the open tab alone: an invite that has gone may be a person now,
 * whose list was read a moment ago, and the app's own reads show who has a role where. What is not
 * on the screen is read when it opens.
 */
export function useReadPageAgain(): () => Promise<unknown> {
  const { client, alsoRead } = useStaffValue();
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [client.staff.routeKey, client.invites.routeKey, client.givenRoles.routeKey, ...alsoRead].map(
        (queryKey) => queryClient.invalidateQueries({ queryKey }),
      ),
    );
}

/** The roles that the person may give, with those that Master made under them (D-546, D-547). */
export function useGivenRoles({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ ...useStaffClient().givenRoles.query(), enabled });
}
