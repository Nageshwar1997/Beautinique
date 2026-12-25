import { wakeServer, type WakeAnswer, type WakeOptions } from '@beautinique/frontend-api-client';
import { Button, ProgressBar, useMotionPreset } from '@beautinique/frontend-components';
import { RefreshIcon } from '@beautinique/frontend-icons';
import { m } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { useActivity } from './activity.tsx';
import { Compact, PowderBackdrop } from './error-art.tsx';
import type { ShellEvents } from './events.ts';

// The wake screen of docs/DESIGN.md DS-6.9 and D-349. The server on Render sleeps after 15 minutes
// without traffic. When the app opens it calls `/wake` straight on Render, and no other call goes
// before the answer: the app's screens are not there yet. While the app is used, a quiet ping keeps
// the server awake, as often as the server's answer says (D-523); if it falls asleep anyway, the
// next act brings the screen back over the app, its open dialogs too, which stay as they were
// underneath. Without a network nothing says that the server sleeps: the app stays readable, with
// the offline banner (DS-6.8).

export interface WakeTiming {
  /** Only the page's color and a thin bar first, so a quick answer shows nothing more. */
  quietMs: number;
  /** "Try again" after this long without an answer. */
  tryAgainAfterMs: number;
  /** The wait after a failed try: from this, doubling... */
  retryMinMs: number;
  /** ...up to this. */
  retryMaxMs: number;
  /** One try waits this long for an answer. */
  tryTimeoutMs: number;
}

/** D-349's example numbers. */
export const WAKE_TIMING: WakeTiming = {
  quietMs: 1_500,
  tryAgainAfterMs: 150_000,
  retryMinMs: 2_000,
  retryMaxMs: 10_000,
  tryTimeoutMs: 30_000,
};

export interface WakePing {
  /** How often the server is pinged while the app is used. */
  everyMs: number;
  /** "Used": the tab is seen and the person did something within this long (D-349 rule 4). */
  activeWithinMs: number;
}

/** D-349 rule 3 and 4: every 10 minutes, while something was done in the last 30. The server's interval wins (D-523). */
export const WAKE_PING: WakePing = { everyMs: 600_000, activeWithinMs: 1_800_000 };

type Phase = 'quiet' | 'waking' | 'stuck' | 'awake';

/** The progress the screen shows: an estimate that slows down, about 90% at a minute. */
export function wakeProgress(elapsedMs: number): number {
  return Math.round(95 * (1 - Math.exp(-elapsedMs / 25_000)));
}

/** One try: a throw counts as no answer. */
async function tryWake(
  wake: (url: string, options: WakeOptions) => Promise<WakeAnswer>,
  url: string,
  options: WakeOptions,
): Promise<WakeAnswer> {
  try {
    return await wake(url, options);
  } catch {
    return { awake: false };
  }
}

const MINUTE_MS = 60_000;

/**
 * The ping on coming back waits this long: an awake server answers far sooner, and a sleeping one is
 * known by the person's second try.
 */
const BACK_TIMEOUT_MS = 5_000;

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

export interface WakeGateProps {
  /** Render's `/wake`, the exact URL the CSP allows (SR-089). */
  url: string;
  /** The app's name, on the screen. */
  appName: string;
  /** The app. It is not mounted before the first answer, so it calls nothing. */
  children: ReactNode;
  /** The client's `onServerAsleep` (an answer in the server's place) brings the screen back. */
  events?: ShellEvents;
  timing?: Partial<WakeTiming>;
  /**
   * The background ping, or `false` to stop it. The interval the server's `/wake` says wins over
   * `everyMs`, and its 0 stops the ping until the next wake (D-349 rule 6, D-523).
   */
  ping?: Partial<WakePing> | false;
  /** The call itself; tests give a fake. @default wakeServer */
  wake?: (url: string, options: WakeOptions) => Promise<WakeAnswer>;
}

