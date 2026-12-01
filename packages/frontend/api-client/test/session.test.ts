import { ApiError } from '@beautinique/shared-contracts';
import { describe, expect, it, vi } from 'vitest';

import { createSessionGuard } from '../src/session.ts';

describe('createSessionGuard (SR-028)', () => {
  it('one refresh for the calls that wait together, and a new one after it ends', async () => {
    const refresh = vi.fn(() => Promise.resolve({ status: 204, body: undefined }));
    const guard = createSessionGuard(refresh, () => undefined);

    const together = await Promise.all([guard.renew(), guard.renew(), guard.renew()]);
    expect(together).toEqual(Array.from({ length: 3 }, () => ({ result: 'renewed' })));
    expect(refresh).toHaveBeenCalledTimes(1);

    await guard.renew();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('only a 401 or a 403 ends the session, and it is told once', async () => {
    for (const status of [401, 403]) {
      const onEnd = vi.fn();
      const guard = createSessionGuard(() => Promise.resolve({ status, body: undefined }), onEnd);

      await expect(Promise.all([guard.renew(), guard.renew()])).resolves.toEqual([
        { result: 'ended' },
        { result: 'ended' },
      ]);
      expect(onEnd).toHaveBeenCalledTimes(1);
    }
  });

  it('a busy server or a limit leaves the session as it is', async () => {
    for (const status of [429, 500, 503]) {
      const onEnd = vi.fn();
      const answer = { status, body: undefined };
      const guard = createSessionGuard(() => Promise.resolve(answer), onEnd);

      await expect(guard.renew()).resolves.toEqual({ result: 'unknown', answer });
      expect(onEnd).not.toHaveBeenCalled();
    }
  });

  it('a refresh with no answer leaves the session as it is', async () => {
    const onEnd = vi.fn();
    const failure = new ApiError(0, 'NETWORK_ERROR', 'No answer.', undefined);
    const guard = createSessionGuard(() => Promise.reject(failure), onEnd);

    await expect(guard.renew()).resolves.toEqual({ result: 'unknown', answer: failure });
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('a fault of the code goes on as it is, and the next renew tries again', async () => {
    const refresh = vi
      .fn<() => Promise<{ status: number; body: unknown }>>()
      .mockRejectedValueOnce(new TypeError('broken'))
      .mockResolvedValueOnce({ status: 204, body: undefined });
    const guard = createSessionGuard(refresh, () => undefined);

    await expect(guard.renew()).rejects.toThrow('broken');
    await expect(guard.renew()).resolves.toEqual({ result: 'renewed' });
  });

  it('without a refresh, the session ends every time', async () => {
    const onEnd = vi.fn();
    const guard = createSessionGuard(undefined, onEnd);

    await guard.renew();
    await guard.renew();
    expect(onEnd).toHaveBeenCalledTimes(2);
  });
});
