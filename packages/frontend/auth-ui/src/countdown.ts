import type { Clock } from '@beautinique/shared-clock';
import { useEffect, useState } from 'react';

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

/** "0:45" for 45 seconds. */
export const minutesAndSeconds = (seconds: number) =>
  `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
