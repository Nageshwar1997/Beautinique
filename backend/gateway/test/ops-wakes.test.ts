import { opsFacadeOf } from '@beautinique/backend-events';
import {
  createFacadeClient,
  inProcessTransport,
  type FacadeResolver,
} from '@beautinique/backend-server-kit';
import { logsFacade } from '@beautinique/service-logs/facade';
import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, test, vi } from 'vitest';

import { createWakeRecorder, LOOKS_MAX, versionOf } from '../src/ops-wakes.ts';
import { memoryLogger } from './utils/http.ts';

// Every wait has its end: a second at most.
const waitUntil = (done: () => boolean) => vi.waitUntil(done, { timeout: 1_000, interval: 2 });
const NOW = new Date('2026-12-14T06:00:00.000Z');

function resolverOf(sweeps: Record<string, (string | null)[]>, logsDown = false) {
  const wakes: { kind: string; at: string; wakeId: string; version: string }[] = [];
  const looks: Record<string, number> = {};
  const implementations = new Map<object, object>([
    [
      logsFacade,
      {
        recordWake: (wake: (typeof wakes)[number]) => {
          if (logsDown) return Promise.reject(new Error('logs is down'));
          wakes.push(wake);
          return Promise.resolve(null);
        },
      },
    ],
  ]);
  for (const service of Object.keys(sweeps)) {
    implementations.set(opsFacadeOf(service as 'audit'), {
      opsState: () => {
        const index = looks[service] ?? 0;
        looks[service] = index + 1;
        // The last answer again once the list is used up; `null` is a service with no pass yet.
        const list = sweeps[service] ?? [];
        const at = index < list.length ? list[index] : list.at(-1);
        if (at === undefined) return Promise.reject(new Error('down'));
        return Promise.resolve({
          lastSweepAt: at,
          dailyJobs: [],
          deadLetters: { open: 0, items: [] },
          failedTimers: [],
        });
      },
    });
  }
  const facades = ((facade: Parameters<FacadeResolver>[0]) =>
    createFacadeClient(
      facade,
      inProcessTransport(facade, implementations.get(facade) as never),
    )) as FacadeResolver;
  return { facades, wakes, looks };
}

describe("the server's wakes for the ops page (D-508)", () => {
  test('the start at once, then the pass once every service has made one: the last of theirs', async () => {
    const { facades, wakes, looks } = resolverOf({
      audit: [null, '2026-12-14T06:00:31.000Z'],
      media: ['2026-12-14T06:00:33.000Z'],
    });
    const recorder = createWakeRecorder({
      facades,
      services: ['audit', 'media'],
      version: 'abc1234',
      clock: createFakeClock(NOW),
      logger: memoryLogger(),
      firstLookMs: 1,
      lookEveryMs: 1,
    });

    await recorder.start();
    expect(wakes).toEqual([
      expect.objectContaining({ kind: 'booted', at: NOW.toISOString(), version: 'abc1234' }),
    ]);
    await waitUntil(() => wakes.length === 2);
    expect(wakes[1]).toMatchObject({ kind: 'swept', at: '2026-12-14T06:00:33.000Z' });
    expect(wakes[1]?.wakeId).toBe(wakes[0]?.wakeId);
    expect(wakes[0]?.wakeId).toMatch(/^[0-9a-f]{24}$/);
    expect(looks).toEqual({ audit: 2, media: 2 });
    await recorder.stop();
  });

  test(`a pass that does not come in ${String(LOOKS_MAX)} looks is left out; logs down is a warning`, async () => {
    const { facades, wakes, looks } = resolverOf({ audit: [null] });
    const logger = memoryLogger();
    const recorder = createWakeRecorder({
      facades,
      services: ['audit'],
      version: 'laptop',
      clock: createFakeClock(NOW),
      logger,
      firstLookMs: 1,
      lookEveryMs: 1,
    });
    vi.useFakeTimers();
    try {
      await recorder.start();
      // Every look runs, each a tick after the last, and none is left waiting: a sixth never comes.
      await vi.runAllTimersAsync();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
    expect(looks['audit']).toBe(LOOKS_MAX);
    expect(wakes.map((wake) => wake.kind)).toEqual(['booted']);
    await recorder.stop();

    const down = resolverOf({}, true);
    const quiet = createWakeRecorder({
      facades: down.facades,
      services: [],
      version: 'laptop',
      clock: createFakeClock(NOW),
      logger,
      firstLookMs: 1,
    });
    await quiet.start();
    await waitUntil(() => logger.warnings.length === 2);
    expect(logger.warnings.map((warning) => warning.fields['kind'])).toEqual(['booted', 'swept']);
    await quiet.stop();
  });

  test("a stopped recorder looks no more; the version is Render's commit, short", async () => {
    const { facades, looks } = resolverOf({ audit: [null] });
    const recorder = createWakeRecorder({
      facades,
      services: ['audit'],
      version: 'laptop',
      clock: createFakeClock(NOW),
      logger: memoryLogger(),
      firstLookMs: 5,
    });
    vi.useFakeTimers();
    try {
      await recorder.start();
      await recorder.stop();
      // The stop took the waiting look away: no timer is left, so no look can come.
      expect(vi.getTimerCount()).toBe(0);
      await vi.runAllTimersAsync();
    } finally {
      vi.useRealTimers();
    }
    expect(looks).toEqual({});

    expect(versionOf({ RENDER_GIT_COMMIT: '0123456789abcdef' })).toBe('0123456');
    expect(versionOf({})).toBe('laptop');
    expect(versionOf({ RENDER_GIT_COMMIT: '' })).toBe('laptop');
  });
});
