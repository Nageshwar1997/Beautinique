import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { KERNEL_PACKAGES, shortName, type KernelPackage } from './kernel.ts';

// The timed-out mutants of a full run, for the weekly plan (docs/MUTATION_TIMEOUTS.md, D-472). A
// timeout counts as detected, so it never fails a run; but a test that is only slow can hide a
// mutant that would survive, and that is what the weekly plan looks for.

/** A place in a file as Stryker's report gives it: line and column both from 1. */
export interface Position {
  line: number;
  column: number;
}

/** The fields of Stryker's JSON report (`mutation.json`) read here. */
export interface StrykerReport {
  files?: Record<
    string,
    {
      mutants?: {
        mutatorName: string;
        replacement?: string;
        status: string;
        static?: boolean;
        coveredBy?: string[];
        location: { start: Position; end: Position };
      }[];
    }
  >;
}

export interface TimeoutMutant {
  package: string;
  /** From the repository root: `packages/backend/mongo/src/release.ts`. */
  file: string;
  line: number;
  column: number;
  /** Where the mutated code ends (the report's end): a rerun mutates that span alone. */
  endLine: number;
  endColumn: number;
  mutator: string;
  replacement: string;
  /**
   * Code that runs as a module loads (or in a `beforeAll`): Stryker runs the whole suite for it,
   * so it times out more often than a mutant only its own tests reach.
   */
  static: boolean;
  /** How many tests reach it. */
  tests: number;
}

export interface TimeoutList {
  /** The kernel packages that have a report, in the kernel list's order. */
  reported: string[];
  /** The kernel packages without one: not run, or the run stopped before them. */
  missing: string[];
  timeouts: TimeoutMutant[];
}

/** The report's timed-out mutants, by file, line and column. */
export function timeoutsOf(pkg: KernelPackage, report: StrykerReport): TimeoutMutant[] {
  const found: TimeoutMutant[] = [];
  for (const [path, file] of Object.entries(report.files ?? {})) {
    for (const mutant of file.mutants ?? []) {
      if (mutant.status !== 'Timeout') continue;
      found.push({
        package: shortName(pkg),
        file: `${pkg.dir}/${path.replaceAll('\\', '/')}`,
        line: mutant.location.start.line,
        column: mutant.location.start.column,
        endLine: mutant.location.end.line,
        endColumn: mutant.location.end.column,
        mutator: mutant.mutatorName,
        replacement: mutant.replacement ?? '',
        static: mutant.static === true,
        tests: mutant.coveredBy?.length ?? 0,
      });
    }
  }
  return found.sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column,
  );
}

/** Every kernel package's report under `reportsRoot` (`reports/mutation/<package>/mutation.json`). */
export function collectTimeouts(reportsRoot: string): TimeoutList {
  const list: TimeoutList = { reported: [], missing: [], timeouts: [] };
  for (const pkg of KERNEL_PACKAGES) {
    const name = shortName(pkg);
    const file = join(reportsRoot, name, 'mutation.json');
    if (!existsSync(file)) {
      list.missing.push(name);
      continue;
    }
    let report: StrykerReport;
    try {
      report = JSON.parse(readFileSync(file, 'utf8')) as StrykerReport;
    } catch (error) {
      throw new Error(`${file} is not a Stryker JSON report: ${(error as Error).message}`, {
        cause: error,
      });
    }
    list.reported.push(name);
    list.timeouts.push(...timeoutsOf(pkg, report));
  }
  return list;
}

/** At most this many lines in the run's summary; timeouts.json always has every one. */
export const SUMMARY_LINES = 500;

/** The run's summary page (`$GITHUB_STEP_SUMMARY`): a count per package, then every timeout. */
export function timeoutsMarkdown(list: TimeoutList): string {
  const lines = ['### Mutation timeouts', ''];
  if (list.reported.length === 0) {
    lines.push('No package report: the run stopped before the first package finished.');
    return `${lines.join('\n')}\n`;
  }
  // One pass over the timeouts, whatever their number (RULES CR-40).
  const counts = new Map(list.reported.map((name) => [name, { all: 0, static: 0 }]));
  let staticCount = 0;
  for (const mutant of list.timeouts) {
    const count = counts.get(mutant.package);
    if (count) count.all += 1;
    if (mutant.static) {
      staticCount += 1;
      if (count) count.static += 1;
    }
  }
  lines.push(
    `${String(list.timeouts.length)} timed out in ${String(list.reported.length)} package report(s), ${String(staticCount)} of them static (code that runs as a module loads, so the whole suite runs for it).`,
    '',
    '| Package | Timeouts | Static |',
    '| --- | ---: | ---: |',
  );
  for (const [name, count] of counts) {
    lines.push(`| ${name} | ${String(count.all)} | ${String(count.static)} |`);
  }
  if (list.missing.length > 0) {
    lines.push(
      '',
      `No report (not run, or the run stopped before it): ${list.missing.join(', ')}.`,
    );
  }
  if (list.timeouts.length > 0) {
    lines.push('', '<details><summary>Every timeout (file:line:column, mutator)</summary>', '');
    for (const mutant of list.timeouts.slice(0, SUMMARY_LINES)) {
      const where = `${mutant.file}:${String(mutant.line)}:${String(mutant.column)}`;
      lines.push(`- \`${where}\` ${mutant.mutator}${mutant.static ? ' (static)' : ''}`);
    }
    const more = list.timeouts.length - SUMMARY_LINES;
    if (more > 0) lines.push(`- and ${String(more)} more`);
    lines.push('', '</details>');
  }
  lines.push(
    '',
    'Every timeout with its replacement: `timeouts.json` in the `mutation-reports` artifact. The weekly plan: `docs/MUTATION_TIMEOUTS.md` (`/mutation-timeouts`).',
  );
  return `${lines.join('\n')}\n`;
}
