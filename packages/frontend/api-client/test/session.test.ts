import { ApiError } from '@beautinique/shared-contracts';
import { describe, expect, it, vi } from 'vitest';

import { createSessionGuard } from '../src/session.ts';

const answer = (status: number) => ({ status, body: undefined });

describe('createSessionGuard (SR-028)', () => {
  it('one refresh for the calls that wait together', async () => {
    const refresh = vi.fn(() => Promise.resolve(answer(204)));
    const guard = createSessionGuard(refresh, () => undefined);
    const sentAt = guard.mark();

    const together = await Promise.all([
      guard.renew(sentAt),
      guard.renew(sentAt),
      guard.renew(sentAt),
    ]);
    expect(together).toEqual(Array.from({ length: 3 }, () => ({ result: 'renewed' })));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('a 401 of a call sent before a refresh ended takes that refresh, and starts none', async () => {
    const refresh = vi.fn(() => Promise.resolve(answer(204)));
    const guard = createSessionGuard(refresh, () => undefined);
    const sentAt = guard.mark();

    await guard.renew(sentAt);
    await expect(guard.renew(sentAt)).resolves.toEqual({ result: 'renewed' });
    expect(refresh).toHaveBeenCalledTimes(1);

    // A call sent after it is of the new session: its 401 refreshes again.
    await guard.renew(guard.mark());
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('only a 401 or a 403 ends the session, and it is told once, however late the other 401s come', async () => {
    for (const status of [401, 403]) {
      const onEnd = vi.fn();
      const refresh = vi.fn(() => Promise.resolve(answer(status)));
      const guard = createSessionGuard(refresh, onEnd);
      const sentAt = guard.mark();

      await expect(Promise.all([guard.renew(sentAt), guard.renew(sentAt)])).resolves.toEqual([
        { result: 'ended' },
        { result: 'ended' },
      ]);
      await expect(guard.renew(sentAt)).resolves.toEqual({ result: 'ended' });
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalledTimes(1);
    }
  });

  it('a busy server or a limit leaves the session as it is, and the next 401 tries again', async () => {
    for (const status of [429, 500, 503]) {
      const onEnd = vi.fn();
      const refresh = vi.fn(() => Promise.resolve(answer(status)));
      const guard = createSessionGuard(refresh, onEnd);
      const sentAt = guard.mark();

      await expect(guard.renew(sentAt)).resolves.toEqual({
        result: 'unknown',
        answer: answer(status),
      });
      await guard.renew(sentAt);
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(onEnd).not.toHaveBeenCalled();
    }
  });

  it('a refresh with no answer leaves the session as it is', async () => {
    const onEnd = vi.fn();
    const failure = new ApiError(0, 'NETWORK_ERROR', 'No answer.', undefined);
    const guard = createSessionGuard(() => Promise.reject(failure), onEnd);

    await expect(guard.renew(guard.mark())).resolves.toEqual({
      result: 'unknown',
      answer: failure,
    });
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('a fault of the code goes on as it is, and the next renew tries again', async () => {
    const refresh = vi
      .fn<() => Promise<{ status: number; body: unknown }>>()
      .mockRejectedValueOnce(new TypeError('broken'))
      .mockResolvedValueOnce(answer(204));
    const guard = createSessionGuard(refresh, () => undefined);

    await expect(guard.renew(guard.mark())).rejects.toThrow('broken');
    await expect(guard.renew(guard.mark())).resolves.toEqual({ result: 'renewed' });
  });

  it('without a refresh, a 401 ends the session; a later session ends again', async () => {
    const onEnd = vi.fn();
    const guard = createSessionGuard(undefined, onEnd);
    const sentAt = guard.mark();

    await guard.renew(sentAt);
    await guard.renew(sentAt);
    expect(onEnd).toHaveBeenCalledTimes(1);

    await guard.renew(guard.mark());
    expect(onEnd).toHaveBeenCalledTimes(2);
  });

  it('a 401 after a good refresh ends the session once for the calls sent again together', () => {
    const onEnd = vi.fn();
    const guard = createSessionGuard(() => Promise.resolve(answer(204)), onEnd);
    const resentAt = guard.mark();

    guard.end(resentAt);
    guard.end(resentAt);
    expect(onEnd).toHaveBeenCalledTimes(1);

    guard.end(guard.mark());
    expect(onEnd).toHaveBeenCalledTimes(2);
  });

  it('an end after a good refresh that came later is still told', async () => {
    const onEnd = vi.fn();
    const guard = createSessionGuard(() => Promise.resolve(answer(204)), onEnd);
    const sentAt = guard.mark();

    await guard.renew(sentAt);
    guard.end(sentAt);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
