import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, it, vi } from 'vitest';

import { AppError } from '../src/errors.ts';
import {
  createMemoryCounter,
  createRateLimiter,
  createValkeyCounter,
  HIT_SCRIPT,
  type RateLimitCounter,
} from '../src/rate-limit.ts';
import { BIG_INPUT_MS, cpuBudget } from './utils/budget.ts';
import { NOW } from './utils/fixtures.ts';

const MINUTE = 60_000;

// What a call throws, or undefined when it does not.
async function thrownBy(call: () => Promise<unknown>): Promise<unknown> {
  try {
    await call();
  } catch (thrown) {
    return thrown;
  }
  return undefined;
}

describe('createMemoryCounter: the small limit of the process (SR-008)', () => {
  it('SR-008: counts the hits of a key in its window, and the window ends by itself', async () => {
    const clock = createFakeClock(NOW);
    const counter = createMemoryCounter(clock);

    expect(await counter.hit('a', MINUTE)).toEqual({ count: 1, resetInMs: MINUTE });
    clock.advance(10_000);
    expect(await counter.hit('a', MINUTE)).toEqual({ count: 2, resetInMs: MINUTE - 10_000 });
    expect(await counter.hit('b', MINUTE)).toEqual({ count: 1, resetInMs: MINUTE });
    clock.advance(MINUTE - 10_000);
    expect(await counter.hit('a', MINUTE)).toEqual({ count: 1, resetInMs: MINUTE });
  });

  it('SR-007, CR-40: holds at most maxKeys keys: the ended windows are swept, then the oldest goes', async () => {
    const clock = createFakeClock(NOW);
    const counter = createMemoryCounter(clock, { maxKeys: 3 });
    for (const key of ['a', 'b', 'c']) await counter.hit(key, MINUTE);

    // Full of windows in force: the oldest (a) is dropped to make room, and starts again at 1.
    await counter.hit('d', MINUTE);
    expect((await counter.hit('a', MINUTE)).count).toBe(1);
    expect((await counter.hit('c', MINUTE)).count).toBe(2);

    // Ended windows are swept (at most once a second) before anything in force is dropped.
    clock.advance(MINUTE + 2000);
    await counter.hit('e', MINUTE);
    await counter.hit('f', MINUTE);
    await counter.hit('g', MINUTE);
    await counter.hit('h', MINUTE);
    expect((await counter.hit('h', MINUTE)).count).toBe(2);
    expect((await counter.hit('g', MINUTE)).count).toBe(2);
  });
});

describe('createValkeyCounter', () => {
  it('SR-008: runs one script on one key (with the prefix) and the window, and reads { count, time left }', async () => {
    const send = vi.fn().mockResolvedValue([3, 41_000]);
    const counter = createValkeyCounter({ eval: send });

    expect(await counter.hit('sign-in:ip:1.2.3.4', 600_000)).toEqual({
      count: 3,
      resetInMs: 41_000,
    });
    expect(send).toHaveBeenCalledWith(HIT_SCRIPT, 1, 'rl:sign-in:ip:1.2.3.4', 600_000);
    await createValkeyCounter({ eval: send }, { prefix: 'bq:' }).hit('x', 1000);
    expect(send).toHaveBeenLastCalledWith(HIT_SCRIPT, 1, 'bq:x', 1000);
  });

  it('SR-008: an answer that is not { count, time left } is a failure of the counter, not a count', async () => {
    for (const reply of [undefined, 'OK', [1], ['1', 2], [1, null], {}]) {
      const counter = createValkeyCounter({ eval: () => Promise.resolve(reply) });
      await expect(counter.hit('x', 1000), JSON.stringify(reply)).rejects.toThrow(TypeError);
    }
  });

  it('SR-008: a failure of the client is the counter being out of reach', async () => {
    const counter = createValkeyCounter({ eval: () => Promise.reject(new Error('ECONNREFUSED')) });

    await expect(counter.hit('x', 1000)).rejects.toThrow('ECONNREFUSED');
  });
});

