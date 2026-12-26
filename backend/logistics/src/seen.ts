import { AppError } from '@beautinique/backend-server-kit';
import { COMMON_ERRORS } from '@beautinique/shared-contracts';

/**
 * A form that writes a whole record over does not take away what someone changed since it was
 * opened (docs/ARCHITECTURE.md §10.2 rule 5). `seen` is the last change its record had then, `null`
 * for one that was not there; `last` is the one it has now, read in the transaction of the write.
 * An app of before this field does not send it, and is not checked.
 */
export function assertSeen(seen: string | null | undefined, last: Date | null, what: string): void {
  if (seen === undefined) return;
  const then = seen === null ? null : Date.parse(seen);
  if (then === (last?.getTime() ?? null)) return;
  throw new AppError({
    status: COMMON_ERRORS.CONFLICT,
    code: 'CONFLICT',
    message: `Someone changed this ${what} after you opened it, so nothing was saved.`,
  });
}
