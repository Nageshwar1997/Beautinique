import { DEFAULT_TIMEOUT_MS } from './timeouts.ts';

// This file imports nothing heavy (D-542 rule 1): the Customer app's first load has the wake screen
// and not the client, whose axios, contracts and zod come in a chunk of their own meanwhile. So the
// call is the browser's `fetch`, the one exception to axios of CR-9, and the header's name is written
// here; a test keeps it equal to the contracts' `WAKE_PING_HEADER`.

export interface WakeOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** What `/wake` said. */
export interface WakeAnswer {
  /** It answered with a 2xx: the server is awake. */
  awake: boolean;
  /**
   * How often to ping it while the app is used, in whole minutes; `0` stops the ping (D-523). Only
   * when the server is awake and said it in the ping header.
   */
  pingMinutes?: number;
}

/** `WAKE_PING_HEADER` of the contracts. */
const PING_HEADER = 'X-Beautinique-Ping';

/** Whole minutes without a leading 0: the gateway sends 0 to 14. */
const PING_MINUTES = /^(0|[1-9]\d?)$/;

/** The minutes of the header, or `undefined` when it is missing or not whole minutes. */
function pingMinutesOf(header: string | null): number | undefined {
  const text = header?.trim() ?? '';
  return PING_MINUTES.test(text) ? Number(text) : undefined;
}

/**
 * Calls the server's `/wake` straight on Render before any other call (docs/ARCHITECTURE.md §5
 * rule 14): awake once it answers with a 2xx, with the background ping's interval when the server
 * says it. It sends no cookie and no custom header, as `/wake` takes neither (SR-089). A call that
 * `signal` stops rejects with the signal's reason; anything else that fails is "not awake". The
 * waking screen is the app shell's.
 */
export async function wakeServer(url: string, options: WakeOptions = {}): Promise<WakeAnswer> {
  const target = new URL(url);
  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    throw new RangeError('The wake URL is an http or https address.');
  }
  const timeout = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetch(target.href, {
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: options.signal === undefined ? timeout : AbortSignal.any([options.signal, timeout]),
    });
    if (!response.ok) return { awake: false };
    const pingMinutes = pingMinutesOf(response.headers.get(PING_HEADER));
    return pingMinutes === undefined ? { awake: true } : { awake: true, pingMinutes };
  } catch (error) {
    if (options.signal?.aborted === true) throw error;
    return { awake: false };
  }
}
