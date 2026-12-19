import { WAKE_PING_HEADER } from '@beautinique/shared-contracts';
import axios from 'axios';

import { abortedError } from './errors.ts';
import { DEFAULT_TIMEOUT_MS } from './transport.ts';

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
   * when the server is awake and said it in `WAKE_PING_HEADER`.
   */
  pingMinutes?: number;
}

/** Whole minutes without a leading 0: the gateway sends 0 to 14. */
const PING_MINUTES = /^(0|[1-9]\d?)$/;

/** The minutes of the header, or `undefined` when it is missing or not whole minutes. */
function pingMinutesOf(header: unknown): number | undefined {
  if (typeof header !== 'string') return undefined;
  const text = header.trim();
  return PING_MINUTES.test(text) ? Number(text) : undefined;
}

/**
 * Calls the server's `/wake` straight on Render before any other call (docs/ARCHITECTURE.md §5
 * rule 14): awake once it answers with a 2xx, with the background ping's interval when the server
 * says it. It sends no cookie and no custom header, as `/wake` takes neither (SR-089). The waking
 * screen is the app shell's.
 */
export async function wakeServer(url: string, options: WakeOptions = {}): Promise<WakeAnswer> {
  const target = new URL(url);
  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    throw new RangeError('The wake URL is an http or https address.');
  }
  try {
    const response = await axios.get<string>(target.href, {
      withCredentials: false,
      maxRedirects: 0,
      responseType: 'text',
      transformResponse: [(data: unknown) => data],
      validateStatus: () => true,
      timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
    if (response.status < 200 || response.status >= 300) return { awake: false };
    const pingMinutes = pingMinutesOf(response.headers[WAKE_PING_HEADER.toLowerCase()]);
    return pingMinutes === undefined ? { awake: true } : { awake: true, pingMinutes };
  } catch (error) {
    if (axios.isCancel(error)) throw abortedError();
    return { awake: false };
  }
}
