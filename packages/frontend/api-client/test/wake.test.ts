import { WAKE_PING_HEADER } from '@beautinique/shared-contracts';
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
  it('is awake once /wake answers, and sends no cookie and no custom header', async () => {
    server = await startServer(() => ({ status: 204 }));

    await expect(wakeServer(`${server.url}/wake`)).resolves.toEqual({ awake: true });
    expect(server.seen[0]?.url).toBe('/wake');
    expect(server.seen[0]?.headers.cookie).toBeUndefined();
    expect(server.seen[0]?.headers['x-beautinique-app']).toBeUndefined();
  });

  it('is not awake while the server does not answer well', async () => {
    server = await startServer(() => ({ status: 503, headers: { 'x-beautinique-ping': '10' } }));
    await expect(wakeServer(`${server.url}/wake`)).resolves.toEqual({ awake: false });
    await server.close();

    server = await startServer(() => ({ hangUp: true }));
    await expect(wakeServer(`${server.url}/wake`)).resolves.toEqual({ awake: false });
    await server.close();

    server = await startServer(() => ({ status: 204, delayMs: 300 }));
    await expect(wakeServer(`${server.url}/wake`, { timeoutMs: 30 })).resolves.toEqual({
      awake: false,
    });
  });

  it('gives the ping interval the server says, in whole minutes, and nothing for a value it cannot read (D-523)', async () => {
    const cases: [string, number | undefined][] = [
      ['10', 10],
      ['0', 0],
      [' 14 ', 14],
      ['', undefined],
      ['010', undefined],
      ['-1', undefined],
      ['2.5', undefined],
      ['100', undefined],
      ['ten', undefined],
    ];
    for (const [header, pingMinutes] of cases) {
      server = await startServer(() => ({
        status: 204,
        headers: { [WAKE_PING_HEADER]: header },
      }));
      await expect(wakeServer(`${server.url}/wake`), header).resolves.toEqual(
        pingMinutes === undefined ? { awake: true } : { awake: true, pingMinutes },
      );
      await server.close();
      server = undefined;
    }
  });

  it('a stopped wake rejects with the reason of its signal', async () => {
    server = await startServer(() => ({ status: 204, delayMs: 300 }));
    const controller = new AbortController();
    setTimeout(() => {
      controller.abort();
    }, 20);

    await expect(
      wakeServer(`${server.url}/wake`, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('follows no redirect', async () => {
    server = await startServer(() => ({ status: 302, headers: { location: '/elsewhere' } }));

    await expect(wakeServer(`${server.url}/wake`)).resolves.toEqual({ awake: false });
    expect(server.seen).toHaveLength(1);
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
