import type { Alert, JobQueues } from '@beautinique/backend-events';

/** The process's job queues for a test with no Valkey: it says when the workers start and stop. */
export function fakeJobs(events: string[] = []): { jobs: JobQueues; alert: Alert } {
  return {
    jobs: {
      service: () => {
        throw new Error('No module of this test has jobs.');
      },
      startWorkers: () => {
        events.push('workers started');
      },
      holdHeavy: (held) => {
        events.push(held ? 'heavy held' : 'heavy let go');
      },
      close: () => {
        events.push('workers stopped');
        return Promise.resolve();
      },
      depths: () => Promise.resolve({ heavy: 0 }),
    },
    alert: () => undefined,
  };
}