describe('createRateLimiter (SR-008)', () => {
  const limit = { limit: 3, windowMs: 10 * MINUTE };
  const fallback = { limit: 2, windowMs: MINUTE };
  const down: RateLimitCounter = { hit: () => Promise.reject(new Error('Valkey is out of reach')) };

  function make(counter: RateLimitCounter = createMemoryCounter(createFakeClock(NOW))) {
    const clock = createFakeClock(NOW);
    return createRateLimiter({ counter, local: createMemoryCounter(clock), fallback });
  }

  it('SR-008: lets through up to the limit, says how many are left, and then 429 with the time to wait', async () => {
    const limiter = make();

    expect(await limiter.check('read', 'ip:1', limit)).toEqual({ ok: true, remaining: 2 });
    expect(await limiter.check('read', 'ip:1', limit)).toEqual({ ok: true, remaining: 1 });
    expect(await limiter.check('read', 'ip:1', limit)).toEqual({ ok: true, remaining: 0 });
    expect(await limiter.check('read', 'ip:1', limit)).toEqual({
      ok: false,
      reason: 'limited',
      retryAfterSeconds: 600,
    });
    // Another caller, and another class of the same caller, count apart.
    expect(await limiter.check('read', 'ip:2', limit)).toEqual({ ok: true, remaining: 2 });
    expect(await limiter.check('write', 'ip:1', limit)).toEqual({ ok: true, remaining: 2 });
  });

  it('SR-008: a wait is told in whole seconds, from 1', async () => {
    const counter: RateLimitCounter = { hit: () => Promise.resolve({ count: 99, resetInMs: 300 }) };

    expect(await make(counter).check('read', 'ip:1', limit)).toEqual({
      ok: false,
      reason: 'limited',
      retryAfterSeconds: 1,
    });
    const slow: RateLimitCounter = { hit: () => Promise.resolve({ count: 99, resetInMs: 1500 }) };
    expect(await make(slow).check('read', 'ip:1', limit)).toMatchObject({ retryAfterSeconds: 2 });
  });

  it('SR-008: with the counter out of reach, sign-in, codes, payment, review, report and claim are 503', async () => {
    const limiter = make(down);

    for (const rateClass of [
      'sign-in',
      'code',
      'payment-start',
      'review',
      'report',
      'claim',
    ] as const) {
      expect(await limiter.check(rateClass, 'ip:1', limit), rateClass).toEqual({
        ok: false,
        reason: 'unavailable',
        retryAfterSeconds: 5,
      });
    }
  });

  it('SR-008: with the counter out of reach, the others go on with the small limit of the process', async () => {
    const limiter = make(down);

    expect(await limiter.check('read', 'ip:1', limit)).toEqual({ ok: true, remaining: 1 });
    expect(await limiter.check('read', 'ip:1', limit)).toEqual({ ok: true, remaining: 0 });
    expect(await limiter.check('read', 'ip:1', limit)).toMatchObject({
      ok: false,
      reason: 'limited',
    });
    expect(await limiter.check('search-public', 'ip:9', limit)).toEqual({ ok: true, remaining: 1 });
  });

  it('SR-008: the wait of a fail-closed outage can be set', async () => {
    const limiter = createRateLimiter({
      counter: down,
      local: createMemoryCounter(createFakeClock(NOW)),
      fallback,
      outageRetryAfterSeconds: 30,
    });

    expect(await limiter.check('sign-in', 'ip:1', limit)).toMatchObject({ retryAfterSeconds: 30 });
  });

  it('SR-008: enforce throws the answer: 429 RATE_LIMITED or 503 SERVICE_UNAVAILABLE, both with Retry-After', async () => {
    const limited = make();
    await limited.enforce('read', 'ip:1', { limit: 1, windowMs: MINUTE });
    const tooMany = await thrownBy(() =>
      limited.enforce('read', 'ip:1', { limit: 1, windowMs: MINUTE }),
    );

    expect(tooMany).toBeInstanceOf(AppError);
    expect(tooMany).toMatchObject({ status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 60 });
    const unavailable = await thrownBy(() => make(down).enforce('sign-in', 'ip:1', limit));
    expect(unavailable).toMatchObject({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      retryAfterSeconds: 5,
    });
    await expect(make().enforce('read', 'ip:5', limit)).resolves.toBeUndefined();
  });

  // A limit that is not a whole number from 1, in a window that is not one: NaN would let every
  // request through, a window of 0 too.
  const wrongLimits = [
    { limit: Number.NaN, windowMs: MINUTE },
    { limit: 0, windowMs: MINUTE },
    { limit: 2.5, windowMs: MINUTE },
    { limit: Number.POSITIVE_INFINITY, windowMs: MINUTE },
    { limit: 3, windowMs: Number.NaN },
    { limit: 3, windowMs: 0 },
    { limit: 3, windowMs: 1.5 },
  ];

  it('SR-008: a limit read wrong is a fault of the request, never an open door, and counts nothing', async () => {
    let hits = 0;
    const counting: RateLimitCounter = {
      hit: () => Promise.resolve({ count: (hits += 1), resetInMs: MINUTE }),
    };
    const limiter = make(counting);

    for (const wrong of wrongLimits) {
      await expect(limiter.check('read', 'ip:1', wrong), JSON.stringify(wrong)).rejects.toThrow(
        new RangeError(
          'The limit of read must be a whole number of hits from 1 in a whole number of milliseconds from 1.',
        ),
      );
      await expect(limiter.enforce('sign-in', 'ip:1', wrong)).rejects.toBeInstanceOf(RangeError);
    }
    expect(hits).toBe(0);
    // The smallest limit and window are 1.
    expect(await limiter.check('read', 'ip:1', { limit: 1, windowMs: 1 })).toEqual({
      ok: true,
      remaining: 0,
    });
  });

  it('SR-008: a fallback limit read wrong stops the boot', () => {
    for (const wrong of wrongLimits) {
      expect(
        () =>
          createRateLimiter({
            counter: down,
            local: createMemoryCounter(createFakeClock(NOW)),
            fallback: wrong,
          }),
        JSON.stringify(wrong),
      ).toThrow(
        new RangeError(
          'The fallback limit must be a whole number of hits from 1 in a whole number of milliseconds from 1.',
        ),
      );
    }
    expect(() =>
      createRateLimiter({
        counter: down,
        local: createMemoryCounter(createFakeClock(NOW)),
        fallback: { limit: 1, windowMs: 1 },
      }),
    ).not.toThrow();
  });
});

