import type { Clock } from '@beautinique/shared-clock';

/**
 * The least time a public route of identity takes (SR-019): a registered email and an unknown one
 * answer alike and after as long, so the time says nothing of who has an account.
 */
export const UNIFORM_MIN_MS = 400;

export type Sleep = (ms: number) => Promise<void>;

/** The real wait; the tests give their own, with no real time. */
export const sleep: Sleep = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export interface PaceDeps {
  clock: Clock;
  sleep: Sleep;
  minMs?: number;
}

/** Runs `work`, and answers (or throws) no sooner than `minMs` after it started. */
export async function paced<T>(deps: PaceDeps, work: () => Promise<T>): Promise<T> {
  const minMs = deps.minMs ?? UNIFORM_MIN_MS;
  const start = deps.clock.now().getTime();
  try {
    return await work();
  } finally {
    const left = minMs - (deps.clock.now().getTime() - start);
    if (left > 0) await deps.sleep(left);
  }
}
