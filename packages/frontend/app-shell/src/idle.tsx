import { Button, Dialog } from '@beautinique/frontend-components';
import { useEffect, useRef, useState } from 'react';

import { useActivity } from './activity.tsx';

// Staff apps sign out after 30 minutes without the person doing anything (D-181, docs/DESIGN.md
// DS-6.10). The server counts only the person's own calls (SR-094), so the screen tells it: after
// an act, at most every few minutes, the app calls the session route as the person's call (D-503).
// Two minutes before the end a dialog counts down, with "Stay signed in" (WCAG 2.2.1). The tabs of
// the app share the end time and "stay", so one tab's work keeps them all.

export interface IdleTiming {
  /** At most one call to tell the server, this often, and only after an act. */
  touchEveryMs: number;
  /** The warning opens this long before the end. */
  warnBeforeMs: number;
  /** How long the server waits without an act (D-181): the end after "Stay signed in". */
  idleMs: number;
}

export const IDLE_TIMING: IdleTiming = {
  touchEveryMs: 300_000,
  warnBeforeMs: 120_000,
  idleMs: 1_800_000,
};

export interface IdleWatcherProps {
  /** When the server ends the session without an act: from the session route. */
  idleExpiresAt: Date | string | number;
  /**
   * Tell the server the person is here: the session route, without `X-Activity: background`.
   * It may give the new end time; without one the shell counts `idleMs` from now.
   */
  onTouch: () => IdleEnd | Promise<IdleEnd>;
  /** The end: sign out, clear the stores, and go to sign-in with the page to come back to. */
  onIdleTimeout: () => void;
  timing?: Partial<IdleTiming>;
}

/** A new end time from the server, or `undefined` when the call gives none. */
export type IdleEnd = Date | string | number | undefined;

const toTime = (value: Date | string | number) =>
  value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);

/** The idle warning of the staff apps; put it once in a signed-in shell. */
export function IdleWatcher({ idleExpiresAt, onTouch, onIdleTimeout, timing }: IdleWatcherProps) {
  const activity = useActivity();
  const { clock } = activity;
  const times: IdleTiming = { ...IDLE_TIMING, ...timing };
  const [deadline, setDeadline] = useState(() => toTime(idleExpiresAt));
  const [now, setNow] = useState(() => clock.now().getTime());
  // The session route's call that gave `idleExpiresAt` was the person's own: the first touch.
  const lastTouch = useRef(clock.now().getTime());
  const ended = useRef(false);
  const callbacks = useRef({ onTouch, onIdleTimeout, times });
  callbacks.current = { onTouch, onIdleTimeout, times };

  const warning = deadline - now <= times.warnBeforeMs;

  // A new end time from the server, in this tab or another: the later one wins.
  const fromServer = toTime(idleExpiresAt);
  useEffect(() => {
    if (!Number.isFinite(fromServer)) return;
    setDeadline((current) => Math.max(current, fromServer));
    activity.post({ kind: 'deadline', at: fromServer });
  }, [fromServer, activity]);

  // What the other tabs say: a later end, a touch they sent, or "stay".
  useEffect(
    () =>
      activity.onMessage((message) => {
        if (message.kind === 'touch') lastTouch.current = Math.max(lastTouch.current, message.at);
        if (message.kind === 'deadline' || message.kind === 'stay') {
          setDeadline((current) => Math.max(current, message.at));
        }
      }),
    [activity],
  );

  const touch = (at: number) => {
    const { onTouch: send, times: t } = callbacks.current;
    lastTouch.current = at;
    activity.post({ kind: 'touch', at });
    const assumed = at + t.idleMs;
    setDeadline((current) => Math.max(current, assumed));
    void Promise.resolve(send()).then(
      (answer) => {
        if (answer === undefined) return;
        const next = toTime(answer);
        if (Number.isFinite(next)) setDeadline(next);
      },
      () => undefined,
    );
    return assumed;
  };

  // An act in this tab, while no warning is open, tells the server at most every few minutes.
  const warningRef = useRef(warning);
  warningRef.current = warning;
  useEffect(
    () =>
      activity.onActivity((at, local) => {
        if (!local || warningRef.current || ended.current) return;
        if (at - lastTouch.current >= callbacks.current.times.touchEveryMs) touch(at);
      }),
    // `touch` reads only refs and the tracker, so the tracker is the one dependency.
    [activity],
  );

  // Until the warning, one timer; during it, one tick a second (only the screen changes).
  useEffect(() => {
    const untilWarning = deadline - clock.now().getTime() - callbacks.current.times.warnBeforeMs;
    if (untilWarning > 0) {
      const timer = window.setTimeout(() => {
        setNow(clock.now().getTime());
      }, untilWarning);
      return () => {
        window.clearTimeout(timer);
      };
    }
    const timer = window.setInterval(() => {
      const current = clock.now().getTime();
      setNow(current);
      if (current >= deadline) window.clearInterval(timer);
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [deadline, warning, clock]);

  // The end, once: the app signs out and goes to sign-in.
  useEffect(() => {
    if (deadline - now > 0 || ended.current) return;
    ended.current = true;
    callbacks.current.onIdleTimeout();
  }, [deadline, now]);

  const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
  return (
    <IdleWarning
      isOpen={warning && !ended.current && secondsLeft > 0}
      secondsLeft={secondsLeft}
      onStay={() => {
        const at = clock.now().getTime();
        const assumed = touch(at);
        activity.post({ kind: 'stay', at: assumed });
      }}
      onSignOut={() => {
        if (ended.current) return;
        ended.current = true;
        callbacks.current.onIdleTimeout();
      }}
    />
  );
}

export interface IdleWarningProps {
  isOpen: boolean;
  secondsLeft: number;
  onStay: () => void;
  onSignOut: () => void;
}

/**
 * The dialog itself: the time left on screen every second, and for a screen reader only at 2 and 1
 * minutes (WCAG 4.1.3), never every second.
 */
export function IdleWarning({ isOpen, secondsLeft, onStay, onSignOut }: IdleWarningProps) {
  const minutes = Math.ceil(secondsLeft / 60);
  const clock = `${String(Math.floor(secondsLeft / 60))}:${String(secondsLeft % 60).padStart(2, '0')}`;
  return (
    <Dialog
      role="alertdialog"
      size="sm"
      isOpen={isOpen}
      title="Are you still there?"
      description="For your security, you will be signed out soon because nothing happened for a while."
      footer={
        <>
          <Button variant="outline" onPress={onSignOut}>
            Sign out
          </Button>
          <Button variant="primary" onPress={onStay}>
            Stay signed in
          </Button>
        </>
      }
    >
      <p className="text-center">
        <span aria-hidden="true" className="font-display text-4xl font-semibold tabular-nums">
          {clock}
        </span>
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {`${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'} left.`}
        </span>
      </p>
    </Dialog>
  );
}