/** Holds the app back until the server answers `/wake`, then keeps the server awake. */
export function WakeGate({
  url,
  appName,
  children,
  events,
  timing,
  ping = {},
  wake = wakeServer,
}: WakeGateProps) {
  const activity = useActivity();
  const { clock } = activity;
  const times: WakeTiming = { ...WAKE_TIMING, ...timing };
  const timesRef = useRef(times);
  timesRef.current = times;
  const [phase, setPhase] = useState<Phase>('quiet');
  const [everAwake, setEverAwake] = useState(false);
  const [startedAt, setStartedAt] = useState(() => clock.now().getTime());
  const [round, setRound] = useState(0);
  // The interval of the server's last answer, in minutes (D-523); `undefined` when it said none.
  const [serverPing, setServerPing] = useState<number | undefined>(undefined);
  const asleep = useRef(false);

  // One round of tries: until an answer, or "Try again" after `tryAgainAfterMs`. A new round
  // starts on "Try again" or when the server falls asleep again; the answer ends it.
  const waking = phase !== 'awake';
  useEffect(() => {
    if (!waking) return;
    const controller = new AbortController();
    const { signal } = controller;
    const t = timesRef.current;
    const quiet = window.setTimeout(() => {
      setPhase((current) => (current === 'quiet' ? 'waking' : current));
    }, t.quietMs);
    const giveUp = window.setTimeout(() => {
      controller.abort();
      setPhase('stuck');
    }, t.tryAgainAfterMs);
    // A function, so the check is read again after each wait.
    const stopped = () => signal.aborted;
    void (async () => {
      let wait = t.retryMinMs;
      while (!stopped()) {
        const answer = await tryWake(wake, url, { signal, timeoutMs: t.tryTimeoutMs });
        if (stopped()) return;
        if (answer.awake) {
          asleep.current = false;
          setServerPing(answer.pingMinutes);
          setEverAwake(true);
          setPhase('awake');
          return;
        }
        await sleep(wait, signal);
        wait = Math.min(wait * 2, t.retryMaxMs);
      }
    })();
    return () => {
      controller.abort();
      window.clearTimeout(quiet);
      window.clearTimeout(giveUp);
    };
  }, [waking, round, url, wake]);

  const wakeAgain = useCallback(() => {
    setStartedAt(clock.now().getTime());
    setPhase('quiet');
    setRound((value) => value + 1);
  }, [clock]);

  // The client saw the rewrite fail: the person just acted, so the screen comes at once.
  const asleepCount = useSyncExternalStore(
    events?.subscribe ?? noSubscribe,
    () => events?.snapshot().asleep ?? 0,
    () => 0,
  );
  const seenAsleep = useRef(asleepCount);
  useEffect(() => {
    if (asleepCount === seenAsleep.current) return;
    seenAsleep.current = asleepCount;
    // Another 502 under the screen is no news: the round goes on.
    if (everAwake && phase === 'awake') wakeAgain();
  }, [asleepCount, everAwake, phase, wakeAgain]);

  // A failed ping marks the server asleep; the next act brings the screen back (D-349 rule 5).
  useEffect(() => {
    if (!everAwake) return;
    return activity.onActivity((_at, local) => {
      if (local && asleep.current && phase === 'awake' && navigator.onLine) {
        asleep.current = false;
        wakeAgain();
      }
    });
  }, [activity, everAwake, phase, wakeAgain]);

  // The background ping: only while the tab is seen and used, never a loading sign (D-349 rule 3).
  // The server's interval wins over the app's, and its 0 stops it (D-523).
  const pingTimes: WakePing | null =
    ping === false || serverPing === 0
      ? null
      : {
          ...WAKE_PING,
          ...ping,
          ...(serverPing === undefined ? {} : { everyMs: serverPing * MINUTE_MS }),
        };
  const pingEvery = pingTimes?.everyMs;
  const activeWithin = pingTimes?.activeWithinMs;
  useEffect(() => {
    if (phase !== 'awake' || pingEvery === undefined || activeWithin === undefined) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const used = () =>
      document.visibilityState === 'visible' &&
      clock.now().getTime() - activity.lastActivityAt() <= activeWithin;
    // The server's last answer to a wake or a ping, and whether one is out: never two at once.
    let pingedAt = clock.now().getTime();
    let pinging = false;
    const pingNow = async (timeoutMs = timesRef.current.tryTimeoutMs) => {
      if (pinging) return;
      pinging = true;
      const answer = await tryWake(wake, url, { signal: controller.signal, timeoutMs });
      pinging = false;
      pingedAt = clock.now().getTime();
      if (controller.signal.aborted) return;
      if (answer.awake) {
        asleep.current = false;
        setServerPing(answer.pingMinutes);
      } else if (navigator.onLine) {
        asleep.current = true;
      }
    };
    const schedule = () => {
      // A new interval or the end of the ping ran the cleanup while this ping was out.
      if (controller.signal.aborted) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void (used() ? pingNow() : Promise.resolve()).finally(schedule);
      }, pingEvery);
    };
    // Back after a rest, however long it was: one ping at once, then the interval again (D-349
    // rule 4). Back is the tab seen again, or the first act after the ping of a seen tab rested.
    const back = () => {
      void pingNow(BACK_TIMEOUT_MS);
      schedule();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') back();
    };
    const stopActs = activity.onActivity((at, local) => {
      if (local && at - pingedAt > pingEvery) back();
    });
    schedule();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      stopActs();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [phase, pingEvery, activeWithin, url, wake, activity, clock]);

  const screen =
    phase === 'awake' ? null : (
      <WakeScreen
        appName={appName}
        phase={phase}
        startedAt={startedAt}
        onTryAgain={wakeAgain}
        overlay={everAwake}
      />
    );
  return (
    <>
      <span role="status" className="sr-only">
        {phase === 'awake' ? (everAwake ? 'Ready' : '') : 'Starting up'}
      </span>
      {everAwake ? children : null}
      {everAwake && screen !== null ? <OverAll>{screen}</OverAll> : screen}
    </>
  );
}

