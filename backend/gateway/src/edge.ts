import { createHash, timingSafeEqual } from 'node:crypto';

/** The header the apps' Vercel rewrite adds to every call (SR-002); a browser never sees it. */
export const EDGE_SECRET_HEADER = 'x-beautinique-edge';

// Hashed first, so both sides are as long and the compare takes the same time whatever was sent.
const digestOf = (value: string): Buffer => createHash('sha256').update(value).digest();

/**
 * Whether a request's header holds one of the secrets: the current one, or the old one while it
 * changes (SR-002). A constant-time compare against each, so the time says nothing of a near miss.
 */
export function edgeSecretMatches(header: string | undefined, secrets: readonly string[]): boolean {
  if (header === undefined || header === '') return false;
  const given = digestOf(header);
  let match = false;
  for (const secret of secrets) {
    if (timingSafeEqual(given, digestOf(secret))) match = true;
  }
  return match;
}
