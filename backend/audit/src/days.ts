// The IST days of the chain (D-486 rule 6): IST is UTC+05:30 all the year, with no summer time.
import { istDay } from '@beautinique/shared-clock';

const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;
export const DAY_MS = 24 * 60 * 60_000;
const DAY_FORM = /^\d{4}-\d{2}-\d{2}$/;

/** The number of a day (`YYYY-MM-DD`): days since 1970-01-01. A day of the calendar only. */
export function dayNumber(day: string): number {
  const start = Date.parse(`${day}T00:00:00.000Z`);
  if (
    !DAY_FORM.test(day) ||
    Number.isNaN(start) ||
    new Date(start).toISOString().slice(0, 10) !== day
  ) {
    throw new RangeError('A day is YYYY-MM-DD, and a day of the calendar.');
  }
  return start / DAY_MS;
}

const dayOfNumber = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);

/** The UTC instant at which an IST day begins. */
export function dayStart(day: string): Date {
  return new Date(dayNumber(day) * DAY_MS - IST_OFFSET_MS);
}

/** The IST day `n` days after `day` (before it when `n` is below 0). */
export function addDays(day: string, n: number): string {
  return dayOfNumber(dayNumber(day) + n);
}

/** The IST day of an instant. */
export const dayOf = (instant: Date): string => istDay(instant);