describe('the counters: the edges (RULES RT-22)', () => {
  it('SR-008: a counter that answers something else says so', async () => {
    const counter = createValkeyCounter({ eval: () => Promise.resolve('OK') });
    await expect(counter.hit('a', MINUTE)).rejects.toThrow(
      new TypeError('The rate limit counter answered with something unexpected.'),
    );
  });

  it('SR-007: a key that starts a new window becomes the newest, so the oldest one in force goes first', async () => {
    const clock = createFakeClock(NOW);
    const counter = createMemoryCounter(clock, { maxKeys: 3 });
    await counter.hit('a', MINUTE);
    clock.advance(30_000);
    await counter.hit('b', MINUTE);
    await counter.hit('c', MINUTE);
    // a's window ends; its new one makes it the newest: b, c, a.
    clock.advance(31_000);
    expect((await counter.hit('a', MINUTE)).count).toBe(1);
    // Full of windows in force: d makes b, the oldest, go, and only b.
    await counter.hit('d', MINUTE);
    expect((await counter.hit('a', MINUTE)).count).toBe(2);
    expect((await counter.hit('c', MINUTE)).count).toBe(2);
    expect((await counter.hit('b', MINUTE)).count).toBe(1);
  });
});

describe('the memory counter: right after a sweep (RULES RT-22)', () => {
  it('SR-007: an ended window that is hit again within the second after a sweep becomes the newest', async () => {
    const clock = createFakeClock(NOW);
    const counter = createMemoryCounter(clock, { maxKeys: 3 });
    for (const key of ['a', 'b', 'c']) await counter.hit(key, MINUTE);
    // Full: d sweeps (nothing has ended) and makes a, the oldest, go: b, c, d.
    await counter.hit('d', MINUTE);
    // Full, and no sweep within the second: s makes b go: c, d, s.
    await counter.hit('s', 1);
    // s has ended; hit again, it is out and in again, the newest: c, d, s, and nothing goes.
    clock.advance(2);
    expect((await counter.hit('s', MINUTE)).count).toBe(1);
    expect((await counter.hit('c', MINUTE)).count).toBe(2);
  });
});

