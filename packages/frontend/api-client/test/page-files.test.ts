import { afterEach, describe, expect, it, vi } from 'vitest';

import { refreshPageFiles } from '../src/index.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function withFiles(answers: Readonly<Record<string, () => Promise<Response>>>) {
  const asked = vi.fn((href: string) => answers[href]?.());
  const querySelectorAll = vi.fn(() => Object.keys(answers).map((href) => ({ href })));
  vi.stubGlobal('document', { querySelectorAll });
  vi.stubGlobal('fetch', asked);
  return asked;
}

describe("refreshPageFiles: the page's files past the browser's cache", () => {
  it('asks for each once, reads it to its end, and passes over one that fails', async () => {
    const whole = new Response('export {}');
    const asked = withFiles({
      '/assets/gone.js': () => Promise.reject(new TypeError('Failed to fetch')),
      '/assets/page.js': () => Promise.resolve(whole),
    });
    await expect(refreshPageFiles()).resolves.toBeUndefined();
    expect(asked.mock.calls).toEqual([
      ['/assets/gone.js', { cache: 'reload' }],
      ['/assets/page.js', { cache: 'reload' }],
    ]);
    expect(whole.bodyUsed).toBe(true);
  });

  it('waits 5 seconds at most for one that never comes', async () => {
    vi.useFakeTimers();
    withFiles({ '/assets/slow.js': () => new Promise(() => undefined) });
    const done = vi.fn();
    void refreshPageFiles().then(done);
    await vi.advanceTimersByTimeAsync(4999);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledOnce();
  });
});
