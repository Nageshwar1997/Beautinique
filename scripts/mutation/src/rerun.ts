import type { KernelPackage } from './kernel.ts';
import type { PlaceSpan } from './places-ignorer.ts';
import type { MutantResult } from './stryker.ts';
import type { TimeoutMutant } from './timeouts.ts';

// The timed-out mutants of a full run, run again at their places with a long timeout and one at a
// time (`npm run mutation -- --timeouts <reports>`, docs/MUTATION_TIMEOUTS.md, D-472). A timeout
// counts as detected, so a test that is only slow can hide a mutant that survives; this run says
// which it is (LESSONS §6: by hand on 2026-11-30, and on 2026-12-05 a faster machine showed some).

/** Each mutant's time here: a slow test ends well inside it, a loop that never ends does not. */
export const RERUN_TIMEOUT_MS = 60_000;

/** The rerun's reports, beside the full run's (`reports/mutation`), so neither replaces the other. */
export const RERUN_REPORT_DIR = 'reports/mutation-rerun';

/** The ignorer plugin, from the repository root (it is in the copy too). */
export const IGNORER_FILE = 'scripts/mutation/src/places-ignorer.ts';

/**
 * The timeouts a rerun takes: every one, or those a filter names. A filter is a kernel package's
 * short name, a file from the repository root, or `file:line`. `unmatched` has the filters that
 * name no timeout (a typing slip, or a place the full run did not time out at).
 */
export function selectTimeouts(
  timeouts: readonly TimeoutMutant[],
  filters: readonly string[],
): { selected: TimeoutMutant[]; unmatched: string[] } {
  if (filters.length === 0) return { selected: [...timeouts], unmatched: [] };
  const wanted = new Set(filters.map((filter) => filter.replaceAll('\\', '/')));
  const used = new Set<string>();
  const selected = timeouts.filter((timeout) => {
    const keys = [timeout.package, timeout.file, `${timeout.file}:${String(timeout.line)}`];
    const hits = keys.filter((key) => wanted.has(key));
    for (const key of hits) used.add(key);
    return hits.length > 0;
  });
  return { selected, unmatched: [...wanted].filter((filter) => !used.has(filter)) };
}

/** The timeout's code as Babel counts it: Stryker's report counts columns from 1, Babel from 0. */
export function spanOf(timeout: TimeoutMutant): PlaceSpan {
  return {
    start: { line: timeout.line, column: timeout.column - 1 },
    end: { line: timeout.endLine, column: timeout.endColumn - 1 },
  };
}

/** The file from the package's folder: `src/release.ts`. */
function localFile(pkg: KernelPackage, timeout: TimeoutMutant): string {
  const prefix = `${pkg.dir}/`;
  return timeout.file.startsWith(prefix) ? timeout.file.slice(prefix.length) : timeout.file;
}

/** One place of a rerun: its range for Stryker's `mutate`, and the timeouts at it. */
export interface RerunPlace {
  /** `src/file.ts:line:column-line:column` (Stryker reads lines from 1 and columns from 0, as Babel does). */
  range: string;
  timeouts: TimeoutMutant[];
}

/**
 * The timeouts of one package by place, each place once, in the order they come. Each place is a
 * Stryker run of its own (with fresh containers for integration tests): what one mutant leaves
 * behind, such as a test worker that died holding the tests' fail point lock, never reaches the
 * mutant of another place (2026-12-07, docs/LESSONS.md §6).
 */
export function rerunPlaces(pkg: KernelPackage, timeouts: readonly TimeoutMutant[]): RerunPlace[] {
  const byRange = new Map<string, TimeoutMutant[]>();
  for (const timeout of timeouts) {
    const { start, end } = spanOf(timeout);
    const range = `${localFile(pkg, timeout)}:${String(start.line)}:${String(start.column)}-${String(end.line)}:${String(end.column)}`;
    const own = byRange.get(range) ?? [];
    own.push(timeout);
    byRange.set(range, own);
  }
  return [...byRange].map(([range, own]) => ({ range, timeouts: own }));
}

/** A place's own report folder in the package's: `src/a/b.ts:3:8-3:19` as `src-a-b.ts-3-8-3-19`. */
export function placeFolder(range: string): string {
  return range.replaceAll(/[/:]/g, '-');
}

/** What became of one timeout in the rerun: Stryker's status, or `NotFound`. */
export interface Verdict {
  timeout: TimeoutMutant;
  status: string;
}

export interface RerunOutcome {
  verdicts: Verdict[];
  /** Mutants the rerun ran beside them (another mutator on the same code). */
  others: MutantResult[];
}

const keyOf = (file: string, line: number, column: number, mutator: string, change: string) =>
  `${file}:${String(line)}:${String(column)} ${mutator} ${change}`;

/**
 * Each timeout's status in the rerun, by its file, line, column, mutator and change. `NotFound`
 * when no mutant of the rerun is that one: its code changed since the full run.
 */
export function verdictsOf(
  pkg: KernelPackage,
  timeouts: readonly TimeoutMutant[],
  results: readonly MutantResult[],
  base: string,
): RerunOutcome {
  const prefix = `${base.replaceAll('\\', '/').replace(/\/$/, '')}/`;
  const byKey = new Map<string, MutantResult>();
  for (const result of results) {
    const file = result.fileName.replaceAll('\\', '/');
    const local = file.startsWith(prefix) ? file.slice(prefix.length) : file;
    const { line, column } = result.location.start;
    byKey.set(keyOf(local, line, column, result.mutatorName, result.replacement ?? ''), result);
  }
  const verdicts = timeouts.map((timeout) => {
    const key = keyOf(
      localFile(pkg, timeout),
      timeout.line,
      timeout.column,
      timeout.mutator,
      timeout.replacement,
    );
    const result = byKey.get(key);
    byKey.delete(key);
    return { timeout, status: result?.status ?? 'NotFound' };
  });
  // Ignored ones are the rest of the package the plugin left out: no rerun of theirs.
  const others = [...byKey.values()].filter((result) => result.status !== 'Ignored');
  return { verdicts, others };
}

/** One line per timeout: where it is, what changed, and what the rerun found. */
export function describeVerdict({ timeout, status }: Verdict): string {
  const change = timeout.replacement.split('\n')[0] ?? '';
  const what =
    status === 'Timeout'
      ? `Timeout again at ${String(RERUN_TIMEOUT_MS / 1000)} s (a loop or wait that never ends)`
      : status === 'NotFound'
        ? 'NotFound (its code changed since the full run)'
        : status;
  return `${timeout.file}:${String(timeout.line)}:${String(timeout.column)} ${timeout.mutator} -> ${change}: ${what}`;
}
