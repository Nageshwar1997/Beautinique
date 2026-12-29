import { Alert, Button, Dialog } from '@beautinique/frontend-components';
import { formatTime } from '@beautinique/shared-clock';
import { useEffect, useRef, useState } from 'react';

import { useActivity } from './activity.tsx';

// Staff apps sign out after 30 minutes without the person doing anything (D-181, docs/DESIGN.md
// DS-6.10). The server counts only the person's own calls (SR-094), so the screen tells it: after
// an act, at most every few minutes, the app calls the session route as the person's call (D-503).
// A call without an answer moves nothing: the end stays the last one the server gave. Two minutes
// before the end a dialog counts down, with "Stay signed in" (WCAG 2.2.1). The tabs of the app share
// the end time and "stay", the wait for its answer too, so one tab's work keeps them all. A session
// also has a last moment, whatever the person does (12 hours for staff): a notice comes 10 minutes
// before it, and once the end without an act is that last moment, the warning has no "Stay signed
// in" (D-504).
// The ends are the server's times, read on the tracker's clock: the app gives `AppRoot` the API
// client's server clock, so a device clock that is ahead or behind moves nothing (D-507).

export interface IdleTiming {
  /** At most one call to tell the server, this often, and only after an act. */
  touchEveryMs: number;
  /** The warning opens this long before the end. */
  warnBeforeMs: number;
  /** How long the server waits without an act (D-181): the end after "Stay signed in". */
  idleMs: number;
  /** The notice of the session's last moment opens this long before it (D-504). */
  limitWarnBeforeMs: number;
  /**
   * "Stay signed in" is waited for at most this long, in every tab: longer than the client's tries,
   * and still an end when the tab that asked was closed.
   */
  stayWaitMs: number;
}

export const IDLE_TIMING: IdleTiming = {
  touchEveryMs: 300_000,
  warnBeforeMs: 120_000,
  idleMs: 1_800_000,
  limitWarnBeforeMs: 600_000,
  stayWaitMs: 60_000,
};

/** How often the clock is read besides the timer, which stands still while the computer sleeps. */
const LOOK_EVERY_MS = 10_000;

// The longest wait `setTimeout` takes, about 24 days; past it, it waits 1 ms.
const LONGEST_WAIT_MS = 2 ** 31 - 1;

export interface IdleWatcherProps {
  /** When the server ends the session without an act: from the session route. */
  idleExpiresAt: Date | string | number;
  /** The session's last moment, whatever the person does (D-181): from the session route. */
  endsAt?: Date | string | number;
  /**
   * Tell the server the person is here: the session route, without `X-Activity: background`.
   * It may give the new end time; without one the shell counts `idleMs` from now.
   */
  onTouch: () => IdleEnd | Promise<IdleEnd>;
  /** The end, without an act or at the last moment: sign out, clear the stores, go to sign-in. */
  onIdleTimeout: () => void;
  /** "Sign out" in the warning: the person's own sign-out, not the end of the time. */
  onSignOut: () => void;
  timing?: Partial<IdleTiming>;
}

/** A new end time from the server, or `undefined` when the call gives none. */
export type IdleEnd = Date | string | number | undefined;

const toTime = (value: Date | string | number) =>
  value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);

