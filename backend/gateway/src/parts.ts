import type { JobQueues } from '@beautinique/backend-events';
import type { ServiceModule } from '@beautinique/backend-server-kit';
import type { PartsProbe } from '@beautinique/service-logs';

/**
 * The parts of the process for the ops snapshot (docs/tasks/04-logs/TASK.md §3.3, D-494): each
 * module that measures itself, by its service, read at each snapshot (so the modules that open
 * later are in it), each on its own so one that fails leaves the others.
 */
export function moduleParts(modules: () => readonly ServiceModule[]): () => readonly PartsProbe[] {
  return () =>
    modules().flatMap(({ service, probe }) =>
      probe === undefined ? [] : [async () => [{ name: service, measures: await probe() }]],
    );
}

/** Each job queue of the process as a part of the ops snapshot: its depth, by its name (D-494). */
export function queueParts(jobs: Pick<JobQueues, 'depths'>): PartsProbe {
  return async () =>
    Object.entries(await jobs.depths()).map(([name, depth]) => ({
      name,
      measures: { queueDepth: depth },
    }));
}
