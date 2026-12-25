import { formatCount } from '@beautinique/frontend-areas';
import { formatDate, formatTime } from '@beautinique/shared-clock';

// How Master writes times and days: India's time, the `en-IN` way.

/** "14 Dec 2026, 9:30 am" for an ISO instant. */
export function at(iso: string): string {
  const instant = new Date(iso);
  return `${formatDate(instant)}, ${formatTime(instant)}`;
}

/** "14 Dec 2026" for an IST day, `YYYY-MM-DD`. */
export function day(text: string): string {
  return formatDate(new Date(`${text}T00:00:00+05:30`));
}

const DAY_MS = 86_400_000;

/** Whole days from one IST day to a later one. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** "Identity" for `identity`. */
export function serviceName(service: string): string {
  return `${service.charAt(0).toUpperCase()}${service.slice(1)}`;
}

/** "Once" or "1,234 times". */
export function times(count: number): string {
  return count === 1 ? 'Once' : `${formatCount(count)} times`;
}
