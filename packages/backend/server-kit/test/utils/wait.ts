/**
 * The most a test waits for an answer of its own process or of a local server (RULES RT-25: every
 * wait has its limit). Such an answer takes milliseconds; a change that keeps one from coming fails
 * the test here, at once and by name, instead of running until the test's own timeout.
 */
export const WAIT_MS = 3_000;

// The clock of the waits is the real one, taken as this file loads: a test on fake timers
// (`vi.useFakeTimers`) moves only its own clock, and a wait of it still ends.
const { setTimeout: realSetTimeout, clearTimeout: realClearTimeout } = globalThis;

export interface Waits {
  /** `fetch`, given up after WAIT_MS, or sooner at the request's own signal. */
  fetchWithin: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  /** What the promise gives, or a failure after WAIT_MS that names what did not come. */
  within: <T>(promise: Promise<T>, what: string) => Promise<T>;
}

/**
 * The waits of one test file, made as the file runs. Once one of them has run out, the next ones
 * fail at once: what they wait for is broken, and a wait of WAIT_MS in each test only holds the
 * run. A package with integration tests runs every test of a mutant (Stryker's `disableBail`), so
 * WAIT_MS in each of 20 tests adds up past the mutant's time limit: a timeout, not a kill.
 */
export function createWaits(): Waits {
  let ranOut: Error | undefined;
  const notAgain = (): void => {
    if (ranOut !== undefined) {
      throw new Error('An earlier wait of this file ran out, so this one is not made.', {
        cause: ranOut,
      });
    }
  };
  return {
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
    within: async (promise, what) => {
      notAgain();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_resolve, reject) => {
        timer = realSetTimeout(() => {
          ranOut = new Error(`${what} did not come in ${String(WAIT_MS)} ms.`);
          reject(ranOut);
        }, WAIT_MS);
      });
      try {
        return await Promise.race([promise, late]);
      } finally {
        realClearTimeout(timer);
      }
    },
  };
}
