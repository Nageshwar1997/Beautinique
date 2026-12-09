export interface Loop {
  /** Runs soon: at once if it is waiting, or once more right after the run that is going on. */
  nudge(): void;
  /** Stops it: no run starts after this, and the one going on is waited for. */
  stop(): Promise<void>;
}

export interface LoopOptions {
  run: () => Promise<unknown>;
  /** The wait after each run. */
  everyMs: number;
  /** The wait before the first run. */
  firstInMs: number;
  /** An error of a run; the loop goes on. */
  onError: (thrown: unknown) => void;
}

// The longest wait `setTimeout` takes; past it, or for one that is no number (NaN), it waits 1 ms.
const LONGEST_WAIT_MS = 2 ** 31 - 1;

/**
 * Checks a wait of a loop at boot: a whole number of milliseconds from `least` to about 24 days.
 * Any other would be a wait of 1 ms, and the loop would run without a rest.
 */
export function checkWait(name: string, ms: number, least: 0 | 1): void {
  if (!Number.isInteger(ms) || ms < least || ms > LONGEST_WAIT_MS) {
    throw new RangeError(
      `${name} must be a whole number of milliseconds from ${String(least)} to ${String(LONGEST_WAIT_MS)}.`,
    );
  }
}

/**
 * A loop of one run at a time: never two at once, the next after `everyMs`, or sooner on a nudge.
 * Its timers do not keep the process up, so a process with nothing else to do may end.
 */
export function startLoop({ run, everyMs, firstInMs, onError }: LoopOptions): Loop {
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  let again = false;
  let stopped = false;

  const schedule = (ms: number): void => {
    clearTimeout(timer);
    timer = setTimeout(go, ms);
    timer.unref();
  };

  // A timer is set only while no run goes on (a nudge during a run asks for one after it), so
  // two runs never meet; and none is set once it is stopped, which clears the one there is.
  function go(): void {
    running = run()
      .then(
        () => undefined,
        (thrown: unknown) => {
          onError(thrown);
        },
      )
      .finally(() => {
        running = undefined;
        if (stopped) return;
        const soon = again;
        again = false;
        schedule(soon ? 0 : everyMs);
      });
  }

  schedule(firstInMs);
  return {
    nudge() {
      if (stopped) return;
      if (running !== undefined) again = true;
      else schedule(0);
    },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
