import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';

import type { AreasClient } from './client.ts';

const AreasContext = createContext<AreasClient | null>(null);

export interface AreasProviderProps {
  /** The app's own client, made with `AREA_ROUTES` in its routes. */
  client: AreasClient;
  children: ReactNode;
}

/** Gives the pages of the areas the app's API client. */
export function AreasProvider({ client, children }: AreasProviderProps) {
  return <AreasContext value={client}>{children}</AreasContext>;
}

/** The app's client; only inside `AreasProvider`. */
export function useAreasClient(): AreasClient {
  const client = useContext(AreasContext);
  if (client === null) throw new Error('The pages of the areas work only inside AreasProvider.');
  return client;
}

/** Reads the areas again; done once the routes in `waitFor` have answered or failed. */
type AreaRefresh = (waitFor?: readonly { readonly routeKey: QueryKey }[]) => Promise<void>;

/**
 * Reads again everything the pages show of the areas: a change of one part shows in the others.
 * `also` has the query keys of an app's own parts of the page. A form waits only for what it needs
 * to close, never for a slow read of another card.
 */
export function useAreaRefresh(also: readonly QueryKey[] = []): AreaRefresh {
  const client = useAreasClient();
  const queryClient = useQueryClient();
  return async (waitFor = []) => {
    const reads = [
      client.area,
      client.areaPincodes,
      client.areaUnmapped,
      client.areaDistrict,
      client.areaState,
      client.areaStates,
      client.deliverySubDistrict,
      ...(client.deliveryDistrict === undefined ? [] : [client.deliveryDistrict]),
    ]
      .map((route): QueryKey => route.routeKey)
      .concat(also)
      .map((queryKey) => ({ queryKey, done: queryClient.invalidateQueries({ queryKey }) }));
    await Promise.all(
      reads
        .filter(({ queryKey }) => waitFor.some(({ routeKey }) => routeKey === queryKey))
        .map(({ done }) => done),
    );
  };
}
