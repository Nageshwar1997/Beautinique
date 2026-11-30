// IST is UTC+05:30 all the year (no summer time).
const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;
const DAY_MS = 24 * 60 * 60_000;
/**
 * The UTC instant at which an IST calendar day (`YYYY-MM-DD`) begins. A day is taken only when it
 * is written back the same, so it is that form exactly and a day of the calendar (not 30 Feb).
 */
export function istDayStart(day: string): Date {
  const start = Date.parse(`${day}T00:00:00.000Z`);
  if (Number.isNaN(start) || new Date(start).toISOString().slice(0, 10) !== day) {
    throw new RangeError('A day is YYYY-MM-DD, and a day of the calendar.');
  }
  return new Date(start - IST_OFFSET_MS);
}

/** The IST calendar day after `day`. */
export function nextIstDay(day: string): string {
  return new Date(istDayStart(day).getTime() + IST_OFFSET_MS + DAY_MS).toISOString().slice(0, 10);
}

/** The IST calendar day before `day`. */
export function previousIstDay(day: string): string {
  return new Date(istDayStart(day).getTime() + IST_OFFSET_MS - DAY_MS).toISOString().slice(0, 10);
}
