import { EventEmitter } from 'node:events';
import { Agent, get, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import express from 'express';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { listen } from '../src/app.ts';
import { createShutdown, onSignals } from '../src/lifecycle.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

describe('the way out on SIGTERM (docs/OPERATIONS.md §3 rule 4, D-479)', () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  test('a running request finishes; then the modules stop in reverse, then the clients, then exit 0', async () => {
    const order: string[] = [];
    let release: () => void = () => undefined;
    let arrived: () => void = () => undefined;
    const atServer = new Promise<void>((resolve) => {
      arrived = resolve;
    });
    const app = express();
    app.get('/slow', (_request, response) => {
      arrived();
      release = () => {
        order.push('request done');
        response.send('done');
      };
    });
    const served = await serve(app);
    server = served.server;
    const exits: number[] = [];
    const shutdown = createShutdown({
      server,
      modules: [
        { service: 'logs', stop: () => Promise.resolve(void order.push('logs stopped')) },
        { service: 'identity', stop: () => Promise.resolve(void order.push('identity stopped')) },
      ],
      workers: [() => Promise.resolve(void order.push('workers stopped'))],
      closers: [() => Promise.resolve(void order.push('redis closed'))],
      logger: memoryLogger(),
      exit: (code) => exits.push(code),
    });

    const answer = fetch(`${served.base}/slow`);
    await atServer;
    const stopping = shutdown('SIGTERM');
    // The server takes no new connection now, and waits for the running request.
    await vi.waitUntil(() => !server?.listening, { timeout: 1_000, interval: 2 });
    expect(order).toEqual([]); // the request is still running
    release();

    expect(await (await answer).text()).toBe('done');
    await stopping;
    expect(order).toEqual([
      'request done',
      'workers stopped',
      'identity stopped',
      'logs stopped',
      'redis closed',
    ]);
    expect(exits).toEqual([0]);
    expect(server.listening).toBe(false);
  });

  test('an idle connection stays open longer than a proxy keeps it, and a stop waits for the answers only', async () => {
    const app = express();
    const running: (() => void)[] = [];
    app.get('/slow', (request, response) => {
      const size = Number(request.query['size']);
      running.push(() => response.send(Buffer.alloc(size)));
    });
    server = await listen(app, 0, '127.0.0.1');
    expect(server.keepAliveTimeout).toBeGreaterThanOrEqual(120_000);
    const { port } = server.address() as AddressInfo;
    // As the proxy in front: its connections stay open for its next requests.
    const agent = new Agent({ keepAlive: true });
    const ask = async (size: number, waitMs: number) => {
      const answer = await new Promise<IncomingMessage>((resolve, reject) => {
        get({ port, path: `/slow?size=${String(size)}`, agent }, resolve).on('error', reject);
      });
      // A slow reader: what the machine does not hold of the answer waits in the process.
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      let bytes = 0;
      for await (const part of answer) bytes += (part as Buffer).length;
      return bytes;
    };
    const large = 32 * 1024 * 1024;
    const answers = Promise.all([ask(10, 0), ask(large, 300)]);
    await vi.waitUntil(() => running.length === 2, { timeout: 1_000, interval: 2 });

    const exits: number[] = [];
    const began = performance.now();
    const stopping = createShutdown({
      server,
      modules: [],
      logger: memoryLogger(),
      exit: (code) => exits.push(code),
      graceMs: 10_000,
    })('SIGTERM');
    await vi.waitUntil(() => !server?.listening, { timeout: 1_000, interval: 2 });
    for (const answer of running) answer();

    expect(await answers).toEqual([10, large]);
    await stopping;
    expect(exits).toEqual([0]);
    expect(performance.now() - began).toBeLessThan(3_000);
    agent.destroy();
  });

  test('a second signal waits for the same shutdown', async () => {
    let stops = 0;
    const exits: number[] = [];
    const shutdown = createShutdown({
      server: undefined,
      modules: [{ service: 'logs', stop: () => Promise.resolve(void (stops += 1)) }],
      logger: memoryLogger(),
      exit: (code) => exits.push(code),
    });
    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);
    expect(stops).toBe(1);
    expect(exits).toEqual([0]);
  });

  test('job workers or a module that fail to stop are logged, the rest still stop, and the exit is 1', async () => {
    const order: string[] = [];
    const logger = memoryLogger();
    const exits: number[] = [];
    await createShutdown({
      server: undefined,
      modules: [
        { service: 'logs', stop: () => Promise.resolve(void order.push('logs')) },
        { service: 'identity', stop: () => Promise.reject(new Error('stuck')) },
      ],
      workers: [() => Promise.reject(new Error('busy'))],
      closers: [() => Promise.reject(new Error('no answer'))],
      logger,
      exit: (code) => exits.push(code),
    })('SIGTERM');

    expect(order).toEqual(['logs']);
    expect(logger.errors.map((entry) => entry.message)).toEqual([
      'The job workers did not stop cleanly.',
      'A service did not stop cleanly.',
      'A client did not close cleanly.',
    ]);
    // The module is `module`: `service` is the logger's own, the gateway, and one key per line.
    expect(logger.errors[1]?.fields).toMatchObject({ module: 'identity' });
    expect(logger.errors[1]?.fields).not.toHaveProperty('service');
    expect(exits).toEqual([1]);
  });

  test('past the deadline the process exits with 1 at once', async () => {
    const logger = memoryLogger();
    const exits: number[] = [];
    void createShutdown({
      server: undefined,
      modules: [{ service: 'logs', stop: () => new Promise<void>(() => undefined) }],
      logger,
      exit: (code) => exits.push(code),
      deadlineMs: 30,
    })('SIGTERM');

    await vi.waitUntil(() => exits.length > 0, { timeout: 1_000, interval: 2 });
    expect(exits).toEqual([1]);
    expect(logger.errors[0]?.message).toBe('The stop took too long; the process exits now.');
  });

  test('past the grace time the open connections are closed, and the stop goes on', async () => {
    let arrived: () => void = () => undefined;
    const atServer = new Promise<void>((resolve) => {
      arrived = resolve;
    });
    const app = express();
    app.get('/hang', () => {
      arrived();
    });
    const served = await serve(app);
    server = served.server;
    const exits: number[] = [];
    const answer = fetch(`${served.base}/hang`).catch(() => 'cut');
    await atServer;

    await createShutdown({
      server,
      modules: [],
      logger: memoryLogger(),
      exit: (code) => exits.push(code),
      graceMs: 50,
    })('SIGTERM');

    expect(await answer).toBe('cut');
    expect(exits).toEqual([0]);
  });

  test('SIGTERM and SIGINT both start it', () => {
    const target = new EventEmitter();
    const reasons: string[] = [];
    onSignals(
      (reason) => {
        reasons.push(reason);
        return Promise.resolve();
      },
      target as unknown as NodeJS.Process,
    );
    target.emit('SIGINT');
    target.emit('SIGTERM');
    expect(reasons).toEqual(['SIGINT', 'SIGTERM']);
  });
});
