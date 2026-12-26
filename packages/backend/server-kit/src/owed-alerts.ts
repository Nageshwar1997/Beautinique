import { ZodError } from 'zod';

import type { Logger } from './run-route.ts';

/** The most alerts held for a notify that does not take them: past it the oldest goes. */
export const OWED_ALERTS_MAX = 100;

/** What an alert is about: the last word on it stands. */
export interface AlertAbout {
  kind: string;
  key: string;
}

export interface OwedAlerts {
  /**
   * Runs `work`, the call that raises or resolves an alert. When it fails, `failure` is the log
   * line and the call is held for `tellOwed`. It never throws.
   */
  tell(about: AlertAbout, work: () => Promise<unknown>, failure: string): Promise<void>;
  /** The service's beat: tells what is held again, up to the first that is not taken. */
  tellOwed(): Promise<void>;
}

/**
 * A service's alerts that notify did not take, held by kind and key for the service's next beat.
 * The last word on a key stands: a trouble that is over is not raised late. In memory only: a
 * process that ends loses them, so an alert of a timer's job is not held here but thrown, and the
 * job tries again.
 */
export function createOwedAlerts({ logger }: { logger: Logger }): OwedAlerts {
  /** The newest call on a key, from its start until it is taken; `waiting` for its first answer. */
  interface Call {
    work: () => Promise<unknown>;
    waiting: boolean;
  }
  const owed = new Map<string, Call>();
  let telling = false;
  // A newer call on the key keeps its place.
  const drop = (about: string, call: Call): void => {
    if (owed.get(about) === call) owed.delete(about);
  };

  return {
    async tell({ kind, key }, work, failure) {
      const about = `${kind}|${key}`;
      const call: Call = { work, waiting: true };
      // Told again, it is the newest of all.
      owed.delete(about);
      owed.set(about, call);
      try {
        await work();
        drop(about, call);
      } catch (failed) {
        logger.error({ err: failed, kind, key }, failure);
        // Our own input is wrong: it would be refused each time.
        if (failed instanceof ZodError) drop(about, call);
        if (owed.size > OWED_ALERTS_MAX) owed.delete([...owed.keys()][0] as string);
      }
      call.waiting = false;
    },

    async tellOwed() {
      // A beat may come while the one before still waits for notify.
      if (telling) return;
      telling = true;
      try {
        for (const [about, call] of [...owed]) {
          // Others tell alerts too, while this one waits for notify.
          if (call.waiting || owed.get(about) !== call) continue;
          await call.work();
          drop(about, call);
        }
      } catch {
        // Still away: the next beat asks again, and one question is enough for all.
      } finally {
        telling = false;
      }
    },
  };
}
