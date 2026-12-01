import { afterEach, describe, expect, it } from 'vitest';

import { wakeServer } from '../src/index.ts';
import { sleep } from '../src/sleep.ts';
import { startServer, type TestServer } from './utils/server.ts';

let server: TestServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('wakeServer (§5 rule 14)', () => {
  it('is true once /wake answers, and sends no cookie and no custom header', async () => {
    server = await startServer(() => ({ status: 204 }));

    await expect(wakeServer(`${server.url}/wake`)).resolves.toBe(true);
    expect(server.seen[0]?.url).toBe('/wake');
    expect(server.seen[0]?.headers.cookie).toBeUndefined();
    expect(server.seen[0]?.headers['x-beautinique-app']).toBeUndefined();
  });

  it('is false while the server does not answer well', async () => {
    server = await startServer(() => ({ status: 503 }));
    await expect(wakeServer(`${server.url}/wake`)).resolves.toBe(false);
    await server.close();

    server = await startServer(() => ({ hangUp: true }));
    await expect(wakeServer(`${server.url}/wake`)).resolves.toBe(false);
    await server.close();

    server = await startServer(() => ({ status: 204, delayMs: 300 }));
    await expect(wakeServer(`${server.url}/wake`, { timeoutMs: 30 })).resolves.toBe(false);
  });

  it('a stopped wake is ABORTED', async () => {
    server = await startServer(() => ({ status: 204, delayMs: 300 }));
    const controller = new AbortController();
    setTimeout(() => {
      controller.abort();
    }, 20);

    await expect(
      wakeServer(`${server.url}/wake`, { signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('takes only an http or https address', async () => {
    await expect(wakeServer('ftp://example.com/wake')).rejects.toThrow(RangeError);
    await expect(wakeServer('not a url')).rejects.toThrow(TypeError);
  });
});

describe('sleep', () => {
  it('waits, and a signal stops it', async () => {
    const started = Date.now();
    await sleep(20);
    expect(Date.now() - started).toBeGreaterThanOrEqual(15);

    const controller = new AbortController();
    const waiting = sleep(10_000, controller.signal);
    controller.abort();
    await expect(waiting).rejects.toMatchObject({ code: 'ABORTED' });

    await expect(sleep(10, controller.signal)).rejects.toMatchObject({ code: 'ABORTED' });
    await expect(sleep(5, new AbortController().signal)).resolves.toBeUndefined();
  });
});
