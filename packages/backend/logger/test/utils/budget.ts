/**
 * The most a test over a big input runs on the clock (RULES CR-40). Its code takes well under a
 * second alone; with the tests of every package at once the clock runs far faster than the work,
 * past a unit test's 5 seconds. What fails a slow change is `cpuBudget`, not this.
 */
export const BIG_INPUT_MS = 30_000;

/**
 * A budget of CPU time for work over a big input (RULES CR-40): the CPU time of this process, which
 * the other processes of a busy machine do not add to, as they add to the time on the clock.
 * `check()` after each size fails the test as soon as one has spent more than the budget, so a
 * change that makes the code quadratic fails at a small size instead of running until the test's
 * own timeout. The budget is many times what the work takes.
 */
export function cpuBudget(ms: number): { check(): void } {
  const start = process.cpuUsage();
  return {
    check() {
      const { user, system } = process.cpuUsage(start);
      const spent = (user + system) / 1000;
      if (spent > ms) {
        throw new Error(
          `The work ran past its budget: ${String(Math.round(spent))} of ${String(ms)} ms of CPU time.`,
        );
      }
    },
  };
}
