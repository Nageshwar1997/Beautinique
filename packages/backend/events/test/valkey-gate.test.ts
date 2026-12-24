import { EventEmitter } from 'node:events';

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createValkeyGate, ValkeyAway } from '../src/utils/valkey-gate.ts';

// The limit of the producers' calls, on fake timers and a connection that only tells its state: no
// real waiting (docs/RULES.md RT-25). The real connection is in queues.int.test.ts.
describe('the limit on what a producer asks of Valkey (docs/RULES.md RT-47)', () => {
  const LIMIT_MS = 2_000;
  let connection: EventEmitter & { status: string };
  let unhandled: unknown[];
  const onUnhandled = (reason: unknown): void => {
    unhandled.push(reason);
  };
  const gateOf = () => createValkeyGate(connection as unknown as Redis, LIMIT_MS);
  // A call that answers when the test says.
  const held = () => {
    let answer: (value: string) => void = () => undefined;
    let refuse: (reason: Error) => void = () => undefined;
    const call = vi.fn(
      () =>
        new Promise<string>((resolve, reject) => {
          answer = resolve;
          refuse = reject;
        }),
    );
    return {
      call,
      answer: (value: string) => {
        answer(value);
      },
      refuse: (reason: Error) => {
        refuse(reason);
      },
    };
  };
  // What a call gave, its answer or its error, looked at and never waited for: a call that would
  // wait for ever fails its test at once.
  const watched = (promise: Promise<unknown>) => {
    let given: unknown = 'waits';
    const give = (value: unknown): void => {
      given = value;
    };
    promise.then(give, give);
    return async (): Promise<unknown> => {
      await vi.advanceTimersByTimeAsync(0);
      return given;
    };
  };

  beforeEach(() => {
    vi.useFakeTimers();
    connection = Object.assign(new EventEmitter(), { status: 'ready' });
    unhandled = [];
    process.on('unhandledRejection', onUnhandled);
  });
  afterEach(() => {
    process.off('unhandledRejection', onUnhandled);
    vi.useRealTimers();
  });

  it('RT-47: an answer in time is the answer, and an error in time the error; no timer stays', async () => {
    const gate = gateOf();
    expect(gate.isAway()).toBe(false);
    expect(await watched(gate.run(() => Promise.resolve('done')))()).toBe('done');
    expect(vi.getTimerCount()).toBe(0);

    const refused = new Error('OOM command not allowed');
    expect(await watched(gate.run(() => Promise.reject(refused)))()).toBe(refused);
    expect(vi.getTimerCount()).toBe(0);
    expect(gate.isAway()).toBe(false);
  });

  it('RT-47: while the connection is closed a call is refused at once and not made; ready, it is made again', async () => {
    const gate = gateOf();
    const call = vi.fn(() => Promise.resolve('done'));
    connection.emit('close');
    expect(gate.isAway()).toBe(true);

    const refused = await watched(gate.run(call))();
    expect(refused).toBeInstanceOf(ValkeyAway);
    expect((refused as Error).message).toBe('Valkey is away.');
    expect(call).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    connection.emit('ready');
    expect(gate.isAway()).toBe(false);
    expect(await watched(gate.run(call))()).toBe('done');
  });

  it('RT-47: a call without an answer is given up at its limit, and the next ones are refused at once until the connection is made again', async () => {
    const gate = gateOf();
    const silent = held();
    const first = watched(gate.run(silent.call));
    await vi.advanceTimersByTimeAsync(LIMIT_MS - 1);
    expect(await first()).toBe('waits');
    expect(gate.isAway()).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    const result = await first();
    expect(result).toBeInstanceOf(ValkeyAway);
    expect((result as Error).message).toBe('Valkey did not answer in 2000 ms.');
    expect(gate.isAway()).toBe(true);
    const next = vi.fn(() => Promise.resolve('done'));
    expect(await watched(gate.run(next))()).toEqual(new ValkeyAway('Valkey is away.'));
    expect(next).not.toHaveBeenCalled();

    connection.emit('ready');
    expect(await watched(gate.run(next))()).toBe('done');
  });

  it('RT-47: a late answer opens the way again, and so does a late error, which nobody has to catch', async () => {
    const gate = gateOf();
    const slow = held();
    const first = watched(gate.run(slow.call));
    await vi.advanceTimersByTimeAsync(LIMIT_MS);
    expect(await first()).toBeInstanceOf(ValkeyAway);
    expect(gate.isAway()).toBe(true);
    slow.answer('late');
    await vi.advanceTimersByTimeAsync(0);
    expect(gate.isAway()).toBe(false);

    const broken = held();
    const second = watched(gate.run(broken.call));
    await vi.advanceTimersByTimeAsync(LIMIT_MS);
    expect(await second()).toBeInstanceOf(ValkeyAway);
    expect(gate.isAway()).toBe(true);
    broken.refuse(new Error('late'));
    await vi.advanceTimersByTimeAsync(0);
    expect(gate.isAway()).toBe(false);
    vi.useRealTimers();
    // Node tells of an unhandled rejection once the microtasks are done.
    await new Promise((resolve) => setImmediate(resolve));
    expect(unhandled).toEqual([]);
  });

  it('RT-47: a call that ends because its connection did says nothing of Valkey: it stays away', async () => {
    const gate = gateOf();
    const silent = held();
    const given = watched(gate.run(silent.call));
    await vi.advanceTimersByTimeAsync(LIMIT_MS);
    expect(await given()).toBeInstanceOf(ValkeyAway);
    connection.status = 'reconnecting';
    connection.emit('close');
    silent.refuse(new Error('Connection is closed.'));
    await vi.advanceTimersByTimeAsync(0);
    expect(gate.isAway()).toBe(true);
  });

  it('RT-47: its timer does not keep the process up, and closed it leaves the connection as it was', async () => {
    const gate = gateOf();
    const set = vi.spyOn(globalThis, 'setTimeout');
    const silent = held();
    const given = watched(gate.run(silent.call));
    const timer = set.mock.results[0]?.value as NodeJS.Timeout;
    set.mockRestore();
    expect(timer.hasRef()).toBe(false);
    silent.answer('done');
    expect(await given()).toBe('done');

    expect(connection.listenerCount('close')).toBe(1);
    expect(connection.listenerCount('ready')).toBe(1);
    gate.close();
    expect(connection.listenerCount('close')).toBe(0);
    expect(connection.listenerCount('ready')).toBe(0);
  });
});
