import type { Clock } from '@beautinique/shared-clock';
import { useEffect, useState } from 'react';

import { useDashboardAuth } from './config.tsx';

const secondsUntil = (until: number | undefined, clock: Clock) =>
  until === undefined ? 0 : Math.max(0, Math.ceil((until - clock.now().getTime()) / 1000));

/**
 * The seconds left until `until` (epoch ms), ticking down to 0 once a second; a new `until` starts
 * again, even with the same length (a second 429, the next "Resend code").
 */
export function useSecondsUntil(until: number | undefined, clock: Clock): number {
  const [left, setLeft] = useState(() => secondsUntil(until, clock));
  useEffect(() => {
    const tick = () => {
      const remaining = secondsUntil(until, clock);
      setLeft(remaining);
      return remaining;
    };
    if (tick() === 0) return;
    const timer = window.setInterval(() => {
      if (tick() === 0) window.clearInterval(timer);
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [until, clock]);
  return left;
}

const HOUR_S = 3600;

/** "0:45" for 45 seconds; from an hour on "11 h 20 min", rounded up (a limit of the whole day). */
export function timeLeft(seconds: number): string {
  if (seconds < HOUR_S) {
    return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
  }
  const minutes = Math.ceil(seconds / 60);
  return `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min`;
}

/**
 * The wait a server asks for with `Retry-After` (DS-6.6): until it is over a form's button is off
 * and counts down, and a whole code does not send the form by itself.
 */
export function useLock() {
  const { clock } = useDashboardAuth();
  const [until, setUntil] = useState<number>();
  const left = useSecondsUntil(until, clock);
  return {
    locked: left > 0,
    /** The button's words: its own, or "Try again in 0:45". */
    labelOr: (label: string) => (left > 0 ? `Try again in ${timeLeft(left)}` : label),
    /** Starts the wait of a failure; one with no `Retry-After` starts none. */
    lock: (seconds: number | undefined) => {
      if (seconds !== undefined) setUntil(clock.now().getTime() + seconds * 1000);
    },
  };
}

export type Lock = ReturnType<typeof useLock>;
