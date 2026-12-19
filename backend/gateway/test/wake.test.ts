import type { Server } from 'node:http';

import { createFakeClock } from '@beautinique/shared-clock';
import { WAKE_PING_HEADER } from '@beautinique/shared-contracts';
import express from 'express';
import { afterEach, describe, expect, test } from 'vitest';

import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import {
  createWakeLimiter,
  createWakeRouter,
  MANY_NETWORKS,
  WAKE_LIMIT_PER_MINUTE,
  WAKE_NETWORKS_MAX,
  WAKE_PING_MINUTES_MAX,
  wakeSettings,
} from '../src/wake.ts';
import { testGate } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const APP = 'https://master.example.app';
const MINUTE = 60_000;
const START = Date.parse('2026-12-02T10:00:00.000Z');

describe('the wake limiter (SR-089)', () => {
  test('30 a minute for a network, then the seconds to the next minute', () => {
    const limiter = createWakeLimiter();
    expect(WAKE_LIMIT_PER_MINUTE).toBe(30);
    for (let ping = 0; ping < 30; ping += 1)
      expect(limiter.take('a', START + 1_000)).toBeUndefined();
    expect(limiter.take('a', START + 1_000)).toBe(59);
    expect(limiter.take('a', START + 59_500)).toBe(1);
    expect(limiter.take('b', START + 59_500)).toBeUndefined();
  });

  test('a new minute starts every count again, and forgets the old networks', () => {
    const limiter = createWakeLimiter({ limit: 1 });
    expect(limiter.take('a', START)).toBeUndefined();
    expect(limiter.take('b', START)).toBeUndefined();
    expect(limiter.take('a', START + MINUTE - 1)).toBe(1);
    expect(limiter.size).toBe(2);
    expect(limiter.take('a', START + MINUTE)).toBeUndefined();
    expect(limiter.size).toBe(1);
  });

  test('past the networks it holds, every new network shares one count, so memory stays small', () => {
    const limiter = createWakeLimiter({ limit: 2, networksMax: 2 });
    expect(WAKE_NETWORKS_MAX).toBe(10_000);
    expect(limiter.take('a', START)).toBeUndefined();
    expect(limiter.take('b', START)).toBeUndefined();
    expect(limiter.take('c', START)).toBeUndefined();
    expect(limiter.take('d', START)).toBeUndefined();
    expect(limiter.take('e', START)).toBe(60);
    expect(limiter.size).toBe(3);
    // A network it already holds keeps its own count.
    expect(limiter.take('a', START)).toBeUndefined();
    expect(limiter.take('a', START)).toBe(60);
    expect(MANY_NETWORKS).toBe('many');
  });
});

