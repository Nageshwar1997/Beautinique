import { IDEMPOTENCY_HEADER, type ClientRequest } from '@beautinique/shared-contracts';

/** At most two more tries after the first (docs/ARCHITECTURE.md §5 rule 11). */
export const MAX_RETRIES = 2;

/** A `Retry-After` longer than this is not waited for: the error goes to the screen at once. */
export const MAX_RETRY_AFTER_SECONDS = 10;

const FIRST_BACKOFF_MS = 500;
const LATER_BACKOFF_MS = 1500;

// The IMF-fixdate of HTTP, like "Wed, 21 Oct 2026 07:28:00 GMT". Date.parse alone takes far more.
const HTTP_DATE = /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/;

/**
 * Only a GET or a call with an idempotency key may be sent again: the server answers a repeated key
 * with its first answer, so nothing happens twice (docs/ARCHITECTURE.md §5 rules 10 and 11).
 */
export function mayRetry(request: ClientRequest): boolean {
  return request.method === 'GET' || request.headers[IDEMPOTENCY_HEADER] !== undefined;
}

/** An HTTP date (IMF-fixdate) in epoch ms. Nothing for a missing or broken one. */
export function parseHttpDate(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!HTTP_DATE.test(text)) return undefined;
  const at = Date.parse(text);
  return Number.isNaN(at) ? undefined : at;
}

/**
 * `Retry-After` in seconds: whole seconds, or an HTTP date from `now` (the server's time, D-507).
 * Nothing for a missing or broken one.
 */
export function parseRetryAfter(value: unknown, now: Date): number | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (/^\d+$/.test(text)) return Number(text);
  const at = parseHttpDate(text);
  if (at === undefined) return undefined;
  return Math.max(0, Math.ceil((at - now.getTime()) / 1000));
}

/**
 * How long to wait before try `attempt + 1`: the server's `Retry-After` when it gave one (nothing
 * when it asks for more than `MAX_RETRY_AFTER_SECONDS`), else a backoff of about 0.5 s and then
 * 1.5 s, spread by a little jitter so many tabs do not come back at the same moment.
 */
export function retryDelayMs(
  attempt: number,
  retryAfterSeconds: number | undefined,
  random: () => number,
): number | undefined {
  if (retryAfterSeconds !== undefined) {
    return retryAfterSeconds > MAX_RETRY_AFTER_SECONDS ? undefined : retryAfterSeconds * 1000;
  }
  const base = attempt === 0 ? FIRST_BACKOFF_MS : LATER_BACKOFF_MS;
  return Math.round(base * (0.8 + 0.4 * random()));
}
