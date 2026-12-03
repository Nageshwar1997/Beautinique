import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';

import { describe, expect, test } from 'vitest';

import type { ServiceEntry } from '../src/registry.ts';
import {
  childChecks,
  serviceMainPath,
  startChildren,
  stopChildren,
  type FromChild,
  type Spawn,
  type ToChild,
} from '../src/split.ts';

const REDIS_URL = 'redis://127.0.0.1:6379';

/** A child process that does what a test tells it, and keeps what it was sent. */
class FakeChild extends EventEmitter {
  sent: ToChild[] = [];
  killed: (string | undefined)[] = [];
  exitCode: number | null = null;
  signalCode: string | null = null;
  connected = true;
  private readonly onStart: (child: FakeChild) => void;
  constructor(onStart: (child: FakeChild) => void) {
    super();
    this.onStart = onStart;
  }
  send(message: ToChild): boolean {
    this.sent.push(message);
    if (message.kind === 'start') this.onStart(this);
    if (message.kind === 'stop')
      setTimeout(() => {
        this.exit(0);
      }, 5);
    return true;
  }
  kill(signal?: string): boolean {
    this.killed.push(signal);
    setTimeout(() => {
      this.exit(null, signal ?? 'SIGTERM');
    }, 5);
    return true;
  }
  tell(message: FromChild): void {
    setTimeout(() => this.emit('message', message), 1);
  }
  exit(code: number | null, signal: string | null = null): void {
    if (this.exitCode !== null || this.signalCode !== null) return;
    this.exitCode = code;
    this.signalCode = signal;
    this.connected = false;
    this.emit('exit', code, signal);
  }
}

const entry = (service: 'logs' | 'identity', splitPort: number): ServiceEntry => ({
  service,
  splitPort,
  open: () => {
    throw new Error('not opened in the gateway in split mode');
  },
});

function spawner(onStart: (child: FakeChild) => void) {
  const children: FakeChild[] = [];
  const calls: { path: string; args: readonly string[]; execArgv: unknown }[] = [];
  const spawn: Spawn = (path, args, options) => {
    calls.push({ path, args, execArgv: options.execArgv });
    const child = new FakeChild(onStart);
    children.push(child);
    return child as unknown as ChildProcess;
  };
  return { spawn, children, calls };
}

describe("split mode: each service's own process (D-479)", () => {
  test('each process is started with its service, its port and the key, one after another', async () => {
    const { spawn, children, calls } = spawner((child) => {
      child.tell({ kind: 'ready' });
    });
    const started = await startChildren({
      entries: [entry('logs', 8001), entry('identity', 8002)],
      keyHex: 'ab'.repeat(32),
      redisUrl: REDIS_URL,
      spawn,
    });

    expect(started.map(({ service, port }) => ({ service, port }))).toEqual([
      { service: 'logs', port: 8001 },
      { service: 'identity', port: 8002 },
    ]);
    expect(calls.map((call) => call.args)).toEqual([['logs'], ['identity']]);
    expect(calls[0]?.path).toBe(serviceMainPath());
    expect(serviceMainPath()).toMatch(/service-main\.ts$/);
    // A watcher's flag never reaches a child.
    expect(JSON.stringify(calls[0]?.execArgv)).not.toContain('--watch');
    expect(children[1]?.sent[0]).toEqual({
      kind: 'start',
      service: 'identity',
      port: 8002,
      keyHex: 'ab'.repeat(32),
      redisUrl: REDIS_URL,
    });

    expect(await Promise.all(childChecks(started).map((check) => check.check()))).toEqual([
      true,
      true,
    ]);
    expect(childChecks(started).map((check) => check.name)).toEqual([
      'process:logs',
      'process:identity',
    ]);

    await stopChildren(started);
    // The last started stops first, so logs stops last.
    expect(children.map((child) => child.sent.at(-1)?.kind)).toEqual(['stop', 'stop']);
    expect(await childChecks(started)[0]?.check()).toBe(false);
  });

  test('a process that fails to start stops the boot, and the ones already started are stopped', async () => {
    let starts = 0;
    const { spawn, children } = spawner((child) => {
      starts += 1;
      child.tell(
        starts === 1 ? { kind: 'ready' } : { kind: 'failed', message: 'LOGS_MONGO_URI is missing' },
      );
    });

    await expect(
      startChildren({
        entries: [entry('logs', 8001), entry('identity', 8002)],
        keyHex: '00',
        redisUrl: REDIS_URL,
        spawn,
      }),
    ).rejects.toThrow('identity: LOGS_MONGO_URI is missing');
    expect(children[0]?.sent.at(-1)).toEqual({ kind: 'stop' });
    expect(children[1]?.killed).toEqual([undefined]);
  });

  test('a process that ends before it is ready, or is late, stops the boot', async () => {
    const ended = spawner((child) => {
      setTimeout(() => {
        child.exit(1);
      }, 1);
    });
    await expect(
      startChildren({
        entries: [entry('logs', 8001)],
        keyHex: '00',
        redisUrl: REDIS_URL,
        spawn: ended.spawn,
      }),
    ).rejects.toThrow('logs: its process ended (1) before it was ready.');

    const silent = spawner(() => undefined);
    await expect(
      startChildren({
        entries: [entry('logs', 8001)],
        keyHex: '00',
        redisUrl: REDIS_URL,
        spawn: silent.spawn,
        readyMs: 20,
      }),
    ).rejects.toThrow('logs: its process was not ready in 20 ms.');
  });

  test('a process that does not stop in time is killed; one that has ended is left', async () => {
    const { spawn, children } = spawner((child) => {
      child.tell({ kind: 'ready' });
    });
    const started = await startChildren({
      entries: [entry('logs', 8001)],
      keyHex: '00',
      redisUrl: REDIS_URL,
      spawn,
    });
    const child = children[0] as FakeChild;
    child.send = (message) => {
      child.sent.push(message);
      return true; // asked to stop, it does not
    };

    await stopChildren(started, 20);
    expect(child.killed).toEqual(['SIGKILL']);
    await stopChildren(started, 20); // already ended: nothing more
    expect(child.killed).toEqual(['SIGKILL']);
  });

  test('a process whose channel has gone is killed, not sent to', async () => {
    const { spawn, children } = spawner((child) => {
      child.tell({ kind: 'ready' });
    });
    const started = await startChildren({
      entries: [entry('logs', 8001)],
      keyHex: '00',
      redisUrl: REDIS_URL,
      spawn,
    });
    const child = children[0] as FakeChild;
    child.connected = false;

    await stopChildren(started, 1_000);
    expect(child.killed).toEqual([undefined]);
    expect(child.sent.map((message) => message.kind)).toEqual(['start']);
  });
});
