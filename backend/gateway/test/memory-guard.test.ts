import type { FacadeResolver } from '@beautinique/backend-server-kit';
import { raiseAlertSchema, resolveAlertSchema } from '@beautinique/service-notify/facade';
import { createFakeClock } from '@beautinique/shared-clock';
import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  createMemoryGuard,
  MEMORY_CHECK_MS,
  MEMORY_FREE_MB,
  MEMORY_LIMIT_MB,
  MEMORY_TELL_AGAIN_MS,
  memoryNews,
  type MemoryNews,
} from '../src/memory-guard.ts';

const START = new Date('2026-12-30T06:00:00.000Z');

function setUp(first = 200) {
  const state = { rss: first };
  const held: boolean[] = [];
  const lines: string[] = [];
  const clock = createFakeClock(START);
  const guard = createMemoryGuard({
    hold: (value) => held.push(value),
    clock,
    logger: {
      info: (_fields, message) => lines.push(message),
      warn: (_fields, message) => lines.push(message),
    },
    rssMb: () => state.rss,
  });
  return { guard, state, held, lines, clock };
}

describe("the guard of the process's memory (docs/ARCHITECTURE.md §9 rule 4, D-544)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('at 450 MB the heavy queue is held and uploads wait, until memory is under 430 MB', async () => {
    const { guard, state, held } = setUp();
    await guard.check();
    expect(guard.tight()).toBe(false);
    state.rss = MEMORY_LIMIT_MB - 1;
    await guard.check();
    expect(guard.tight()).toBe(false);
    expect(held).toEqual([]);

    state.rss = MEMORY_LIMIT_MB;
    await guard.check();
    expect(guard.tight()).toBe(true);
    // Not under the lower line yet: it stays held, and is held once.
    for (const rss of [MEMORY_LIMIT_MB - 1, MEMORY_FREE_MB]) {
      state.rss = rss;
      await guard.check();
      expect(guard.tight()).toBe(true);
    }
    expect(held).toEqual([true]);

    state.rss = MEMORY_FREE_MB - 1;
    await guard.check();
    expect(guard.tight()).toBe(false);
    expect(held).toEqual([true, false]);
  });

  test('the news goes once each way, again every 10 minutes while it lasts, and again when it was not taken', async () => {
    const { guard, state, clock, lines } = setUp(500);
    const told: Parameters<MemoryNews>[0][] = [];
    // Tight before notify has started: told as soon as there is someone to tell.
    await guard.check();
    guard.tellWith((news) => {
      told.push(news);
      return Promise.resolve();
    });
    await guard.check();
    await guard.check();
    expect(told).toEqual([{ tight: true, rssMb: 500 }]);

    clock.advance(MEMORY_TELL_AGAIN_MS - 1);
    await guard.check();
    expect(told).toHaveLength(1);
    clock.advance(1);
    await guard.check();
    expect(told).toHaveLength(2);

    state.rss = 300;
    let down = true;
    guard.tellWith((news) => {
      if (down) return Promise.reject(new Error('notify is away'));
      told.push(news);
      return Promise.resolve();
    });
    await guard.check();
    expect(guard.tight()).toBe(false);
    expect(lines.at(-1)).toContain('told again');
    down = false;
    await guard.check();
    await guard.check();
    clock.advance(MEMORY_TELL_AGAIN_MS);
    await guard.check();
    expect(told.slice(2)).toEqual([{ tight: false, rssMb: 300 }]);
  });

  test('a new process whose memory is free closes the alert that an earlier one left open', async () => {
    const { guard } = setUp();
    const told: boolean[] = [];
    guard.tellWith(({ tight }) => {
      told.push(tight);
      return Promise.resolve();
    });
    await guard.check();
    await guard.check();
    expect(told).toEqual([false]);
  });

  test('it reads the memory every 5 seconds from its start to its stop, one read at a time', async () => {
    vi.useFakeTimers();
    const { guard, state, held } = setUp();
    let take = (): void => undefined;
    const told: boolean[] = [];
    guard.tellWith(({ tight }) => {
      told.push(tight);
      return new Promise((resolve) => {
        take = resolve;
      });
    });
    guard.start();
    guard.start();
    await vi.advanceTimersByTimeAsync(MEMORY_CHECK_MS - 1);
    expect(told).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    // Its news is still on its way: the next reads wait for it.
    await vi.advanceTimersByTimeAsync(3 * MEMORY_CHECK_MS);
    expect(told).toEqual([false]);
    let stopped = false;
    const stopping = guard.stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);
    take();
    await stopping;
    state.rss = 500;
    await vi.advanceTimersByTimeAsync(3 * MEMORY_CHECK_MS);
    expect(held).toEqual([]);
  });

  test("the process's own memory, when none is given", async () => {
    const lines: Readonly<Record<string, unknown>>[] = [];
    const rss = vi.spyOn(process.memoryUsage, 'rss').mockReturnValue(451.4 * 1024 * 1024);
    const guard = createMemoryGuard({
      hold: () => undefined,
      clock: createFakeClock(START),
      logger: { info: () => undefined, warn: (fields) => lines.push(fields) },
    });
    await guard.check();
    rss.mockRestore();
    expect(lines).toEqual([{ rssMb: 451 }]);
  });

  test("to notify it is one ops alert for each process, raised and put right, as notify's facade takes it", async () => {
    const calls: { name: string; input: unknown }[] = [];
    const notify = {
      raiseAlert: (input: unknown) => {
        calls.push({ name: 'raise', input });
        return Promise.resolve();
      },
      resolveAlert: (input: unknown) => {
        calls.push({ name: 'resolve', input });
        return Promise.resolve();
      },
    };
    const tell = memoryNews((() => notify) as unknown as FacadeResolver, 'media');
    await tell({ tight: true, rssMb: 460 });
    await tell({ tight: false, rssMb: 300 });
    const who = { kind: 'gateway.memory.high', service: 'gateway', key: 'media' };
    expect(calls).toEqual([
      { name: 'raise', input: { ...who, details: { rssMb: 460, limitMb: 450 } } },
      { name: 'resolve', input: who },
    ]);
    expect(raiseAlertSchema.safeParse(calls[0]?.input).success).toBe(true);
    expect(resolveAlertSchema.safeParse(calls[1]?.input).success).toBe(true);
  });
});
