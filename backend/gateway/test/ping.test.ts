import type { Server } from 'node:http';

import { createFakeClock } from '@beautinique/shared-clock';
import { WAKE_PING_HEADER } from '@beautinique/shared-contracts';
import { afterEach, describe, expect, test } from 'vitest';

import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { PING_PATH } from '../src/ping.ts';
import { testGate } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const APP = 'https://master.example.app';
const START = Date.parse('2026-12-19T10:00:00.000Z');

describe('GET and HEAD /ping, the outside pingers (D-523 rule 5)', () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  async function gateway(proxyHops = 0) {
    const served = await serve(
      createGatewayApp({
        checks: () => {
          throw new Error('/ping asks nothing of the parts of /ready');
        },
        secrets: [['master', 's'.repeat(40)]],
        proxyHops,
        origins: [APP],
        gate: testGate([]),
        clock: createFakeClock(new Date(START)),
        logger: memoryLogger(),
      }),
    );
    server = served.server;
    return served.base;
  }

  test('204 with no body for GET and for HEAD, never cached, and nothing of /wake: no CORS, no ping header, no cookie', async () => {
    expect(PING_PATH).toBe('/ping');
    const base = await gateway();
    for (const method of ['GET', 'HEAD']) {
      const answer = await fetch(`${base}/ping`, {
        method,
        headers: { origin: APP },
        redirect: 'manual',
      });
      expect([answer.status, await answer.text()], method).toEqual([204, '']);
      expect(answer.headers.get('cache-control'), method).toBe('no-store');
      for (const name of [
        'access-control-allow-origin',
        'access-control-expose-headers',
        'access-control-allow-credentials',
        WAKE_PING_HEADER,
        'vary',
        'set-cookie',
        'x-powered-by',
        'server',
        'location',
        'content-type',
      ]) {
        expect(answer.headers.get(name), `${method} ${name}`).toBeNull();
      }
    }
  });

  test('past 30 a minute from one network: 429 with Retry-After and no body; another network still gets in', async () => {
    const base = await gateway(3);
    // Behind Render's 3 hops (D-518), the caller is still one network.
    let hop = 0;
    const from = (ip: string, method = 'GET') => {
      hop += 1;
      const proxies = `172.70.${String(hop % 250)}.2, 10.27.${String(hop % 250)}.5`;
      return fetch(`${base}/ping`, {
        method,
        headers: { 'x-forwarded-for': `${ip}, ${proxies}` },
      });
    };
    // GET and HEAD share one count.
    for (let ping = 0; ping < 15; ping += 1) {
      expect((await from('198.51.100.20')).status).toBe(204);
      expect((await from('198.51.100.20', 'HEAD')).status).toBe(204);
    }
    const over = await from('198.51.100.20', 'HEAD');
    expect([over.status, await over.text()]).toEqual([429, '']);
    expect(over.headers.get('retry-after')).toBe('60');
    expect(over.headers.get('cache-control')).toBe('no-store');
    expect((await from('198.51.100.21')).status).toBe(204);
  });

  test("its count is its own: a network past /ping's limit still wakes the server with /wake", async () => {
    const base = await gateway();
    for (let ping = 0; ping < 30; ping += 1) expect((await fetch(`${base}/ping`)).status).toBe(204);
    expect((await fetch(`${base}/ping`)).status).toBe(429);
    expect((await fetch(`${base}/wake`)).status).toBe(204);
  });

  test('with the secret it answers the same', async () => {
    const base = await gateway();
    const answer = await fetch(`${base}/ping`, {
      headers: { [EDGE_SECRET_HEADER]: 's'.repeat(40) },
    });
    expect(answer.status).toBe(204);
  });
});
