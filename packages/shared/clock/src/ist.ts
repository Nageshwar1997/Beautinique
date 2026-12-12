import { assertValidDate } from './utils/assert-valid-date.ts';

// India has one time zone and no daylight saving: IST is always UTC+05:30.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const IST = 'Asia/Kolkata';
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_FORM = /^\d{4}-\d{2}-\d{2}$/;

// Timestamps are stored in UTC, but a "day" is the Indian calendar day (docs/ARCHITECTURE.md §4
// rule 5, §10.1 rule 7): an invoice made at 11:30 pm IST belongs to that day, not to the next UTC day.
/** The IST calendar day of `instant` as `YYYY-MM-DD`, the `istDay` field of a record. */
export function istDay(instant: Date): string {
  assertValidDate(instant, 'The instant');
  return new Date(instant.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * The UTC instant at which an IST day (`YYYY-MM-DD`) begins. A day is taken only in that form and
 * only as a day of the calendar (not 30 Feb): a `RangeError` otherwise.
 */
export function istDayStart(day: string): Date {
  const start = Date.parse(`${day}T00:00:00.000Z`);
  if (
    !DAY_FORM.test(day) ||
    Number.isNaN(start) ||
    new Date(start).toISOString().slice(0, 10) !== day
  ) {
    throw new RangeError('A day is YYYY-MM-DD, and a day of the calendar.');
  }
  return new Date(start - IST_OFFSET_MS);
}

/** The IST day `days` after `day` (before it when `days` is below 0). */
export function addIstDays(day: string, days: number): string {
  if (!Number.isInteger(days)) throw new RangeError('A count of days is a whole number.');
  return new Date(istDayStart(day).getTime() + IST_OFFSET_MS + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** The IST day after `day`. */
export function nextIstDay(day: string): string {
  return addIstDays(day, 1);
}

/** The IST day before `day`. */
export function previousIstDay(day: string): string {
  return addIstDays(day, -1);
}

/** The hour of `instant` on an IST clock, 0 to 23. */
export function istHour(instant: Date): number {
  assertValidDate(instant, 'The instant');
  return new Date(instant.getTime() + IST_OFFSET_MS).getUTCHours();
}

// Display text comes from `Intl` (en-IN) and is never built by hand (docs/RULES.md CR-30). The
// formatters are made once: building one is much slower than using it.
const DATE = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** The IST date for people, like "21 Nov 2026" (docs/DESIGN.md DS-4.5). */
export function formatDate(instant: Date): string {
  assertValidDate(instant, 'The instant');
  return DATE.format(instant);
}

/** The IST time for people, like "2:30 pm" (docs/DESIGN.md DS-4.5). */
export function formatTime(instant: Date): string {
  assertValidDate(instant, 'The instant');
  return TIME.format(instant);
}
