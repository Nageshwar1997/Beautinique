import { vi } from 'vitest';

/**
 * The most a test waits for something of its own process, a local server or the test containers
 * (RULES RT-25: every wait has its limit). What it waits for takes well under a second; a change
 * that keeps it from coming fails the test here, by name, instead of at the test's own timeout.
 */
export const WAIT_MS = 5_000;

/** `fetch`, given up after WAIT_MS, or sooner at the request's own signal. */
export const fetchWithin = (input: string | URL | Request, init: RequestInit = {}) => {
  const limit = AbortSignal.timeout(WAIT_MS);
  const own = init.signal ?? undefined;
  return fetch(input, {
    ...init,
    signal: own === undefined ? limit : AbortSignal.any([own, limit]),
  });
};

/** What the promise gives, or a failure after WAIT_MS that names what did not come. */
export async function within<T>(promise: Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${what} did not come in ${String(WAIT_MS)} ms.`));
    }, WAIT_MS);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Waits as `vi.waitFor` does, for at most WAIT_MS. Once a wait of the file has run out, the next
 * ones fail at once: what they wait for is broken, and waiting again in each test only holds the
 * run (an integration file runs all its tests, so its `afterAll` drops its database).
 */
export function createWaits(): <T>(check: () => T | Promise<T>) => Promise<T> {
  let ranOut: unknown;
  return async (check) => {
    if (ranOut !== undefined) {
      throw new Error('An earlier wait of this file ran out, so this one is not made.', {
        cause: ranOut,
      });
    }
    try {
      return await vi.waitFor(check, { timeout: WAIT_MS, interval: 20 });
    } catch (error) {
      ranOut = error;
      throw error;
    }
  };
}