describe('GET /wake (SR-089, AC-GATEWAY-10)', () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  async function gateway(proxyHops = 0) {
    const served = await serve(
      createGatewayApp({
        checks: () => {
          throw new Error('/wake asks nothing of the parts of /ready');
        },
        secrets: [['master', 's'.repeat(40)]],
        proxyHops,
        origins: [APP, 'http://localhost:3005'],
        gate: testGate([]),
        clock: createFakeClock(new Date(START)),
        logger: memoryLogger(),
      }),
    );
    server = served.server;
    return served.base;
  }

  test('204 with no body, never cached, no cookie, no version, and CORS only for an app origin, never with credentials', async () => {
    const base = await gateway();
    const answer = await fetch(`${base}/wake`, { headers: { origin: APP }, redirect: 'manual' });
    expect([answer.status, await answer.text()]).toEqual([204, '']);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(answer.headers.get('vary')).toBe('Origin');
    expect(answer.headers.get('access-control-allow-origin')).toBe(APP);
    // The background ping's interval, which the app's origin may read (D-523).
    expect(answer.headers.get(WAKE_PING_HEADER)).toBe('10');
    expect(answer.headers.get('access-control-expose-headers')).toBe(WAKE_PING_HEADER);
    for (const name of [
      'access-control-allow-credentials',
      'set-cookie',
      'x-powered-by',
      'server',
      'location',
      'content-type',
    ]) {
      expect(answer.headers.get(name), name).toBeNull();
    }
  });

  test('an origin that is not an app gets no CORS header', async () => {
    const base = await gateway();
    for (const origin of [
      'https://evil.example',
      `${APP}/`,
      'https://master.example.app.evil',
      'null',
    ]) {
      const answer = await fetch(`${base}/wake`, { headers: { origin } });
      expect(answer.status, origin).toBe(204);
      expect(answer.headers.get('access-control-allow-origin'), origin).toBeNull();
      expect(answer.headers.get('access-control-expose-headers'), origin).toBeNull();
      expect(answer.headers.get('vary'), origin).toBe('Origin');
    }
    expect((await fetch(`${base}/wake`)).headers.get('access-control-allow-origin')).toBeNull();
  });

  test('past 30 a minute from one network: 429 with Retry-After and no body; another network still wakes it', async () => {
    const base = await gateway(3);
    // Behind Render's 3 hops (D-518): the Cloudflare edge and Render's inner proxy change from one
    // request to the next, and the caller is still one network.
    let hop = 0;
    const from = (ip: string) => {
      hop += 1;
      const proxies = `172.70.${String(hop % 250)}.2, 10.27.${String(hop % 250)}.5`;
      return fetch(`${base}/wake`, { headers: { 'x-forwarded-for': `${ip}, ${proxies}` } });
    };
    for (let ping = 0; ping < 30; ping += 1) expect((await from('198.51.100.20')).status).toBe(204);
    const over = await from('198.51.100.20');
    expect([over.status, await over.text()]).toEqual([429, '']);
    expect(over.headers.get('retry-after')).toBe('60');
    expect(over.headers.get('cache-control')).toBe('no-store');
    // A forged entry to the left does not make another network of it.
    expect((await from('203.0.113.9, 198.51.100.20')).status).toBe(429);
    // One IPv6 home is one network.
    for (let ping = 0; ping < 30; ping += 1) {
      expect((await from(`2001:db8:1:2::${String(ping + 1)}`)).status).toBe(204);
    }
    expect((await from('2001:db8:1:2::ffff')).status).toBe(429);
    expect((await from('198.51.100.21')).status).toBe(204);
  });

  test('with the secret it answers the same', async () => {
    const base = await gateway();
    const answer = await fetch(`${base}/wake`, {
      headers: { [EDGE_SECRET_HEADER]: 's'.repeat(40) },
    });
    expect(answer.status).toBe(204);
  });
});

describe('the background ping of /wake (D-349 rule 6, D-523)', () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  async function wakeOnly(pingMinutes: number) {
    const app = express();
    app.use(
      createWakeRouter({ origins: [APP], clock: createFakeClock(new Date(START)), pingMinutes }),
    );
    const served = await serve(app);
    server = served.server;
    return served.base;
  }

  test('is a setting of the gateway that changes with a release: 10 minutes, 0 to 14', () => {
    const { pingMinutes } = wakeSettings;
    expect([pingMinutes.key, pingMinutes.unit, pingMinutes.defaultValue]).toEqual([
      'gateway.wake.pingMinutes',
      'minutes',
      10,
    ]);
    // Changed only with a release (D-522 rule 2): no permission changes it.
    expect(pingMinutes.change).toBeNull();
    expect(WAKE_PING_MINUTES_MAX).toBe(14);
    for (const minutes of [0, 1, 14])
      expect(pingMinutes.schema.safeParse(minutes).success).toBe(true);
    for (const minutes of [-1, 15, 1.5, '10']) {
      expect(pingMinutes.schema.safeParse(minutes).success, String(minutes)).toBe(false);
    }
  });

  test('0 tells the app to stop the ping, and the 429 says it too', async () => {
    const base = await wakeOnly(0);
    const answer = await fetch(`${base}/wake`, { headers: { origin: APP } });
    expect([answer.status, answer.headers.get(WAKE_PING_HEADER)]).toEqual([204, '0']);
    const limited = express();
    limited.use(
      createWakeRouter({
        origins: [APP],
        clock: createFakeClock(new Date(START)),
        limit: 0,
        pingMinutes: 7,
      }),
    );
    await close(server);
    const served = await serve(limited);
    server = served.server;
    const over = await fetch(`${served.base}/wake`);
    expect([over.status, over.headers.get(WAKE_PING_HEADER)]).toEqual([429, '7']);
  });

  test('a value its own setting refuses stops the gateway at the start', () => {
    const clock = createFakeClock(new Date(START));
    for (const pingMinutes of [-1, 15, 2.5]) {
      expect(
        () => createWakeRouter({ origins: [APP], clock, pingMinutes }),
        String(pingMinutes),
      ).toThrow();
    }
  });
});