/** The idle warning of the dashboard apps; put it once in a signed-in shell. */
export function IdleWatcher({
  idleExpiresAt,
  endsAt,
  onTouch,
  onIdleTimeout,
  onSignOut,
  timing,
}: IdleWatcherProps) {
  const activity = useActivity();
  const { clock } = activity;
  const times: IdleTiming = { ...IDLE_TIMING, ...timing };
  const [deadline, setDeadline] = useState(() => toTime(idleExpiresAt));
  const [now, setNow] = useState(() => clock.now().getTime());
  // The notice of the last moment, and the warning once it has no "stay": "OK" closes them.
  const [limitSeen, setLimitSeen] = useState(false);
  const [lastWarningClosed, setLastWarningClosed] = useState(false);
  // "Stay signed in", here or in another tab, for the end it was pressed at: it closes nothing
  // before the server's word.
  const [stay, setStay] = useState<{ end: number; state: Staying }>();
  // Raised as the timer below fires: one that fired early, by the page's clock, is set again.
  const [round, setRound] = useState(0);
  // The session route's call that gave `idleExpiresAt` was the person's own: the first touch.
  const lastTouch = useRef(clock.now().getTime());
  // The last end the server gave: a call it did not answer goes back to it.
  const heard = useRef(deadline);
  const ended = useRef(false);
  const callbacks = useRef({ onTouch, onIdleTimeout, onSignOut, times });
  callbacks.current = { onTouch, onIdleTimeout, onSignOut, times };

  const asked = endsAt === undefined ? Number.POSITIVE_INFINITY : toTime(endsAt);
  const limit = Number.isNaN(asked) ? Number.POSITIVE_INFINITY : asked;
  const limitRef = useRef(limit);
  limitRef.current = limit;
  // No act moves the end past the last moment.
  const end = Math.min(deadline, limit);
  const endRef = useRef(end);
  endRef.current = end;
  const atLimit = deadline >= limit;
  const warning = end - now <= times.warnBeforeMs;
  const noticeDue = !limitSeen && now >= limit - times.limitWarnBeforeMs;
  const staying = stay?.end === end ? stay.state : undefined;

  // A new end time from the server, in this tab or another: the later one wins.
  const fromServer = toTime(idleExpiresAt);
  useEffect(() => {
    if (!Number.isFinite(fromServer)) return;
    heard.current = Math.max(heard.current, fromServer);
    setDeadline((current) => Math.max(current, fromServer));
    activity.post({ kind: 'deadline', at: fromServer });
  }, [fromServer, activity]);

  // What the other tabs say: a later end, a touch they sent, or how a "stay" ended.
  useEffect(
    () =>
      activity.onMessage((message) => {
        if (message.kind === 'touch') {
          lastTouch.current = Math.max(lastTouch.current, message.at);
          // An act does not touch while the warning is open, so this close to the end it is "Stay
          // signed in": this tab waits for its answer as the one where it was pressed.
          if (endRef.current - message.at <= callbacks.current.times.warnBeforeMs) {
            setStay({ end: endRef.current, state: 'asking' });
          }
        }
        if (message.kind === 'stay') setStay(undefined);
        if (message.kind === 'deadline' || message.kind === 'stay') {
          heard.current = Math.max(heard.current, message.at);
          setDeadline((current) => Math.max(current, message.at));
        }
      }),
    [activity],
  );

  const afterAct = (at: number) => Math.min(at + callbacks.current.times.idleMs, limitRef.current);
  /** Tells the server: its answer is the new end, and without an answer the end is the last one heard. */
  const touch = async (at: number): Promise<boolean> => {
    lastTouch.current = at;
    activity.post({ kind: 'touch', at });
    try {
      const answer = await callbacks.current.onTouch();
      const given = answer === undefined ? Number.NaN : toTime(answer);
      heard.current = Number.isFinite(given) ? given : afterAct(at);
      return true;
    } catch {
      return false;
    } finally {
      setDeadline(heard.current);
    }
  };

  // An act in this tab, while no warning is open, tells the server at most every few minutes.
  const warningRef = useRef(warning);
  warningRef.current = warning;
  useEffect(
    () =>
      activity.onActivity((at, local) => {
        if (!local || warningRef.current || ended.current) return;
        if (at - lastTouch.current < callbacks.current.times.touchEveryMs) return;
        // The person is here: no warning while the call is out.
        setDeadline((current) => Math.max(current, afterAct(at)));
        void touch(at);
      }),
    // `touch` and `afterAct` read only refs and the tracker, so the tracker is the one dependency.
    [activity],
  );

  // Until the warning or the notice, one timer; during the warning, one tick a second.
  useEffect(() => {
    const current = clock.now().getTime();
    const { warnBeforeMs, limitWarnBeforeMs } = callbacks.current.times;
    if (end - current <= warnBeforeMs) {
      const timer = window.setInterval(() => {
        const at = clock.now().getTime();
        setNow(at);
        if (at >= end) window.clearInterval(timer);
      }, 1000);
      return () => {
        window.clearInterval(timer);
      };
    }
    const notice = limit - limitWarnBeforeMs;
    const wake = Math.min(end - warnBeforeMs, !limitSeen && notice > current ? notice : Infinity);
    const look = () => {
      setNow(clock.now().getTime());
      setRound((value) => value + 1);
    };
    // An end further away is looked at again on the way, not every millisecond.
    const timer = window.setTimeout(look, Math.min(wake - current, LONGEST_WAIT_MS));
    // The timer stands still while the computer sleeps, and the server's time goes on.
    const late = window.setInterval(() => {
      if (clock.now().getTime() >= wake) look();
    }, LOOK_EVERY_MS);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(late);
    };
  }, [end, limit, limitSeen, warning, noticeDue, round, clock]);

  const asking = staying === 'asking';
  // Not for ever: the tab that asked may be closed, and then no word of it comes.
  useEffect(() => {
    if (!asking) return;
    const timer = window.setTimeout(() => {
      setStay({ end, state: 'failed' });
    }, callbacks.current.times.stayWaitMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [asking, end]);

  // The end, once: the app signs out and goes to sign-in. A "stay" pressed in time is waited for.
  useEffect(() => {
    if (end - now > 0 || asking || ended.current) return;
    ended.current = true;
    callbacks.current.onIdleTimeout();
  }, [end, now, asking]);

  const secondsLeft = Math.max(0, Math.ceil((end - now) / 1000));
  const signOut = () => {
    if (ended.current) return;
    ended.current = true;
    callbacks.current.onSignOut();
  };
  return (
    <>
      <IdleWarning
        isOpen={
          warning &&
          !ended.current &&
          (secondsLeft > 0 || asking) &&
          !(atLimit && lastWarningClosed)
        }
        secondsLeft={secondsLeft}
        canStay={!atLimit}
        {...(staying === undefined ? {} : { staying })}
        onStay={() => {
          setStay({ end, state: 'asking' });
          void touch(clock.now().getTime()).then((stays) => {
            setStay(stays ? undefined : { end, state: 'failed' });
            // After a failure too, with the end as it was: the other tabs wait no longer.
            activity.post({ kind: 'stay', at: heard.current });
          });
        }}
        onClose={() => {
          setLastWarningClosed(true);
        }}
        onSignOut={signOut}
      />
      <SessionLimitNotice
        isOpen={noticeDue && !warning && !ended.current && now < limit}
        endsAt={limit}
        onClose={() => {
          setLimitSeen(true);
        }}
      />
    </>
  );
}

/** "Stay signed in" is on its way to the server, or was not confirmed by it. */
type Staying = 'asking' | 'failed';

export interface IdleWarningProps {
  isOpen: boolean;
  secondsLeft: number;
  /**
   * `false` once the end without an act is the session's last moment: "Stay signed in" would not
   * move it, so the dialog says so and has "OK" instead (D-504). @default true
   */
  canStay?: boolean;
  /** How "Stay signed in" goes: the button waits, or the dialog says that it did not work. */
  staying?: Staying;
  onStay: () => void;
  /** "OK", when the person cannot stay. */
  onClose?: () => void;
  onSignOut: () => void;
}

/**
 * The dialog itself: the time left on screen every second, and for a screen reader only at 2 and 1
 * minutes (WCAG 4.1.3), never every second.
 */
export function IdleWarning({
  isOpen,
  secondsLeft,
  canStay = true,
  staying,
  onStay,
  onClose,
  onSignOut,
}: IdleWarningProps) {
  const minutes = Math.ceil(secondsLeft / 60);
  const clock = `${String(Math.floor(secondsLeft / 60))}:${String(secondsLeft % 60).padStart(2, '0')}`;
  return (
    <Dialog
      role="alertdialog"
      size="sm"
      isOpen={isOpen}
      title={canStay ? 'Are you still there?' : 'Your session is ending'}
      description={
        canStay
          ? 'For your security, you will be signed out soon because nothing happened for a while.'
          : "This session has reached its time limit. Save your work; you'll need to sign in again."
      }
      footer={
        <>
          <Button variant="outline" onPress={onSignOut}>
            Sign out
          </Button>
          {canStay ? (
            <Button variant="primary" isPending={staying === 'asking'} onPress={onStay}>
              Stay signed in
            </Button>
          ) : (
            <Button variant="primary" onPress={() => onClose?.()}>
              OK
            </Button>
          )}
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
      {staying === 'failed' ? (
        <Alert tone="error" live className="mt-4">
          You are not kept signed in yet: the server has not confirmed it. Try again.
        </Alert>
      ) : null}
    </Dialog>
  );
}

export interface SessionLimitNoticeProps {
  isOpen: boolean;
  /** The session's last moment (epoch ms). */
  endsAt: number;
  onClose: () => void;
}

/** The notice before the session's last moment (D-504): the time, in IST, and "OK". */
export function SessionLimitNotice({ isOpen, endsAt, onClose }: SessionLimitNoticeProps) {
  const at = Number.isFinite(endsAt) ? formatTime(new Date(endsAt)) : '';
  return (
    <Dialog
      role="alertdialog"
      size="sm"
      isOpen={isOpen}
      title="Your session ends soon"
      description={`Your session ends at ${at}. Save your work; you'll need to sign in again.`}
      footer={
        <Button variant="primary" onPress={onClose}>
          OK
        </Button>
      }
    >
      {null}
    </Dialog>
  );
}
