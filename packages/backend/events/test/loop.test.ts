import type { Db, MongoClient } from 'mongodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDispatcher } from '../src/dispatcher.ts';
import { createTicker } from '../src/ticker.ts';
import { checkWait, startLoop } from '../src/utils/loop.ts';
import { clockAt, recordingAlert, recordingLogger } from './utils/fixtures.ts';

// The loop of the dispatcher and the ticker, on fake timers: no real waiting (docs/RULES.md RT-25).
describe('the loop of the dispatcher and the ticker (docs/ARCHITECTURE.md §3 rule 3, §4 rule 1)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('AC-PLATFORM-6: the first run after its wait, then every period', async () => {
    const run = vi.fn(() => Promise.resolve());
    const loop = startLoop({ run, everyMs: 1_000, firstInMs: 500, onError: vi.fn() });

    await vi.advanceTimersByTimeAsync(499);
    expect(run).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(run).toHaveBeenCalledTimes(2);
    await loop.stop();
  });

  it('AC-PLATFORM-6: a nudge runs at once, and one during a run runs once more right after it', async () => {
    let finish: () => void = () => undefined;
    const run = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const loop = startLoop({ run, everyMs: 60_000, firstInMs: 60_000, onError: vi.fn() });

    loop.nudge();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    // Two nudges while it runs: never two runs at once, one more after it.
    loop.nudge();
    loop.nudge();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
    await loop.stop();
  });

  it('AC-PLATFORM-6: after a run that no nudge asked for, the next is a whole period later', async () => {
    const run = vi.fn(() => Promise.resolve());
    const loop = startLoop({ run, everyMs: 1_000, firstInMs: 0, onError: vi.fn() });

    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(2);
    await loop.stop();
  });

  it('AC-PLATFORM-6: a nudge while it waits takes the place of the wait, and the timers do not keep the process up', async () => {
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const run = vi.fn(() => Promise.resolve());
    const loop = startLoop({ run, everyMs: 60_000, firstInMs: 60_000, onError: vi.fn() });
    const first = timers.mock.results[0]?.value as NodeJS.Timeout;
    expect(first.hasRef()).toBe(false);
    timers.mockRestore();

    loop.nudge();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    // The first wait is gone: a run a period after the nudge, not two.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run).toHaveBeenCalledTimes(2);
    await loop.stop();
  });

  it('AC-PLATFORM-6: a loop stopped while it waits never runs again, nudged or not', async () => {
    const run = vi.fn(() => Promise.resolve());
    const loop = startLoop({ run, everyMs: 10, firstInMs: 10, onError: vi.fn() });

    await loop.stop();
    loop.nudge();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(run).not.toHaveBeenCalled();
  });

  it('AC-PLATFORM-6: an error of a run is told, and the loop goes on', async () => {
    const onError = vi.fn();
    const run = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(undefined);
    const loop = startLoop({ run, everyMs: 100, firstInMs: 0, onError });

    await vi.advanceTimersByTimeAsync(0);
    expect(onError).toHaveBeenCalledWith(new Error('down'));
    await vi.advanceTimersByTimeAsync(100);
    expect(run).toHaveBeenCalledTimes(2);
    await loop.stop();
  });

  it('AC-PLATFORM-6: stop waits for the run going on, and nothing runs after it', async () => {
    let finish: () => void = () => undefined;
    let ended = false;
    const run = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = () => {
            ended = true;
            resolve();
          };
        }),
    );
    const loop = startLoop({ run, everyMs: 10, firstInMs: 0, onError: vi.fn() });
    await vi.advanceTimersByTimeAsync(0);

    const stopped = loop.stop();
    loop.nudge();
    finish();
    await stopped;
    expect(ended).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('the waits of a loop, checked at boot (docs/ARCHITECTURE.md §3 rule 3, §4 rule 1)', () => {
  // `setTimeout` takes a wait that is no number, or longer than about 24 days, as 1 ms: a loop
  // with one would run without a rest.
  const LONGEST = 2 ** 31 - 1;
  const db = { collection: () => ({}) } as unknown as Db;
  const logger = recordingLogger();
  const alert = recordingAlert();
  const dispatcher = (options: { pollMs?: number; batchSize?: number }) =>
    createDispatcher({
      db,
      clock: clockAt(),
      owner: 'a',
      subscriptions: {},
      transport: { subscribers: new Set(), deliver: () => Promise.resolve('delivered') },
      logger,
      ...options,
    });
  const ticker = (options: { tickMs?: number; bootDelayMs?: number }) =>
    createTicker({
      client: Object.create(null) as MongoClient,
      db,
      clock: clockAt(),
      owner: 'a',
      service: 'commerce',
      handlers: [],
      logger,
      alert,
      ...options,
    });
  const refused = (name: string, least: number) =>
    new RangeError(
      `${name} must be a whole number of milliseconds from ${String(least)} to ${String(LONGEST)}.`,
    );

  it('AC-PLATFORM-6: a wait of a whole number of milliseconds, from its least to the longest, is taken', () => {
    for (const ms of [1, 5_000, LONGEST]) {
      expect(() => {
        checkWait('everyMs', ms, 1);
      }).not.toThrow();
      expect(() => dispatcher({ pollMs: ms })).not.toThrow();
      expect(() => ticker({ tickMs: ms, bootDelayMs: ms })).not.toThrow();
    }
    expect(() => ticker({ bootDelayMs: 0 })).not.toThrow();
    expect(() => dispatcher({ batchSize: 1 })).not.toThrow();
  });

  it('CR-12: any other wait, or a batch of less than 1, is refused at once', () => {
    for (const ms of [Number.NaN, Number.POSITIVE_INFINITY, 1.5, -1, LONGEST + 1]) {
      expect(() => {
        checkWait('everyMs', ms, 0);
      }).toThrow(refused('everyMs', 0));
      expect(() => dispatcher({ pollMs: ms })).toThrow(refused('pollMs', 1));
      expect(() => ticker({ tickMs: ms })).toThrow(refused('tickMs', 1));
      expect(() => ticker({ bootDelayMs: ms })).toThrow(refused('bootDelayMs', 0));
    }
    expect(() => dispatcher({ pollMs: 0 })).toThrow(refused('pollMs', 1));
    expect(() => ticker({ tickMs: 0 })).toThrow(refused('tickMs', 1));
    for (const batchSize of [0, -1, 1.5, Number.NaN]) {
      expect(() => dispatcher({ batchSize })).toThrow(
        new RangeError('batchSize must be a whole number of 1 or more.'),
      );
    }
  });
});
