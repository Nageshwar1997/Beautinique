import axios from 'axios';

import { abortedError } from './errors.ts';
import { DEFAULT_TIMEOUT_MS } from './transport.ts';

export interface WakeOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

/**
 * Calls the server's `/wake` straight on Render before any other call (docs/ARCHITECTURE.md §5
 * rule 14): true once it answers with a 2xx, false while it does not. It sends no cookie and no
 * custom header, as `/wake` takes neither (SR-089). The waking screen is the app shell's.
 */
export async function wakeServer(url: string, options: WakeOptions = {}): Promise<boolean> {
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
    return response.status >= 200 && response.status < 300;
  } catch (error) {
    if (axios.isCancel(error)) throw abortedError();
    return false;
  }
}