describe('the memory counter: the sweep keeps the windows in force (SR-007, CR-40)', () => {
  // Full, with the oldest key in force and a newer one whose window ends `endsInMs` later. A sweep
  // frees the ended one, so the oldest stays; with no sweep, the oldest goes and starts again at 1.
  async function fullWithAShortWindow(endsInMs: number) {
    const clock = createFakeClock(NOW);
    const counter = createMemoryCounter(clock, { maxKeys: 3 });
    await counter.hit('long', MINUTE);
    await counter.hit('short', endsInMs);
    await counter.hit('other', MINUTE);
    return { clock, counter };
  }

  // Full right after a sweep (nothing had ended, so `first` went): long, short, y.
  async function fullRightAfterASweep() {
    const clock = createFakeClock(NOW);
    const counter = createMemoryCounter(clock, { maxKeys: 3 });
    await counter.hit('first', MINUTE);
    await counter.hit('long', MINUTE);
    await counter.hit('short', 500);
    await counter.hit('y', MINUTE);
    return { clock, counter };
  }

  it('SR-007: when full, the ended windows go first, so the oldest one in force stays', async () => {
    const { clock, counter } = await fullWithAShortWindow(200);
    // Half a second on: no sweep ran while there was room, so this first one runs now.
    clock.advance(500);
    await counter.hit('new', MINUTE);
    expect((await counter.hit('long', MINUTE)).count).toBe(2);
    expect((await counter.hit('other', MINUTE)).count).toBe(2);
    expect((await counter.hit('new', MINUTE)).count).toBe(2);
  });

  it('SR-007: a window that ends at this very millisecond is swept as ended', async () => {
    const { clock, counter } = await fullWithAShortWindow(500);
    clock.advance(500);
    await counter.hit('new', MINUTE);
    expect((await counter.hit('long', MINUTE)).count).toBe(2);
  });

  it('SR-007: within a second of a sweep there is no other, so the oldest goes even when a newer one has ended', async () => {
    const { clock, counter } = await fullRightAfterASweep();
    clock.advance(999);
    await counter.hit('z', MINUTE);
    expect((await counter.hit('long', MINUTE)).count).toBe(1);
  });

  it('SR-007: a second after a sweep, the next one runs', async () => {
    const { clock, counter } = await fullRightAfterASweep();
    clock.advance(1000);
    await counter.hit('z', MINUTE);
    expect((await counter.hit('long', MINUTE)).count).toBe(2);
    expect((await counter.hit('y', MINUTE)).count).toBe(2);
  });
});

// Last in the file: the tests of the sweep above fail a change to it at once, before this one would
// run it 10^5 times.
describe('the memory counter: a big input (RULES CR-40)', () => {
  it(
    'SR-007, CR-40: 10^5 different callers do not fill the memory, and each hit is quick',
    async () => {
      const clock = createFakeClock(NOW);
      const counter = createMemoryCounter(clock, { maxKeys: 1000 });
      const budget = cpuBudget(3_000);

      // 50 new callers a second, each with a window of a minute: the memory stays full of windows in
      // force and a sweep runs every second, as on a busy server. A change that drops the once a
      // second rule sweeps at every hit, 50 times as often as here; the mutation run takes code that
      // runs 100 times as often as in the plain run for a loop that never ends (a timeout, not a
      // failed test), so this test must sweep often too.
      for (let caller = 0; caller < 100_000; caller += 1) {
        await counter.hit(`ip:${String(caller)}`, MINUTE);
        clock.advance(20);
        if (caller % 1000 === 0) budget.check();
      }
      expect((await counter.hit('ip:99999', MINUTE)).count).toBe(2);
      expect((await counter.hit('ip:0', MINUTE)).count).toBe(1);
    },
    BIG_INPUT_MS,
  );
});
