import { createHash } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import {
  FAKE_LEAKED_PASSWORDS,
  fakeLeakCheck,
  HIBP_RANGE_URL,
  hibpLeakCheck,
} from '../src/leak-check.ts';

const sha1 = (text: string) => createHash('sha1').update(text, 'utf8').digest('hex').toUpperCase();

function answering(body: string, status = 200) {
  return vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })));
}

describe('hibpLeakCheck (SR-013, AC-IDENTITY-5)', () => {
  const password = 'correct horse battery';
  const hash = sha1(password);

  it('asks for the first 5 hex only, with padding, and finds the rest in the answer', async () => {
    const get = answering(`0000000000000000000000000000000000A:3\r\n${hash.slice(5)}:42\r\n`);
    expect(await hibpLeakCheck({ fetch: get }).check(password)).toBe('leaked');
    const [url, init] = get.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${HIBP_RANGE_URL}${hash.slice(0, 5)}`);
    expect(init.headers).toEqual({ 'Add-Padding': 'true' });
  });

  it('a padding line (count 0) and a missing line are clean', async () => {
    expect(await hibpLeakCheck({ fetch: answering(`${hash.slice(5)}:0\n`) }).check(password)).toBe(
      'clean',
    );
    expect(await hibpLeakCheck({ fetch: answering('ABC:1\n') }).check(password)).toBe('clean');
  });

  it('an API that fails, answers an error or takes too long is unknown, never an error', async () => {
    const down = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('fetch failed')));
    expect(await hibpLeakCheck({ fetch: down }).check(password)).toBe('unknown');
    expect(await hibpLeakCheck({ fetch: answering('', 503) }).check(password)).toBe('unknown');
    const slow = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('timed out', 'TimeoutError'));
          });
        }),
    );
    expect(await hibpLeakCheck({ fetch: slow, timeoutMs: 10 }).check(password)).toBe('unknown');
  });
});

describe('fakeLeakCheck', () => {
  it('calls its fixed list leaked and every other password clean', async () => {
    const check = fakeLeakCheck();
    expect(check.name).toBe('fake');
    expect(await check.check(FAKE_LEAKED_PASSWORDS[0] as string)).toBe('leaked');
    expect(await check.check('a fine long password')).toBe('clean');
  });
});
