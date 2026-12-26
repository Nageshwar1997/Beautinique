import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { createOwedAlerts, OWED_ALERTS_MAX } from '../src/owed-alerts.ts';

/** A notify that can be away, and what it was asked. */
function open() {
  const asked: string[] = [];
  const lines: { fields: Readonly<Record<string, unknown>>; message: string }[] = [];
  const notify = { failure: undefined as Error | undefined };
  const owed = createOwedAlerts({
    logger: { error: (fields, message) => lines.push({ fields, message }) },
  });
  const call = (name: string) => () => {
    asked.push(name);
    return notify.failure === undefined ? Promise.resolve() : Promise.reject(notify.failure);
  };
  const tell = (key: string, name = key, kind = 'kind') =>
    owed.tell({ kind, key }, call(name), 'It could not be told.');
  /** What the next beat asks. */
  const beat = async () => {
    asked.length = 0;
    await owed.tellOwed();
    return [...asked];
  };
  return { asked, lines, notify, owed, tell, beat };
}

const away = new Error('notify is away');

describe('the alerts that notify does not take', () => {
  it('one that it takes is told once, and is not held', async () => {
    const { asked, lines, tell, beat } = open();
    await tell('a');
    expect(asked).toEqual(['a']);
    expect(lines).toEqual([]);
    expect(await beat()).toEqual([]);
  });

  it('one that it does not take is a log line, and is told at each beat until it is taken', async () => {
    const { lines, notify, tell, beat } = open();
    notify.failure = away;
    await tell('a');
    expect(lines).toEqual([
      { fields: { err: away, kind: 'kind', key: 'a' }, message: 'It could not be told.' },
    ]);
    expect(await beat()).toEqual(['a']);
    expect(await beat()).toEqual(['a']);
    notify.failure = undefined;
    expect(await beat()).toEqual(['a']);
    expect(await beat()).toEqual([]);
    expect(lines).toHaveLength(1);
  });

  it('while notify is away a beat asks once, and then all of them go in their order', async () => {
    const { notify, tell, beat } = open();
    notify.failure = away;
    await tell('a');
    await tell('b');
    // Another kind with the same key is an alert of its own.
    await tell('a', 'other a', 'other');
    expect(await beat()).toEqual(['a']);
    notify.failure = undefined;
    expect(await beat()).toEqual(['a', 'b', 'other a']);
    expect(await beat()).toEqual([]);
  });

  it('the last word on a key stands, taken or held', async () => {
    const { notify, tell, beat } = open();
    notify.failure = away;
    await tell('a', 'raise a');
    await tell('b', 'raise b');
    await tell('a', 'resolve a');
    notify.failure = undefined;
    await tell('b', 'resolve b');
    expect(await beat()).toEqual(['resolve a']);
  });

  it('what is said on a key while a beat waits for notify is not lost, nor told over', async () => {
    const { asked, notify, owed, tell, beat } = open();
    notify.failure = away;
    let answer = (): void => undefined;
    let first = true;
    await owed.tell(
      { kind: 'kind', key: 'a' },
      () => {
        if (first) {
          first = false;
          return Promise.reject(away);
        }
        asked.push('raise a');
        return new Promise<void>((resolve) => {
          answer = resolve;
        });
      },
      'It could not be told.',
    );
    await tell('b', 'raise b');

    asked.length = 0;
    const waiting = owed.tellOwed();
    // Another beat in the meantime asks nothing: the first is still at it.
    await owed.tellOwed();
    await tell('a', 'resolve a');
    notify.failure = undefined;
    await tell('b', 'resolve b');
    answer();
    await waiting;
    expect(asked).toEqual(['raise a', 'resolve a', 'resolve b']);
    expect(await beat()).toEqual(['resolve a']);
    expect(await beat()).toEqual([]);
  });

  describe('two calls on a key at once', () => {
    /** A call that notify answers when the test says so, and at once when it is asked again. */
    const slow = (asked: string[], name: string) => {
      const answer = { take: (): void => undefined, fail: (): void => undefined };
      let again = false;
      const work = () => {
        asked.push(name);
        if (again) return Promise.resolve();
        again = true;
        return new Promise<void>((resolve, reject) => {
          answer.take = resolve;
          answer.fail = () => {
            reject(away);
          };
        });
      };
      return { work, answer };
    };
    const start = (first: string, second: string) => {
      const opened = open();
      const older = slow(opened.asked, first);
      const newer = slow(opened.asked, second);
      const about = { kind: 'kind', key: 'a' };
      const told = [older, newer].map(({ work }) => opened.owed.tell(about, work, 'Not told.'));
      // Both are asked at once: neither waits for the other, nor for a beat.
      expect(opened.asked).toEqual([first, second]);
      return { ...opened, older: older.answer, newer: newer.answer, told };
    };

    it.each([
      ['raise a', 'resolve a'],
      ['resolve a', 'raise a'],
    ])('%s that fails after %s was taken is not held: the newer one stands', async (...names) => {
      const { lines, older, newer, told, beat } = start(...names);
      newer.take();
      await told[1];
      older.fail();
      await told[0];
      // It is a log line all the same.
      expect(lines).toHaveLength(1);
      expect(await beat()).toEqual([]);
    });

    it.each(['fails', 'is taken'])(
      'the newer one that fails is held, whether the older one %s after it or before it',
      async (end) => {
        for (const order of ['after', 'before']) {
          const { older, newer, told, beat } = start('raise a', 'resolve a');
          const endOlder = async () => {
            if (end === 'fails') older.fail();
            else older.take();
            await told[0];
          };
          if (order === 'before') await endOlder();
          newer.fail();
          await told[1];
          if (order === 'after') await endOlder();

          expect(await beat(), order).toEqual(['resolve a']);
          expect(await beat(), order).toEqual([]);
        }
      },
    );

    it('a beat does not ask again what still waits for notify', async () => {
      const { newer, told, beat, older } = start('raise a', 'resolve a');
      expect(await beat()).toEqual([]);
      newer.take();
      older.take();
      await Promise.all(told);
      expect(await beat()).toEqual([]);
    });
  });

  it('what notify can never take is a log line only', async () => {
    const { lines, notify, tell, beat } = open();
    notify.failure = new ZodError([]);
    await tell('a');
    expect(lines).toHaveLength(1);
    expect(await beat()).toEqual([]);
  });

  it('at most 100 are held: past it the oldest goes', async () => {
    const { notify, tell, beat } = open();
    notify.failure = away;
    for (let n = 0; n < OWED_ALERTS_MAX; n += 1) await tell(String(n));
    // One that is told again is the newest.
    await tell('0', '0 again');
    await tell('one more');
    notify.failure = undefined;
    const told = await beat();
    expect(told).toHaveLength(OWED_ALERTS_MAX);
    expect(told.slice(0, 1)).toEqual(['2']);
    expect(told.slice(-2)).toEqual(['0 again', 'one more']);
  });
});
