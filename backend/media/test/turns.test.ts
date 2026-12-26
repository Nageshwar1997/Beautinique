import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { createTurns, TURN_RETRY_SECONDS, TURN_WAIT_MS } from '../src/turns.ts';

/** Work that ends when the test says so. */
function held() {
  let end = (): void => undefined;
  const done = new Promise<void>((resolve) => {
    end = resolve;
  });
  return { work: () => done, end };
}

describe('one at a time in the process (R-007)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('each waits for the one before, in the order they came, also after one that failed', async () => {
    const inTurn = createTurns();
    const order: string[] = [];
    const first = held();
    const all = [
      inTurn(async () => {
        order.push('a begins');
        await first.work();
        order.push('a ends');
      }),
      inTurn(() => {
        order.push('b');
        return Promise.reject(new Error('b failed'));
      }).catch((error: unknown) => {
        order.push(String(error));
      }),
      inTurn(() => {
        order.push('c');
        return Promise.resolve();
      }),
    ];
    await vi.advanceTimersByTimeAsync(TURN_WAIT_MS - 1);
    expect(order).toEqual(['a begins']);
    first.end();
    await Promise.all(all);
    expect(order.filter((line) => line !== 'Error: b failed')).toEqual([
      'a begins',
      'a ends',
      'b',
      'c',
    ]);
    // Free again: the next one waits for nobody.
    expect(await inTurn(() => Promise.resolve('d'))).toBe('d');
  });

  test('a wait that is too long is a 503 that says when to come back, and its work never runs', async () => {
    const inTurn = createTurns();
    const first = held();
    const running = inTurn(first.work);
    const late = vi.fn(() => Promise.resolve('late'));
    const refused = expect(inTurn(late)).rejects.toMatchObject({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      retryAfterSeconds: TURN_RETRY_SECONDS,
    });
    await vi.advanceTimersByTimeAsync(TURN_WAIT_MS / 2);
    const next = inTurn(() => Promise.resolve('next'));
    await vi.advanceTimersByTimeAsync(TURN_WAIT_MS / 2);
    await refused;
    // The one that left the line does not take the turn of the one behind it.
    first.end();
    await running;
    expect(await next).toBe('next');
    expect(late).not.toHaveBeenCalled();
  });
});
