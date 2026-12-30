import { ApiError } from '@beautinique/shared-contracts';
import axios, { AxiosError } from 'axios';

import { abortedError, networkError, timeoutError } from './errors.ts';

// A file goes from the browser straight to the storage, with an address that the server signed
// (SR-007, docs/ARCHITECTURE.md §7 rule 1): never through the API, so none of the app's headers, its
// cookies or its retries belong here. A file of its own, which only the pages that upload load.

/** Where a file goes, as a route of the server signed it: its address and the headers it counts on. */
export interface SignedUpload {
  method: 'PUT';
  url: string;
  headers: Readonly<Record<string, string>>;
}

export interface SendFileOptions {
  /** Stops it: the call then fails with `ABORTED`. */
  signal?: AbortSignal;
  /** How much of the file is sent, from 0 to 1. */
  onProgress?: (sent: number) => void;
}

/** The code of a file that the storage did not take: its address ran out, or it is not well. */
export const UPLOAD_FAILED = 'UPLOAD_FAILED';

/** As long as a signed address lives: a large file on a slow line takes minutes. */
export const UPLOAD_TIMEOUT_MS = 10 * 60_000;

/** The browser gives the size of the body itself, and does not let a page do it. */
const BROWSER_HEADERS: ReadonlySet<string> = new Set(['content-length', 'host']);

/**
 * Sends a file to its signed address. It is not tried again here: an address may have run out, so
 * whoever asks again asks the server for a new one first.
 */
export async function sendFile(
  upload: SignedUpload,
  file: Blob,
  { signal, onProgress }: SendFileOptions = {},
): Promise<void> {
  const headers = Object.fromEntries(
    Object.entries(upload.headers).filter(([name]) => !BROWSER_HEADERS.has(name.toLowerCase())),
  );
  let status: number;
  try {
    const answer = await axios.request<string>({
      method: upload.method,
      url: upload.url,
      headers,
      data: file,
      timeout: UPLOAD_TIMEOUT_MS,
      withCredentials: false,
      withXSRFToken: false,
      maxRedirects: 0,
      responseType: 'text',
      transformRequest: [(data: unknown) => data],
      transformResponse: [(data: unknown) => data],
      validateStatus: () => true,
      transitional: { clarifyTimeoutError: true },
      ...(signal === undefined ? {} : { signal }),
      ...(onProgress === undefined
        ? {}
        : {
            onUploadProgress: ({ loaded }) => {
              onProgress(file.size === 0 ? 1 : Math.min(1, loaded / file.size));
            },
          }),
    });
    status = answer.status;
  } catch (error) {
    if (axios.isCancel(error)) throw abortedError();
    if (!axios.isAxiosError(error)) throw error;
    throw error.code === AxiosError.ETIMEDOUT ? timeoutError() : networkError();
  }
  // The storage answers in words of its own, for a developer: the page says it in ours.
  if (status < 200 || status > 299) {
    throw new ApiError(0, UPLOAD_FAILED, 'The file was not sent. Try again.', undefined);
  }
}
