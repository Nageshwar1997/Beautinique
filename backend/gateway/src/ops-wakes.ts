// The server's wakes for the owner's ops page (D-508): when this process began, and when every one
// of its services had made its first whole pass of timers. Logs keeps them, as two records.
import { randomBytes } from 'node:crypto';

import { BOOT_SWEEP_DELAY_MS, opsFacadeOf, TICK_MS } from '@beautinique/backend-events';
import type { FacadeResolver } from '@beautinique/backend-server-kit';
import { logsFacade } from '@beautinique/service-logs/facade';
import type { Clock } from '@beautinique/shared-clock';
import type { Service } from '@beautinique/shared-contracts';

import type { OpsLogger } from './ops-page.ts';

/** The first look for the first pass: the tickers' first tick, and a little time to finish it. */
export const FIRST_LOOK_MS = BOOT_SWEEP_DELAY_MS + 30_000;
/** How many looks, a tick apart, before the wake is left without its pass. */
export const LOOKS_MAX = 5;

/** The release of this process: Render's commit, short; on the laptop, `laptop`. */
export const versionOf = (env: Readonly<Record<string, string | undefined>>): string =>
  env['RENDER_GIT_COMMIT']?.slice(0, 7) || 'laptop';

export interface WakeRecorderOptions {
  facades: FacadeResolver;
  /** The services with a ticker that give their part of the page. */
  services: readonly Service[];
  version: string;
  clock: Clock;
  logger: OpsLogger;
  /** Tests give shorter waits. */
  firstLookMs?: number;
  lookEveryMs?: number;
}

export interface WakeRecorder {
  /** Records the start now, then looks for the first pass; a record that fails is a warning. */
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function createWakeRecorder({
  facades,
  services,
  version,
  clock,
  logger,
  firstLookMs = FIRST_LOOK_MS,
  lookEveryMs = TICK_MS,
}: WakeRecorderOptions): WakeRecorder {
  const wakeId = randomBytes(12).toString('hex');
  const logs = facades(logsFacade);
  const call = () => ({ actor: undefined, requestId: `wake-${wakeId}` });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let looks = 0;
  let stopped = false;

  async function record(kind: 'booted' | 'swept', at: Date): Promise<void> {
    try {
      await logs.recordWake({ wakeId, kind, at: at.toISOString(), version }, call());
    } catch (thrown) {
      logger.warn({ err: thrown, kind }, 'A wake of the server could not be kept.');
    }
  }

  // The pass is done when every service has made one: its time is the last of theirs.
  async function look(): Promise<void> {
    looks += 1;
    const swept = await Promise.all(
      services.map((service) =>
        facades(opsFacadeOf(service))
          .opsState({}, call())
          .then(
            (ops) => ops.lastSweepAt,
            () => null,
          ),
      ),
    );
    if (swept.every((at) => at !== null)) {
      // ISO times of one form compare as text; with no service, the pass is now.
      const last = swept.reduce<string | undefined>(
        (latest, at) => (latest === undefined || at > latest ? at : latest),
        undefined,
      );
      await record('swept', last === undefined ? clock.now() : new Date(last));
      return;
    }
    if (looks < LOOKS_MAX) schedule(lookEveryMs);
  }

  function schedule(ms: number): void {
    if (stopped) return;
    timer = setTimeout(() => {
      void look();
    }, ms);
    timer.unref();
  }

  return {
    async start() {
      await record('booted', clock.now());
      schedule(firstLookMs);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      return Promise.resolve();
    },
  };
}
