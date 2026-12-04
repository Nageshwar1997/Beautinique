import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { ReadinessCheck } from '@beautinique/backend-server-kit';
import express from 'express';
import { afterEach, describe, expect, test } from 'vitest';

import { createHealthRouter, readinessOf } from '../src/health.ts';

const up: ReadinessCheck = { name: 'mongo:logs', check: () => Promise.resolve(true) };
const down: ReadinessCheck = { name: 'redis', check: () => Promise.resolve(false) };
const broken: ReadinessCheck = {
  name: 'mongo:identity',
  check: () => Promise.reject(new Error('no server')),
};
const late: ReadinessCheck = {
  name: 'dispatcher',
  check: () =>
    new Promise((resolve) => {
      setTimeout(resolve, 200, true);
    }),
};

describe('readinessOf', () => {
  test('each part is ok or down; one that throws or is late is down', async () => {
    expect(await readinessOf([up, down, broken, late], 50)).toEqual({
      'mongo:logs': 'ok',
      redis: 'down',
      'mongo:identity': 'down',
      dispatcher: 'down',
    });
  });

  test('a part that answers within the time is ok', async () => {
    expect(await readinessOf([late], 1_000)).toEqual({ dispatcher: 'ok' });
  });
});

describe('/health and /ready (AC-LOGS-5, AC-GATEWAY-7, D-479)', () => {
  let server: Server | undefined;

  afterEach(async () => {
    await new Promise((resolve) => server?.close(resolve));
    server = undefined;
  });

  async function serve(checks: ReadinessCheck[]): Promise<string> {
    const app = express();
    app.disable('x-powered-by');
    app.use(
      createHealthRouter({
        checks: () => checks,
        trusted: (request) => request.get('x-test-secret') === 'right',
        timeoutMs: 100,
      }),
    );
    server = await new Promise<Server>((resolve) => {
      const started = app.listen(0, '127.0.0.1', () => {
        resolve(started);
      });
    });
    return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  }

  test('/health is ok with no secret, even when a database is down, and says nothing else', async () => {
    const base = await serve([down]);
    const response = await fetch(`${base}/health`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('ok');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-powered-by')).toBeNull();
  });

  test('/ready without the secret header is a 403 with no body (SR-105)', async () => {
    const base = await serve([up]);
    const response = await fetch(`${base}/ready`, { headers: { 'x-test-secret': 'wrong' } });
    expect(response.status).toBe(403);
    expect(await response.text()).toBe('');
  });

  test('/ready with the secret: 200 when every part is ok', async () => {
    const base = await serve([up]);
    const response = await fetch(`${base}/ready`, { headers: { 'x-test-secret': 'right' } });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ status: 'ok', parts: { 'mongo:logs': 'ok' } });
  });

  test('/ready with the secret: 503 and the part that is down', async () => {
    const base = await serve([up, down]);
    const response = await fetch(`${base}/ready`, { headers: { 'x-test-secret': 'right' } });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'down',
      parts: { 'mongo:logs': 'ok', redis: 'down' },
    });
  });
});
