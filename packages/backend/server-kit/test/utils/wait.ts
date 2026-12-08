/**
 * The most a test waits for an answer of its own process or of a local server (RULES RT-25: every
 * wait has its limit). Such an answer takes milliseconds; a change that keeps one from coming fails
 * the test here, at once and by name, instead of running until the test's own timeout.
 */
export const WAIT_MS = 3_000;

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
