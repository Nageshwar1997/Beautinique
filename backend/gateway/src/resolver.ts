import {
  createFacadeClient,
  inProcessTransport,
  signedHttpTransport,
  type FacadeResolver,
  type ServiceModule,
  type SigningKey,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';

/**
 * Bundle mode: a call is the owner's function in this process (docs/ARCHITECTURE.md §2.4 rule 10).
 * The owner is looked up at the call, so the modules can be opened in any order.
 */
export function bundleResolver(modules: () => readonly ServiceModule[]): FacadeResolver {
  return (facade) =>
    createFacadeClient(facade, (request) => {
      const binding = modules()
        .flatMap((module) => module.facades)
        .find(
          (owned) =>
            owned.facade.service === facade.service &&
            Object.hasOwn(owned.facade.methods, request.method),
        );
      if (binding === undefined) {
        throw new Error(`No joined service answers ${facade.service}.${request.method}.`);
      }
      return inProcessTransport(binding.facade, binding.implementation)(request);
    });
}

export interface SplitResolverOptions {
  key: SigningKey;
  clock: Clock;
  portOf: (service: string) => number | undefined;
}

/** Split mode: a call is signed HTTP to the owner's own process on this laptop (SR-071). */
export function splitResolver({ key, clock, portOf }: SplitResolverOptions): FacadeResolver {
  return (facade) => {
    const port = portOf(facade.service);
    if (port === undefined) throw new Error(`${facade.service} has no process of its own.`);
    return createFacadeClient(
      facade,
      signedHttpTransport({ baseUrl: `http://127.0.0.1:${String(port)}`, key, clock }),
    );
  };
}
