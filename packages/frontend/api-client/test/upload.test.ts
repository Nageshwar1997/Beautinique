import { afterEach, describe, expect, it } from 'vitest';

import { ApiError, CLIENT_ERRORS, sendFile, toUiError, UPLOAD_FAILED } from '../src/index.ts';
import { startServer, type Handler, type TestServer } from './utils/server.ts';

const FILE = new Blob(['%PDF-1.7 a small file'], { type: 'application/pdf' });
const HEADERS = { 'content-type': 'application/pdf', 'content-length': '999' };

let server: TestServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const open = async (handler: Handler) => {
  server = await startServer(handler);
  return { url: `${server.url}/bucket/key?X-Amz-Signature=abc`, seen: server.seen };
};
const failureOf = async (call: Promise<void>): Promise<ApiError> => {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof ApiError)) throw new Error('It did not fail with an ApiError.');
  return error;
};

describe('a file straight to the storage (SR-007)', () => {
  it('is put at the signed address, with the signed type and nothing of the app', async () => {
    const { url, seen } = await open(() => ({ status: 200 }));
    await sendFile({ method: 'PUT', url, headers: HEADERS }, FILE);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      method: 'PUT',
      url: '/bucket/key?X-Amz-Signature=abc',
      body: '%PDF-1.7 a small file',
    });
    const headers = seen[0]?.headers ?? {};
    expect(headers['content-type']).toBe('application/pdf');
    // The size of the file, not the one that was signed: a browser gives it itself.
    expect(headers['content-length'] ?? String(FILE.size)).toBe(String(FILE.size));
    expect(Object.keys(headers).filter((name) => name.startsWith('x-beautinique'))).toEqual([]);
    expect(headers.cookie).toBeUndefined();
  });

  it('tells how much is sent, up to all of it', async () => {
    const { url } = await open(() => ({ status: 200 }));
    const told: number[] = [];
    await sendFile({ method: 'PUT', url, headers: HEADERS }, FILE, {
      onProgress: (sent) => told.push(sent),
    });
    expect(told.at(-1)).toBe(1);
    expect(told.every((sent) => sent >= 0 && sent <= 1)).toBe(true);
  });

  it.each([403, 500, 503])('a %i of the storage is said in our words, once', async (status) => {
    const { url, seen } = await open(() => ({
      status,
      text: '<Error><Code>AccessDenied</Code></Error>',
      headers: { 'content-type': 'application/xml' },
    }));
    const error = await failureOf(sendFile({ method: 'PUT', url, headers: HEADERS }, FILE));
    expect(error).toMatchObject({
      status: 0,
      code: UPLOAD_FAILED,
      message: 'The file was not sent. Try again.',
    });
    // A 403 here is of the address, never "you may not" (DS-6.6).
    expect(toUiError(error).kind).toBe('unknown');
    expect(seen).toHaveLength(1);
  });

  it('a line that breaks is no answer', async () => {
    const { url } = await open(() => ({ hangUp: true }));
    const error = await failureOf(sendFile({ method: 'PUT', url, headers: HEADERS }, FILE));
    expect(error.code).toBe(CLIENT_ERRORS.NETWORK_ERROR);
  });

  it('is stopped by its signal', async () => {
    const stop = new AbortController();
    const { url } = await open(() => {
      stop.abort();
      return { status: 200, delayMs: 5_000 };
    });
    const call = sendFile({ method: 'PUT', url, headers: HEADERS }, FILE, { signal: stop.signal });
    expect((await failureOf(call)).code).toBe(CLIENT_ERRORS.ABORTED);
  });
});
