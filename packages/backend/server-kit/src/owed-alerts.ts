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
  type Work = () => Promise<unknown>;
  const owed = new Map<string, Work>();
  let telling = false;

  return {
    async tell({ kind, key }, work, failure) {
      const about = `${kind}|${key}`;
      owed.delete(about);
      try {
        await work();
      } catch (failed) {
        logger.error({ err: failed, kind, key }, failure);
        // Our own input is wrong: it would be refused each time.
        if (failed instanceof ZodError) return;
        owed.set(about, work);
        if (owed.size > OWED_ALERTS_MAX) owed.delete([...owed.keys()][0] as string);
      }
    },

    async tellOwed() {
      // A beat may come while the one before still waits for notify.
      if (telling) return;
      telling = true;
      try {
        for (const [about, work] of [...owed]) {
          // Others tell alerts too, while this one waits for notify.
          if (owed.get(about) !== work) continue;
          await work();
          if (owed.get(about) === work) owed.delete(about);
        }
      } catch {
        // Still away: the next beat asks again, and one question is enough for all.
      } finally {
        telling = false;
      }
    },
  };
}
