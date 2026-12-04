// `npm run db:release -- <service> [--from <file>]` (D-400, D-479): the release step of a
// database whose app user may not make its schema, from the laptop. Each such service has its own
// `bin/release.ts`; this picks it and passes the rest of the arguments on.
import { join } from 'node:path';

/** The services whose schema is made only from the laptop (docs/ARCHITECTURE.md §10.4 rule 5). */
export const LAPTOP_RELEASE_SERVICES = ['logs', 'audit'] as const;

export const DB_RELEASE_USAGE = `Usage: npm run db:release -- <service> [--from <file>]   service: ${LAPTOP_RELEASE_SERVICES.join(', ')}`;

/** The script to run for the arguments, and the arguments it is given; an error for anything else. */
export function releaseCommandOf(
  root: string,
  args: readonly string[],
): { script: string; args: string[] } {
  const [service, ...rest] = args;
  if (!LAPTOP_RELEASE_SERVICES.some((known) => known === service)) {
    throw new Error(DB_RELEASE_USAGE);
  }
  return { script: join(root, 'backend', String(service), 'bin', 'release.ts'), args: rest };
}
