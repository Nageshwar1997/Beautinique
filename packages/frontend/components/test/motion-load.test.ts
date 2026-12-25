import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadMotion } from '../src/motion-load.ts';

const FEATURES = { drag: {} };
const isLate = () => document.documentElement.dataset.motionLate !== undefined;

/** A chunk that fails `failures` times, each answer after `ms`. */
function chunk(failures: number, ms = 10) {
  let asked = 0;
  return vi.fn(async () => {
    asked += 1;
    const isRefused = asked <= failures;
    await new Promise((resolve) => setTimeout(resolve, ms));
    if (isRefused) throw new TypeError('Failed to fetch dynamically imported module');
    return FEATURES;
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset.motionLate;
});

describe("motion's features, in their own chunk (DS-4.11)", () => {
  it('in time: nothing is marked, and it is asked for once', async () => {
    const ask = chunk(0, 900);
    const features = loadMotion(ask);
    await vi.advanceTimersByTimeAsync(899);
    expect(isLate()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(features).resolves.toBe(FEATURES);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(isLate()).toBe(false);
    expect(ask).toHaveBeenCalledOnce();
  });

  it('late: the page is marked after a second, until the features have drawn it', async () => {
    const features = loadMotion(chunk(0, 4_000));
    await vi.advanceTimersByTimeAsync(999);
    expect(isLate()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(isLate()).toBe(true);
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(features).resolves.toBe(FEATURES);
    // The ways in run now, under the mark: taken off at once, what is seen would go and come back.
    expect(isLate()).toBe(true);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(isLate()).toBe(false);
  });

  it('refused: the page is marked at once, and it is asked for again', async () => {
    const ask = chunk(2);
    const features = loadMotion(ask);
    await vi.advanceTimersByTimeAsync(10);
    expect(isLate()).toBe(true);
    expect(ask).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_010);
    expect(ask).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2_010);
    await expect(features).resolves.toBe(FEATURES);
    expect(ask).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(isLate()).toBe(false);
  });

  it('refused every time: it gives up after six, and the page stays marked', async () => {
    const ask = chunk(Infinity);
    const refused = expect(loadMotion(ask)).rejects.toThrow('Failed to fetch');
    await vi.advanceTimersByTimeAsync(60_000);
    await refused;
    expect(ask).toHaveBeenCalledTimes(6);
    expect(isLate()).toBe(true);
  });
});
