import { vi } from 'vitest';

/**
 * The most a test waits for something of its own process, a local server or the test containers
 * (RULES RT-25: every wait has its limit). What it waits for takes well under a second; a change
 * that keeps it from coming fails the test here, by name, instead of at the test's own timeout.
 */
export const WAIT_MS = 5_000;

export interface Waits {
  /** Waits as `vi.waitFor` does, for at most WAIT_MS. */
  waitUntil: <T>(check: () => T | Promise<T>) => Promise<T>;
  /** What the promise gives, or a failure after WAIT_MS that names what did not come. */
  within: <T>(promise: Promise<T>, what: string) => Promise<T>;
  /** `fetch`, given up after WAIT_MS, or sooner at the request's own signal. */
  fetchWithin: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
}

/**
 * The waits of one test file, made as the file runs. Once one of them has run out, the next ones
 * fail at once: what they wait for is broken, and waiting again in each test only holds the run.
 * A package with integration tests runs every test of a mutant (Stryker's `disableBail`, so that
 * its `afterAll` drops its database), so WAIT_MS in each of many tests adds up past the mutant's
 * time limit: a timeout, not a kill.
 */
export function createWaits(): Waits {
  let ranOut: unknown;
  const notAgain = (): void => {
    if (ranOut !== undefined) {
      throw new Error('An earlier wait of this file ran out, so this one is not made.', {
        cause: ranOut,
      });
    }
  };
  return {
    waitUntil: async (check) => {
      notAgain();
      try {
        return await vi.waitFor(check, { timeout: WAIT_MS, interval: 20 });
      } catch (error) {
        ranOut = error;
        throw error;
      }
    },
    within: async (promise, what) => {
      notAgain();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          const error = new Error(`${what} did not come in ${String(WAIT_MS)} ms.`);
          ranOut = error;
          reject(error);
        }, WAIT_MS);
      });
      try {
        return await Promise.race([promise, late]);
      } finally {
        clearTimeout(timer);
      }
    },
    fetchWithin: async (input, init = {}) => {
      notAgain();
      const limit = AbortSignal.timeout(WAIT_MS);
      const own = init.signal ?? undefined;
      try {
        return await fetch(input, {
          ...init,
          signal: own === undefined ? limit : AbortSignal.any([own, limit]),
        });
      } catch (error) {
        if (limit.aborted) {
          ranOut = new Error(`An answer did not come in ${String(WAIT_MS)} ms.`, { cause: error });
        }
        throw error;
      }
    },
  };
}
