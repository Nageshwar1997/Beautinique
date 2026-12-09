import { beforeAll, beforeEach } from 'vitest';

/**
 * Runs `setUp` once before the tests of its `describe`, as a `beforeAll` does, but when it throws,
 * each of those tests fails with its error. A `beforeAll` that throws only skips them: no test
 * fails, and the mutation run counts the change that made it throw as an error outside the tests,
 * not as caught (docs/LESSONS.md §6, D-472). Run once, the set-up still counts for every test.
 */
export function setUpOnce(setUp: () => Promise<void>, timeoutMs?: number): void {
  let failed: { error: unknown } | undefined;
  beforeAll(async () => {
    try {
      await setUp();
    } catch (error) {
      failed = { error };
    }
  }, timeoutMs);
  beforeEach(() => {
    if (failed !== undefined) throw failed.error;
  });
}
