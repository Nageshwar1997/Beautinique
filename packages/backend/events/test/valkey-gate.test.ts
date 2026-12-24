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
  const settled = async (promise: Promise<unknown>): Promise<unknown> =>
    promise.then(
      (value) => value,
      (error: unknown) => error,
    );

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
    await expect(gate.run(() => Promise.resolve('done'))).resolves.toBe('done');
    expect(vi.getTimerCount()).toBe(0);

    const refused = new Error('OOM command not allowed');
    await expect(gate.run(() => Promise.reject(refused))).rejects.toBe(refused);
    expect(vi.getTimerCount()).toBe(0);
    expect(gate.isAway()).toBe(false);
  });

  it('RT-47: while the connection is closed a call is refused at once and not made; ready, it is made again', async () => {
    const gate = gateOf();
    const call = vi.fn(() => Promise.resolve('done'));
    connection.emit('close');
    expect(gate.isAway()).toBe(true);

    const refused = await settled(gate.run(call));
    expect(refused).toBeInstanceOf(ValkeyAway);
    expect((refused as Error).message).toBe('Valkey is away.');
    expect(call).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    connection.emit('ready');
    expect(gate.isAway()).toBe(false);
    await expect(gate.run(call)).resolves.toBe('done');
  });

  it('RT-47: a call without an answer is given up at its limit, and the next ones are refused at once until the connection is made again', async () => {
    const gate = gateOf();
    const silent = held();
    let result: unknown = 'waits';
    void settled(gate.run(silent.call)).then((value) => {
      result = value;
    });
    await vi.advanceTimersByTimeAsync(LIMIT_MS - 1);
    expect(result).toBe('waits');
    expect(gate.isAway()).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(result).toBeInstanceOf(ValkeyAway);
    expect((result as Error).message).toBe('Valkey did not answer in 2000 ms.');
    expect(gate.isAway()).toBe(true);
    const next = vi.fn(() => Promise.resolve('done'));
    await expect(gate.run(next)).rejects.toThrow('Valkey is away.');
    expect(next).not.toHaveBeenCalled();

    connection.emit('ready');
    await expect(gate.run(next)).resolves.toBe('done');
  });

  it('RT-47: a late answer opens the way again, and so does a late error, which nobody has to catch', async () => {
    const gate = gateOf();
    const slow = held();
    const first = settled(gate.run(slow.call));
    await vi.advanceTimersByTimeAsync(LIMIT_MS);
    await first;
    expect(gate.isAway()).toBe(true);
    slow.answer('late');
    await vi.advanceTimersByTimeAsync(0);
    expect(gate.isAway()).toBe(false);

    const broken = held();
    const second = settled(gate.run(broken.call));
    await vi.advanceTimersByTimeAsync(LIMIT_MS);
    await second;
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
    const given = settled(gate.run(silent.call));
    await vi.advanceTimersByTimeAsync(LIMIT_MS);
    await given;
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
    const given = settled(gate.run(silent.call));
    const timer = set.mock.results[0]?.value as NodeJS.Timeout;
    expect(timer.hasRef()).toBe(false);
    set.mockRestore();
    silent.answer('done');
    await given;

    expect(connection.listenerCount('close')).toBe(1);
    expect(connection.listenerCount('ready')).toBe(1);
    gate.close();
    expect(connection.listenerCount('close')).toBe(0);
    expect(connection.listenerCount('ready')).toBe(0);
  });
});
