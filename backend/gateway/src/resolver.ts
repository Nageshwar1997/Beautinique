import {
  bindFacade,
  createFacadeClient,
  defineFacade,
  inProcessTransport,
  signedHttpTransport,
  type FacadeBinding,
  type FacadeImplementation,
  type FacadeMethods,
  type FacadeResolver,
  type ServiceModule,
  type SigningKey,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';

/**
 * The facades of a split process, one binding a service. A service may own more than one facade
 * (its own and its part of the ops page, D-508), and a signed call's path is the service and the
 * method: two routers on one path would each answer the other's calls with a 404. So a service's
 * facades are one here, as the bundle's resolver finds them by service and method; a name in two
 * of them is an error at boot.
 */
export function facadesByService(bindings: readonly FacadeBinding[]): FacadeBinding[] {
  const byService = new Map<string, FacadeBinding[]>();
  for (const binding of bindings) {
    const owned = byService.get(binding.facade.service);
    if (owned === undefined) byService.set(binding.facade.service, [binding]);
    else owned.push(binding);
  }
  return [...byService.values()].map((owned) => {
    const [first, ...rest] = owned as [FacadeBinding, ...FacadeBinding[]];
    if (rest.length === 0) return first;
    const methods: Record<string, FacadeMethods[string]> = {};
    const implementation: Record<string, FacadeImplementation<FacadeMethods>[string]> = {};
    for (const { facade, implementation: own } of owned) {
      for (const [name, method] of Object.entries(facade.methods)) {
        if (Object.hasOwn(methods, name)) {
          throw new Error(`${facade.service}.${name} is a call of two of its facades.`);
        }
        methods[name] = method;
        implementation[name] = own[name] as FacadeImplementation<FacadeMethods>[string];
      }
    }
    return bindFacade(defineFacade(first.facade.service, methods), implementation);
  });
}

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
