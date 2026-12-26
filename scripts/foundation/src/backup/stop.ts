// What ends a restore, and what then happens to the data it opened (docs/OPERATIONS.md §6 rule 8,
// D-543). Restored data is open data: however the command ends, its containers are taken away, unless
// the owner asked to keep a backup that proved whole.
import { setTimeout as pause } from 'node:timers/promises';

import { RESTORE_PROJECT, type Drill } from './drill.ts';

/** Where the signals come from: the process, or a test's own emitter. */
export interface SignalSource {
  on(signal: NodeJS.Signals, listener: () => void): unknown;
  off(signal: NodeJS.Signals, listener: () => void): unknown;
}

/**
 * The signals after which nobody can wait for Docker. On a closed window (SIGHUP) Windows ends the
 * docker command of that window too and gives Node about 10 seconds, less than a `down` may take.
 */
const AT_ONCE: Readonly<Partial<Record<NodeJS.Signals, { code: number; note: string }>>> = {
  SIGHUP: { code: 129, note: 'stopped: the window was closed' },
  SIGTERM: { code: 143, note: 'stopped from outside' },
  SIGBREAK: { code: 149, note: 'stopped with Ctrl+Break' },
};

/** Node's loop stands still while a docker command runs: a signal of that time is handled in this. */
const SIGNAL_MS = 100;

export interface OpenDataOptions {
  /** Leave the containers running when the work is good. */
  keep: boolean;
  say: (line: string) => void;
  /** Tells why the data could not be taken away; the command then fails. */
  fail: (error: unknown) => void;
  /** Keeps a stopped run in the list of runs. */
  record: (note: string) => void;
  source?: SignalSource;
  exit?: (code: number) => void;
}

/** Runs `work` on the restored data and takes that data away after it, whatever ends the work. */
export async function withOpenData<T>(
  drill: Pick<Drill, 'clean' | 'cleanDetached'>,
  work: () => Promise<T>,
  options: OpenDataOptions,
): Promise<T> {
  const { keep, say, fail, record, source = process } = options;
  const exit = options.exit ?? ((code: number) => process.exit(code));
  // Once: no second Ctrl+C, and no other signal, ends the command before the data is gone.
  let leaving = false;
  let whole = false;
  const takeAway = (): void => {
    leaving = true;
    say('Taking the restored containers and their data away: a moment, please.');
    try {
      drill.clean();
      say('They are gone.');
    } catch (error) {
      // The window may just have closed, and taken the docker command with it.
      drill.cleanDetached();
      fail(error);
    }
  };
  const finish = (): void => {
    // A signal's own listener may have done it, just now.
    if (leaving) return;
    if (whole && keep) {
      say(`Kept (${RESTORE_PROJECT}). Take it away with: npm.cmd run backup:restore -- --clean`);
    } else takeAway();
  };
  const listeners = new Map<NodeJS.Signals, () => void>([
    [
      'SIGINT',
      () => {
        if (leaving) return;
        takeAway();
        record('stopped with Ctrl+C');
        exit(130);
      },
    ],
  ]);
  for (const [signal, { code, note }] of Object.entries(AT_ONCE)) {
    listeners.set(signal as NodeJS.Signals, () => {
      if (leaving) return;
      leaving = true;
      drill.cleanDetached();
      say('The restored containers and their data are being taken away in the background.');
      record(note);
      exit(code);
    });
  }
  for (const [signal, listener] of listeners) source.on(signal, listener);
  try {
    const result = await work();
    whole = true;
    return result;
  } finally {
    await pause(SIGNAL_MS);
    finish();
    for (const [signal, listener] of listeners) source.off(signal, listener);
  }
}