const noSubscribe = () => () => undefined;

/**
 * Over everything, an open dialog and the toasts too (D-349 rule 2): the browser's own modal dialog
 * is above every layer, makes the rest of the page inert and gives the focus back as it closes.
 */
function OverAll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      aria-label="Starting up"
      // A react-aria dialog underneath neither hides this one nor takes the focus back.
      data-react-aria-top-layer=""
      // Only the server's answer closes it, not Escape or a phone's back; a browser that does not
      // know `closedby` closes it at the second Escape, and it opens again.
      closedby="none"
      onClose={({ currentTarget: dialog }) => {
        if (dialog.isConnected && !dialog.open) dialog.showModal();
      }}
      className="fixed inset-0 m-0 flex h-dvh max-h-none w-full max-w-none flex-col bg-background p-0 text-foreground outline-none"
    >
      {children}
    </dialog>,
    document.body,
  );
}

interface WakeScreenProps {
  appName: string;
  phase: Exclude<Phase, 'awake'>;
  startedAt: number;
  onTryAgain: () => void;
  /** In the dialog over the app, which waits underneath. */
  overlay: boolean;
}

function WakeScreen({ appName, phase, startedAt, onTryAgain, overlay }: WakeScreenProps) {
  const { clock } = useActivity();
  const preset = useMotionPreset();
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (phase !== 'waking') return;
    const tick = () => {
      setElapsed(clock.now().getTime() - startedAt);
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, [phase, startedAt, clock]);

  return (
    <div className={overlay ? 'flex flex-1 flex-col' : 'flex min-h-dvh flex-col bg-background'}>
      {phase === 'quiet' ? (
        <div aria-hidden="true" className="h-1 w-full overflow-hidden bg-neutral-subtle">
          <div className="h-full w-full animate-shimmer bg-[linear-gradient(90deg,transparent_0%,var(--color-brand)_50%,transparent_100%)] bg-size-[200%_100%] bg-no-repeat" />
        </div>
      ) : (
        <div className="relative isolate flex flex-1 overflow-hidden">
          <PowderBackdrop />
          <m.div
            className="relative m-auto flex w-full max-w-dialog flex-col items-center gap-6 px-gutter py-section text-center"
            initial={{ opacity: 0, y: preset.rise }}
            animate={{ opacity: 1, y: 0, transition: preset.enter }}
          >
            {/* the compact, and the app's name under it (D-511) */}
            <div aria-hidden="true" className="flex text-[clamp(5rem,20vw,8rem)] leading-none">
              <Compact cracked={false} />
            </div>
            <p className="font-display text-4xl font-semibold text-brand-gradient">{appName}</p>
            {phase === 'stuck' ? (
              <>
                <div className="flex flex-col gap-2">
                  <h1 className="text-xl font-semibold text-foreground">
                    This is taking longer than usual.
                  </h1>
                  <p className="text-foreground-muted">
                    The server has not answered yet. Try again in a moment.
                  </p>
                </div>
                <Button
                  variant="gradient"
                  startIcon={<RefreshIcon size={20} />}
                  onPress={onTryAgain}
                >
                  Try again
                </Button>
              </>
            ) : (
              <>
                <h1 className="text-xl font-semibold text-foreground">
                  Starting up. This can take up to a minute.
                </h1>
                <div className="flex w-full flex-col items-center gap-3">
                  <ProgressBar
                    label="Starting up"
                    value={wakeProgress(elapsed)}
                    showValue={false}
                    className="w-full max-w-80"
                  />
                  <p className="text-sm text-foreground-muted tabular-nums">
                    Waiting {waited(elapsed)}
                  </p>
                </div>
              </>
            )}
          </m.div>
        </div>
      )}
    </div>
  );
}

/** `m:ss` of the time waited, under the bar. */
function waited(elapsedMs: number): string {
  const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
}
