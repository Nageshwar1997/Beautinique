import { describe, expect, it, vi } from 'vitest';

import type { SerializedError } from '../src/index.ts';
import { capture } from './utils/capture.ts';

describe('createLogger: onError (docs/tasks/04-logs/TASK.md §3.2)', () => {
  it('is told of the error of an error or fatal log, as the log shows it', () => {
    const told: SerializedError[] = [];
    const { logger, lines } = capture({ onError: (error) => told.push(error) });
    const failure = Object.assign(new TypeError('the card of a@b.test failed'), { code: 'E1' });

    logger.error({ err: failure }, 'A call failed.');
    // An error given alone (a caller past the types, as pino allows).
    logger.fatal(new RangeError('out of range') as unknown as Record<string, unknown>);

    expect(told).toHaveLength(2);
    expect(told[0]).toMatchObject({ type: 'TypeError', code: 'E1' });
    expect(told[0]?.message).not.toContain('a@b.test');
    expect(told[0]).toEqual(lines()[0]?.['err']);
    expect(told[1]).toMatchObject({ type: 'RangeError', message: 'out of range' });
  });

  it('is not told of a log of a lower level, or of one with no error', () => {
    const onError = vi.fn();
    const { logger } = capture({ onError });

    logger.warn({ err: new Error('only a warning') }, 'w');
    logger.info(new Error('only info') as unknown as Record<string, unknown>);
    logger.error('a text alone');
    logger.error({ orderId: 'o1' }, 'no error');
    logger.error({ err: null }, 'a null error');
    logger.error(null as unknown as Record<string, unknown>);

    expect(onError).not.toHaveBeenCalled();
  });

  it("is told by a child's logs too, and a hook that throws does not stop the line", () => {
    const onError = vi.fn(() => {
      throw new Error('the hook broke');
    });
    const { logger, lines } = capture({ onError });

    logger.child({ requestId: 'r1' }).error({ err: 'a text error' }, 'failed');

    expect(onError).toHaveBeenCalledWith({ type: 'NonError', message: 'a text error' });
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toMatchObject({ requestId: 'r1', msg: 'failed' });
  });
});

describe('createLogger: no onError', () => {
  it('an error log with no hook is written as always', () => {
    const { logger, lines } = capture();
    logger.error({ err: new Error('boom') }, 'failed');
    expect(lines()[0]).toMatchObject({ msg: 'failed', err: { type: 'Error', message: 'boom' } });
  });
});
