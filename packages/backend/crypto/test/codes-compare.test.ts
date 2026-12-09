import type * as NodeCrypto from 'node:crypto';
import { timingSafeEqual } from 'node:crypto';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { createCodeHasher } from '../src/codes.ts';
import { keyringOf } from './utils/keys.ts';

// `node:crypto` with its timingSafeEqual watched, for this file only: the answer of `verify` must
// be the one of a constant-time compare, never of a compare that stops at the first difference.
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof NodeCrypto>();
  return { ...actual, timingSafeEqual: vi.fn(actual.timingSafeEqual) };
});

const otp = { purpose: 'otp', ref: '6747a1b2c3d4e5f601234567' };

describe('code hashes are compared in constant time (docs/ARCHITECTURE.md §10.3 rule 7)', () => {
  afterEach(() => {
    vi.mocked(timingSafeEqual).mockClear();
  });

  it('SR-063: verify answers with timingSafeEqual over the two MACs, for a right and a wrong code', () => {
    const codes = createCodeHasher({
      service: 'identity',
      keys: keyringOf('IDENTITY_BLIND_KEYS', 'k1'),
    });
    const hashed = codes.hash('042917', otp);
    const stored = Buffer.from(hashed.split('.')[2] as string, 'base64url');

    for (const typed of ['042917', '042918']) {
      vi.mocked(timingSafeEqual).mockClear();
      const answer = codes.verify(typed, hashed, otp);
      expect(timingSafeEqual).toHaveBeenCalledTimes(1);
      const [made, given] = vi.mocked(timingSafeEqual).mock.calls[0] as [Buffer, Buffer];
      expect(made).toHaveLength(32);
      expect(given).toEqual(stored);
      expect(answer).toBe(typed === '042917');
    }

    // Its answer is the compare's, whatever the compare says.
    vi.mocked(timingSafeEqual).mockReturnValueOnce(false);
    expect(codes.verify('042917', hashed, otp)).toBe(false);
    vi.mocked(timingSafeEqual).mockReturnValueOnce(true);
    expect(codes.verify('042918', hashed, otp)).toBe(true);
  });
});
