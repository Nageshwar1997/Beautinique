import type { Server } from 'node:http';

import type { ServiceModule } from '@beautinique/backend-server-kit';

/** Requests still running get this long once the shutdown starts (docs/OPERATIONS.md §3 rule 4). */
export const GRACE_MS = 20_000;
/** Render kills the process 30 s after SIGTERM; by this time it has stopped on its own. */
export const DEADLINE_MS = 25_000;

export interface ShutdownLogger {
  info(fields: Readonly<Record<string, unknown>>, message: string): void;
  error(fields: Readonly<Record<string, unknown>>, message: string): void;
}

export interface ShutdownOptions {
  /** The HTTP server, or `undefined` when the process stops before it listens. */
  server: Server | undefined;
  /** In the order they started: they stop the other way round. */
  modules: readonly Pick<ServiceModule, 'service' | 'stop'>[];
  /** Before the modules: the job queues' workers, so no job runs on a module that has stopped. */
  workers?: readonly (() => Promise<void>)[];
  /** After the modules: the clients the process holds itself (Redis, the split mode's children). */
  closers?: readonly (() => Promise<void>)[];
  logger: ShutdownLogger;
  exit: (code: number) => void;
  graceMs?: number;
  deadlineMs?: number;
}

// Takes no new connection, closes the idle ones, and waits for the running requests, each with its
// connection; past `graceMs` it closes the ones still open.
async function closeServer(server: Server | undefined, graceMs: number): Promise<void> {
  if (server?.listening !== true) return;
  // From now on a connection closes as soon as its answer is out: it would be idle for the whole
  // keep-alive otherwise, and the stop would wait. `closeIdleConnections` again and again would cut
  // an answer that has ended and is still on its way to a slow reader.
  server.keepAliveTimeout = 1;
  server.keepAliveTimeoutBuffer = 0;
  await new Promise<void>((resolve) => {
    const late = setTimeout(() => {
      server.closeAllConnections();
    }, graceMs);
    late.unref();
    server.close(() => {
      clearTimeout(late);
      resolve();
    });
    server.closeIdleConnections();
  });
}

/**
 * The way out on SIGTERM (docs/OPERATIONS.md §3 rule 4, D-479): no new request, the running ones
 * finish (up to `graceMs`), the job workers stop (their running jobs finish), each module stops in
 * the reverse order of its start, then the process's own clients close, and it exits; past
 * `deadlineMs` it exits at once with 1. A second signal waits for the same shutdown.
 */
export function createShutdown({
  server,
  modules,
  workers = [],
  closers = [],
  logger,
  exit,
  graceMs = GRACE_MS,
  deadlineMs = DEADLINE_MS,
}: ShutdownOptions): (reason: string) => Promise<void> {
  let running: Promise<void> | undefined;
  const stopAll = async (reason: string): Promise<void> => {
    logger.info({ reason }, 'The process is stopping.');
    const deadline = setTimeout(() => {
      logger.error({ deadlineMs }, 'The stop took too long; the process exits now.');
      exit(1);
    }, deadlineMs);
    deadline.unref();

    let code = 0;
    await closeServer(server, graceMs);
    for (const stopWorkers of workers) {
      try {
        await stopWorkers();
      } catch (error) {
        code = 1;
        logger.error({ err: error }, 'The job workers did not stop cleanly.');
      }
    }
    for (const module of [...modules].reverse()) {
      try {
        await module.stop();
      } catch (error) {
        code = 1;
        // `module`, not `service`: the logger's own `service` is the gateway's.
        logger.error({ err: error, module: module.service }, 'A service did not stop cleanly.');
      }
    }
    for (const close of closers) {
      try {
        await close();
      } catch (error) {
        code = 1;
        logger.error({ err: error }, 'A client did not close cleanly.');
      }
    }
    clearTimeout(deadline);
    exit(code);
  };
  return (reason) => {
    running ??= stopAll(reason);
    return running;
  };
}

/** SIGTERM (Render's deploy) and SIGINT (Ctrl+C on the laptop) both start the shutdown. */
export function onSignals(
  shutdown: (reason: string) => Promise<void>,
  target: Pick<NodeJS.Process, 'once'> = process,
): void {
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    target.once(signal, () => {
      void shutdown(signal);
    });
  }
}
