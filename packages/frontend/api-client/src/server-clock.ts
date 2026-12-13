import { systemClock, type Clock } from '@beautinique/shared-clock';

import { parseHttpDate } from './retry.ts';

// The server's "now" on this device (D-507): the server gives absolute times (the end of a
// session, of a step-up), and a device's own clock may be minutes ahead or behind. Every answer
// carries the server's time in its HTTP `Date` header, so the client keeps the gap between the two
// clocks and the app compares the server's times with the device's time plus that gap.

/** A clock that runs on the server's time: the device's own clock and the gap the answers show. */
export interface ServerClock extends Clock {
  /** How far the server's clock is ahead of the device's (negative: behind), in ms. 0 before any answer. */
  offsetMs(): number;
  /** An answer just came with this `Date` header; a missing or broken one changes nothing. */
  observe(dateHeader: unknown): void;
}

// `Date` has whole seconds: the server's moment is somewhere in that second, so its middle.
const HALF_SECOND_MS = 500;

/**
 * A gap that moves by less than this is the rounding of the header and the time on the wire, not
 * the device's clock, so the clock does not jitter from one answer to the next.
 */
export const OFFSET_TOLERANCE_MS = 1_000;

/** The server's clock on this device, over the device's own `base` clock. */
export function createServerClock(base: Clock = systemClock): ServerClock {
  let offset = 0;
  return Object.freeze({
    now: () => new Date(base.now().getTime() + offset),
    offsetMs: () => offset,
    observe(dateHeader: unknown) {
      const at = parseHttpDate(dateHeader);
      if (at === undefined) return;
      const next = at + HALF_SECOND_MS - base.now().getTime();
      if (Math.abs(next - offset) >= OFFSET_TOLERANCE_MS) offset = next;
    },
  });
}

const clocks = new WeakMap<object, ServerClock>();

/** Ties a client to its server clock: for `createApiClient` only. */
export function bindServerClock(client: object, clock: ServerClock): void {
  clocks.set(client, clock);
}

/**
 * The server clock of a client from `createApiClient`: the clock the app gives the shell and the
 * staff sign-in, so the idle warning, the sign-out and the step-up follow the server (D-507).
 * `undefined` for any other object.
 */
export function serverClockOf(client: object): ServerClock | undefined {
  return clocks.get(client);
}
