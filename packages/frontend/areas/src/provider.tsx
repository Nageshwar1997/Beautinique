import { useQueryClient } from '@tanstack/react-query';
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

/** Reads again everything the pages show of the areas: a change of one part shows in the others. */
export function useAreaRefresh(): () => Promise<void> {
  const client = useAreasClient();
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all(
      [
        client.area,
        client.areaPincodes,
        client.areaUnmapped,
        client.areaDistrict,
        client.areaState,
        client.areaStates,
        client.deliverySubDistrict,
        ...(client.deliveryDistrict === undefined ? [] : [client.deliveryDistrict]),
      ].map((route) => queryClient.invalidateQueries({ queryKey: route.routeKey })),
    );
  };
}
