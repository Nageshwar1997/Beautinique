// The guard of the process's memory (docs/ARCHITECTURE.md §9 rule 4, D-544): Render ends a process
// at 512 MB, so past 450 MB the heavy jobs and the uploads wait until memory is free again.
import { randomUUID } from 'node:crypto';

import type { FacadeResolver } from '@beautinique/backend-server-kit';
import { notifyFacade } from '@beautinique/service-notify/facade';
import type { Clock } from '@beautinique/shared-clock';
import type { Service } from '@beautinique/shared-contracts';

/** The process's memory (RSS) from which heavy jobs and uploads wait. */
export const MEMORY_LIMIT_MB = 450;
/** They go on once it is under this: a little less, so one job does not turn the guard on and off. */
export const MEMORY_FREE_MB = 430;
/** How often the memory is read. */
export const MEMORY_CHECK_MS = 5_000;
/** An alert that goes on is told again after this long (docs/OPERATIONS.md §7 rule 4). */
export const MEMORY_TELL_AGAIN_MS = 10 * 60_000;

const MB = 1024 * 1024;

/** The news for the owner: memory is tight, or free again. It rejects when it was not taken. */
export type MemoryNews = (news: { tight: boolean; rssMb: number }) => Promise<void>;

export interface MemoryGuardLogger {
  info(fields: Readonly<Record<string, unknown>>, message: string): void;
  warn(fields: Readonly<Record<string, unknown>>, message: string): void;
}

export interface MemoryGuardOptions {
  /** Holds the process's heavy queue, or lets it go on. */
  hold: (held: boolean) => void;
  clock: Clock;
  logger: MemoryGuardLogger;
  /** The process's memory now, in MB; its own RSS when left out. */
  rssMb?: () => number;
  everyMs?: number;
}

export interface MemoryGuard {
  /** Whether memory is tight now: no upload is taken while it is. */
  readonly tight: () => boolean;
  /** Reads the memory once, and tells the news that nobody took yet. */
  check(): Promise<void>;
  /** From now on the news goes here: once notify has started. */
  tellWith(tell: MemoryNews): void;
  start(): void;
  stop(): Promise<void>;
}

export function createMemoryGuard({
  hold,
  clock,
  logger,
  rssMb = () => Math.round(process.memoryUsage.rss() / MB),
  everyMs = MEMORY_CHECK_MS,
}: MemoryGuardOptions): MemoryGuard {
  let tight = false;
  let tell: MemoryNews | undefined;
  // What was told last. Nothing yet: the first news of free memory also closes the alert of a
  // process that ended while it was tight.
  let told: { tight: boolean; at: number } | undefined;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;

  const isTold = (now: number): boolean =>
    told?.tight === tight && !(tight && now - told.at >= MEMORY_TELL_AGAIN_MS);

  async function read(): Promise<void> {
    const rss = rssMb();
    const next = tight ? rss >= MEMORY_FREE_MB : rss >= MEMORY_LIMIT_MB;
    if (next !== tight) {
      tight = next;
      hold(tight);
      if (tight) logger.warn({ rssMb: rss }, 'Memory is tight: heavy jobs and uploads wait.');
      else logger.info({ rssMb: rss }, 'Memory is free again: heavy jobs and uploads go on.');
    }
    const now = clock.now().getTime();
    if (tell === undefined || isTold(now)) return;
    const news = { tight, rssMb: rss };
    try {
      await tell(news);
      told = { tight: news.tight, at: now };
    } catch (error) {
      logger.warn(
        { err: error, ...news },
        'The news of the memory was not taken; it is told again.',
      );
    }
  }

  const check = (): Promise<void> => {
    // One at a time: a news on its way is not told twice.
    running ??= read().finally(() => {
      running = undefined;
    });
    return running;
  };

  return {
    tight: () => tight,
    check,
    tellWith(news) {
      tell = news;
    },
    start() {
      if (timer !== undefined) return;
      timer = setInterval(() => void check(), everyMs);
      // The guard alone does not keep the process up.
      timer.unref();
    },
    async stop() {
      clearInterval(timer);
      timer = undefined;
      await running;
    },
  };
}

/** The news as an ops alert of notify, one for each process (`gateway` for the bundle). */
export function memoryNews(facades: FacadeResolver, key: Service): MemoryNews {
  const notify = facades(notifyFacade);
  return async ({ tight, rssMb }) => {
    const who = { kind: 'gateway.memory.high', service: 'gateway', key } as const;
    const call = { actor: undefined, requestId: `alert-${randomUUID()}` };
    await (tight
      ? notify.raiseAlert({ ...who, details: { rssMb, limitMb: MEMORY_LIMIT_MB } }, call)
      : notify.resolveAlert(who, call));
  };
}
