import { serviceUnavailable } from '@beautinique/backend-server-kit';

/** The longest a call waits for its turn: with its own work after it, inside the gateway's 30 seconds. */
export const TURN_WAIT_MS = 10_000;
/** What the 503 of a wait that was too long tells the caller to wait. */
export const TURN_RETRY_SECONDS = 5;

/** Runs `work` in its turn; a 503 when the turn does not come within `TURN_WAIT_MS`. */
export type InTurn = <T>(work: () => Promise<T>) => Promise<T>;

/** One at a time in the process, in the order they came. */
export function createTurns(): InTurn {
  let taken = false;
  const waiting: (() => void)[] = [];

  return async (work) => {
    if (taken) {
      await new Promise<void>((resolve, reject) => {
        const go = () => {
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          waiting.splice(waiting.indexOf(go), 1);
          reject(serviceUnavailable(TURN_RETRY_SECONDS));
        }, TURN_WAIT_MS);
        waiting.push(go);
      });
    }
    taken = true;
    try {
      return await work();
    } finally {
      // The next one takes this one's turn: `taken` stays, so that no other call comes between.
      const next = waiting.shift();
      if (next === undefined) taken = false;
      else next();
    }
  };
}
