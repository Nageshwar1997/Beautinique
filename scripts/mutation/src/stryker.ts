// What the CLI asks StrykerJS for (docs/tasks/02-platform/TASK.md §3.13, D-472), and what it reads
// back. The options live here, not in a config file per package, so every package runs the same way.
import { PLACES_IGNORER } from './places-ignorer.ts';

/** Where Stryker writes its reports, from the package's folder. */
export const REPORT_DIR = 'reports/mutation';

/**
 * Added to the environment of every run. On GitHub Actions, Vitest's `github-actions` reporter (on
 * by default there) appends a job summary to `$GITHUB_STEP_SUMMARY` after each test run, and Stryker
 * runs the tests once per mutant: the first full run wrote 1112k, past GitHub's 1024k limit for one
 * step, and its summary was lost (2026-12-04). An empty path turns that summary off; the run's own
 * summary is the timeouts step's (scripts/mutation/bin/timeouts.ts).
 */
export const STRYKER_ENV: Readonly<Record<string, string>> = { GITHUB_STEP_SUMMARY: '' };

export interface StrykerPlan {
  /** Stryker's `mutate`: globs, or `file:start-end` line ranges. */
  mutate: readonly string[];
  concurrency: number;
  /**
   * Run every test that reaches a mutant, not only up to the first that fails: an integration test
   * file then reaches its afterAll and drops its database, which a stopped one leaves behind until
   * the in-memory MongoDB is full (docs/LESSONS.md §6).
   */
  disableBail: boolean;
  /** A mutant's time past its tests' own; 10 s unless a rerun of timeouts asks for more. */
  timeoutMS?: number;
  /**
   * The path of the places ignorer (src/places-ignorer.ts), for a rerun of timeouts: only the
   * places' own code is mutated, not all inside their range.
   */
  placesIgnorer?: string;
}

/** The options of one run, in the package's folder of the copy. */
export function strykerOptions(plan: StrykerPlan): Record<string, unknown> {
  const ignorer = plan.placesIgnorer;
  return {
    testRunner: 'vitest',
    plugins: ['@stryker-mutator/vitest-runner', ...(ignorer === undefined ? [] : [ignorer])],
    ...(ignorer === undefined ? {} : { ignorers: [PLACES_IGNORER] }),
    // The copy of the repository is the sandbox: Stryker's own copies only the folder it starts in,
    // and a package's vitest.config.ts imports ../../../configs (D-472).
    inPlace: true,
    mutate: [...plan.mutate],
    // Each mutant runs only the tests that reach it.
    coverageAnalysis: 'perTest',
    concurrency: plan.concurrency,
    disableBail: plan.disableBail,
    timeoutMS: plan.timeoutMS ?? 10_000,
    dryRunTimeoutMinutes: 15,
    // Every run is fresh: an incremental run keeps an old result for a mutant of code that runs as
    // a module loads, whatever the tests became (docs/LESSONS.md §6, D-472).
    incremental: false,
    reporters: ['clear-text', 'progress-append-only', 'json', 'html'],
    clearTextReporter: { allowColor: false, logTests: false, reportScoreTable: true },
    jsonReporter: { fileName: `${REPORT_DIR}/mutation.json` },
    htmlReporter: { fileName: `${REPORT_DIR}/mutation.html` },
    // Vitest's related mode does not tie the mutated files to their tests on Windows; perTest
    // coverage still narrows each mutant down to its own tests.
    vitest: { configFile: 'vitest.config.ts', related: false },
    // The CLI decides what fails (every surviving mutant), not a score.
    thresholds: { high: 100, low: 90, break: null },
  };
}

/** The fields of Stryker's `MutantResult` the CLI reads. */
export interface MutantResult {
  fileName: string;
  mutatorName: string;
  replacement?: string;
  status: string;
  location: { start: { line: number; column: number } };
}

export interface RunSummary {
  /** Killed or timed out: a test saw the change. */
  detected: number;
  /** Of those, timed out: the change kept a test from ending. */
  timedOut: number;
  /** Survived or reached by no test: what RT-22 asks a test for. */
  undetected: MutantResult[];
  /** Left out (a `Stryker disable` comment, or an ignorer). */
  ignored: number;
  /** The change broke the code itself (a type or runtime error): no mutant to judge. */
  invalid: number;
  /**
   * Timed out, left out or invalid: not killed by a test that ends. A run of changed lines has
   * none (RT-22, owner 2026-12-08, D-472).
   */
  unclean: MutantResult[];
}

const DETECTED = new Set(['Killed', 'Timeout']);
const UNDETECTED = new Set(['Survived', 'NoCoverage']);

export function summarise(results: readonly MutantResult[]): RunSummary {
  const summary: RunSummary = {
    detected: 0,
    timedOut: 0,
    undetected: [],
    ignored: 0,
    invalid: 0,
    unclean: [],
  };
  for (const result of results) {
    if (UNDETECTED.has(result.status)) {
      summary.undetected.push(result);
      continue;
    }
    if (result.status !== 'Killed') summary.unclean.push(result);
    if (result.status === 'Timeout') summary.timedOut += 1;
    if (DETECTED.has(result.status)) summary.detected += 1;
    else if (result.status === 'Ignored') summary.ignored += 1;
    else summary.invalid += 1;
  }
  return summary;
}

/** One line per undetected mutant: where it is, what changed, and why it counts. */
export function describeMutant(result: MutantResult, base: string): string {
  const file = result.fileName.replaceAll('\\', '/');
  const local = file.startsWith(base) ? file.slice(base.length).replace(/^\//, '') : file;
  const { line, column } = result.location.start;
  const change =
    result.replacement === undefined ? '' : ` -> ${result.replacement.split('\n')[0] ?? ''}`;
  return `${local}:${String(line)}:${String(column)} ${result.mutatorName} (${result.status})${change}`;
}
