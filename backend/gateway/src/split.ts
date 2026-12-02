import { fork, type ChildProcess, type ForkOptions } from 'node:child_process';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ReadinessCheck } from '@beautinique/backend-server-kit';
import type { Service } from '@beautinique/shared-contracts';

import type { ServiceEntry } from './registry.ts';

/** A service's process says it is ready within this long, or the split boot stops. */
export const CHILD_READY_MS = 60_000;
/** A service's process has this long to stop after it is asked to. */
export const CHILD_STOP_MS = 22_000;

/**
 * What the gateway tells a service's process. The key signs the calls between them (SR-071); the
 * Valkey URL (the gateway's key) carries the process's job queues.
 */
export type ToChild =
  | { kind: 'start'; service: Service; port: number; keyHex: string; redisUrl: string }
  | { kind: 'stop' };

/** What a service's process tells the gateway. */
export type FromChild = { kind: 'ready' } | { kind: 'failed'; message: string };

export interface SplitChild {
  service: Service;
  port: number;
  process: ChildProcess;
}

/** `service-main` next to this file: `.ts` from the source (`npm run dev`), `.mjs` from the build. */
export function serviceMainPath(): string {
  const own = extname(fileURLToPath(import.meta.url));
  return fileURLToPath(new URL(`./service-main${own}`, import.meta.url));
}

export type Spawn = (path: string, args: readonly string[], options: ForkOptions) => ChildProcess;

export interface StartChildrenOptions {
  entries: readonly ServiceEntry[];
  keyHex: string;
  redisUrl: string;
  spawn?: Spawn;
  readyMs?: number;
}

// The child runs the code, not a watcher of it (`node --watch` would start one more process).
const childExecArgv = (): string[] =>
  process.execArgv.filter((flag) => !flag.startsWith('--watch'));

function startChild(
  entry: ServiceEntry,
  { keyHex, redisUrl }: Pick<StartChildrenOptions, 'keyHex' | 'redisUrl'>,
  spawn: Spawn,
  readyMs: number,
): Promise<SplitChild> {
  const child = spawn(serviceMainPath(), [entry.service], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    execArgv: childExecArgv(),
  });
  return new Promise((resolve, reject) => {
    // Once ready (or failed), the start's listeners go: a later exit is the stop's business.
    const settle = (): void => {
      clearTimeout(timer);
      child.off('message', onMessage);
      child.off('exit', onExit);
    };
    const fail = (message: string, alive: boolean): void => {
      settle();
      if (alive) child.kill();
      reject(new Error(`${entry.service}: ${message}`));
    };
    const onMessage = (message: FromChild): void => {
      if (message.kind === 'failed') {
        fail(message.message, true);
        return;
      }
      settle();
      resolve({ service: entry.service, port: entry.splitPort, process: child });
    };
    const onExit = (code: number | null): void => {
      fail(`its process ended (${String(code)}) before it was ready.`, false);
    };
    const timer = setTimeout(() => {
      fail(`its process was not ready in ${String(readyMs)} ms.`, true);
    }, readyMs);
    child.on('message', onMessage);
    child.on('exit', onExit);
    const start: ToChild = {
      kind: 'start',
      service: entry.service,
      port: entry.splitPort,
      keyHex,
      redisUrl,
    };
    child.send(start);
  });
}

/** Split mode (the laptop): each service in its own process, started one after another. */
export async function startChildren({
  entries,
  keyHex,
  redisUrl,
  spawn = fork,
  readyMs = CHILD_READY_MS,
}: StartChildrenOptions): Promise<SplitChild[]> {
  const children: SplitChild[] = [];
  try {
    for (const entry of entries)
      children.push(await startChild(entry, { keyHex, redisUrl }, spawn, readyMs));
  } catch (error) {
    await stopChildren(children);
    throw error;
  }
  return children;
}

function stopChild({ process: child }: SplitChild, stopMs: number): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, stopMs);
    timer.unref();
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    // A message, not a signal: Windows has no SIGTERM to give a child.
    const stop: ToChild = { kind: 'stop' };
    if (child.connected) child.send(stop);
    else child.kill();
  });
}

/** Asks each process to stop, the last started first (so logs stops last), and waits. */
export async function stopChildren(
  children: readonly SplitChild[],
  stopMs = CHILD_STOP_MS,
): Promise<void> {
  for (const child of [...children].reverse()) await stopChild(child, stopMs);
}

/** In split mode `/ready` sees whether each service's process is still running. */
export function childChecks(children: readonly SplitChild[]): ReadinessCheck[] {
  return children.map((child) => ({
    name: `process:${child.service}`,
    check: () =>
      Promise.resolve(child.process.exitCode === null && child.process.signalCode === null),
  }));
}
