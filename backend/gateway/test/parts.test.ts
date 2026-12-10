import type { ServiceModule } from '@beautinique/backend-server-kit';
import { describe, expect, it } from 'vitest';

import { moduleParts, queueParts } from '../src/parts.ts';

const moduleOf = (service: ServiceModule['service'], probe?: ServiceModule['probe']) =>
  ({
    service,
    facades: [],
    calls: [],
    readiness: [],
    fakes: [],
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
    ...(probe === undefined ? {} : { probe }),
  }) satisfies ServiceModule;

describe('the parts of the process for the ops snapshot (D-494)', () => {
  it('AC-LOGS-4: each module that measures itself is a part of its own, by its service; one that does not is none', async () => {
    const modules: ServiceModule[] = [
      moduleOf('logs', () => Promise.resolve({ dbPoolWaitMs: 1 })),
      moduleOf('notify'),
    ];
    const parts = moduleParts(() => modules);

    expect(parts()).toHaveLength(1);
    modules.push(moduleOf('audit', () => Promise.reject(new Error('The database is down.'))));
    const [logs, audit] = parts();
    expect(await logs?.()).toEqual([{ name: 'logs', measures: { dbPoolWaitMs: 1 } }]);
    // A module's failure is its own part's: the monitor logs it, and the others count.
    await expect(audit?.()).rejects.toThrow('The database is down.');
  });

  it("AC-LOGS-4: each job queue is a part with its depth, by the queue's name", async () => {
    const parts = queueParts({ depths: () => Promise.resolve({ notify: 3, heavy: 0 }) });

    expect(await parts()).toEqual([
      { name: 'notify', measures: { queueDepth: 3 } },
      { name: 'heavy', measures: { queueDepth: 0 } },
    ]);
  });
});
