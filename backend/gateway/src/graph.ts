import type { ServiceModule } from '@beautinique/backend-server-kit';
import type { Service } from '@beautinique/shared-contracts';

type Node = Pick<ServiceModule, 'service' | 'calls'>;

/**
 * The first cycle in the sync calls of the modules, as the services along it (the first one again
 * at the end), or `undefined` when there is none (docs/ARCHITECTURE.md §2.4 rule 9). A depth-first
 * walk that visits each service once: O(services + calls).
 */
export function callCycle(modules: readonly Node[]): Service[] | undefined {
  const callsOf = new Map(modules.map((module) => [module.service, module.calls]));
  const done = new Set<Service>();
  const path: Service[] = [];
  const onPath = new Set<Service>();

  const visit = (service: Service): Service[] | undefined => {
    if (onPath.has(service)) return [...path.slice(path.indexOf(service)), service];
    if (done.has(service)) return undefined;
    onPath.add(service);
    path.push(service);
    for (const next of callsOf.get(service) ?? []) {
      const cycle = visit(next);
      if (cycle !== undefined) return cycle;
    }
    path.pop();
    onPath.delete(service);
    done.add(service);
    return undefined;
  };

  for (const { service } of modules) {
    const cycle = visit(service);
    if (cycle !== undefined) return cycle;
  }
  return undefined;
}

/** Stops the boot when the modules cannot be joined: a call to a missing service, or a cycle. */
export function assertCallGraph(modules: readonly Node[]): void {
  const present = new Set(modules.map((module) => module.service));
  if (present.size !== modules.length) {
    throw new Error('A service is given twice to the composition root.');
  }
  for (const module of modules) {
    for (const callee of module.calls) {
      if (!present.has(callee)) {
        throw new Error(`${module.service} calls the facade of ${callee}, which is not joined.`);
      }
    }
  }
  const cycle = callCycle(modules);
  if (cycle !== undefined) {
    throw new Error(
      `The sync calls go round in a cycle: ${cycle.join(' -> ')} (docs/ARCHITECTURE.md §2.4 rule 9).`,
    );
  }
}
