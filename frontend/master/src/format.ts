// How Master writes times and days: India's time, the `en-IN` way, as the pages it shares do.
export { dayWords as day, momentWords as at, times } from '@beautinique/frontend-areas';

const DAY_MS = 86_400_000;

/** Whole days from one IST day to a later one. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** "Identity" for `identity`. */
export function serviceName(service: string): string {
  return `${service.charAt(0).toUpperCase()}${service.slice(1)}`;
}
