import { realpathSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { mutateOfChanges, mutateOfPackage, parseDiff } from './changed.ts';
import { INFRA_DOWN, INFRA_UP, MUTATION_CONTAINERS, mutationEnv } from './containers.ts';
import { copiesRoot, copyBack, copyRepository } from './copy.ts';
import {
  findKernelPackage,
  hasIntegrationTests,
  CRITICAL_PLACES,
  KERNEL_PACKAGES,
  shortName,
  type KernelPackage,
} from './kernel.ts';
import { PLACES_ENV } from './places-ignorer.ts';
import { packageDisableComments } from './disables.ts';
import {
  describeVerdict,
  IGNORER_FILE,
  placeFolder,
  RERUN_REPORT_DIR,
  RERUN_TIMEOUT_MS,
  rerunPlaces,
  selectTimeouts,
  spanOf,
  verdictsOf,
} from './rerun.ts';
import {
  describeMutant,
  REPORT_DIR,
  STRYKER_ENV,
  strykerOptions,
  summarise,
  type MutantResult,
} from './stryker.ts';
import { collectTimeouts, type TimeoutMutant } from './timeouts.ts';

// `npm run mutation -- <package...>`, `npm run mutation -- --all`, `npm run mutation:changed` and
// `npm run mutation -- --timeouts <reports>` (docs/tasks/02-platform/TASK.md §3.13, D-472). Exit 0:
// every mutant was killed or has its written reason; 1: some survived, or no test reached them
// (RT-22); 2: the run itself could not be made, or a timeout to run again is not in this code.
export const USAGE = [
  'Usage: npm run mutation -- <package...>            every kernel package named (short or full name)',
  '       npm run mutation -- --all                     every kernel package, one after another',
  '       npm run mutation:changed [-- --base <ref>]    only the lines changed since <ref> (origin/prerelease)',
  '       npm run mutation -- --timeouts <reports> [<package|file|file:line>...]',
  `                                                     the timed-out mutants of a full run's reports (<reports>/<package>/mutation.json) again, ${String(RERUN_TIMEOUT_MS / 1000)} s each, one at a time`,
].join('\n');

export interface CliDeps {
  root: string;
  env: NodeJS.ProcessEnv;
  cpus: number;
  log: (line: string) => void;
  /** git's output; throws when git fails. */
  git: (args: string[]) => string;
  /** The infra CLI (`node scripts/foundation/bin/infra.ts ...`) with this environment: its exit code. */
  infra: (args: string[], env: NodeJS.ProcessEnv) => number;
  /** One Stryker run in `cwd`, with `env` added to the process environment. */
  runStryker: (
    cwd: string,
    options: Record<string, unknown>,
    env: Readonly<Record<string, string>>,
  ) => Promise<MutantResult[]>;
}

interface Args {
  mode: 'packages' | 'all' | 'changed' | 'timeouts';
  /** Packages; with --timeouts, the filters of the timeouts to run again. */
  names: string[];
  base: string;
  /** With --timeouts: the folder of the full run's reports. */
  reports?: string;
}

class UsageError extends Error {}

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = { mode: 'packages', names: [], base: 'origin/prerelease' };
  const setMode = (mode: Args['mode']) => {
    if (args.mode !== 'packages' && args.mode !== mode) {
      throw new UsageError('Use one of --all, --changed or --timeouts.');
    }
    args.mode = mode;
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg === '--all') setMode('all');
    else if (arg === '--changed') setMode('changed');
    else if (arg === '--base' || arg === '--timeouts') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new UsageError(
          arg === '--base' ? '--base needs a git ref.' : '--timeouts needs the reports folder.',
        );
      }
      if (arg === '--base') args.base = value;
      else {
        setMode('timeouts');
        args.reports = value;
      }
      i += 1;
    } else if (arg.startsWith('--')) throw new UsageError(`Unknown flag: ${arg}.`);
    else args.names.push(arg);
  }
  if (args.mode !== 'packages' && args.mode !== 'timeouts' && args.names.length > 0) {
    throw new UsageError(`Name packages, or use --${args.mode}: not both.`);
  }
  if (args.mode === 'packages' && args.names.length === 0) {
    throw new UsageError('Name a kernel package, or use --all or --changed.');
  }
  if (args.mode !== 'changed' && args.base !== 'origin/prerelease') {
    throw new UsageError('--base goes with --changed only.');
  }
  return args;
}

interface Plan {
  pkg: KernelPackage;
  mutate: readonly string[];
  /** A rerun of timeouts: the ones at this place. */
  timeouts?: readonly TimeoutMutant[];
  /** A rerun of timeouts: the place, as its `mutate` range. */
  place?: string;
}

/** How the plan is named in the log: the package, and a rerun's place. */
const labelOf = (plan: Plan): string =>
  plan.place === undefined ? shortName(plan.pkg) : `${shortName(plan.pkg)} ${plan.place}`;

// The full run's timeouts, those the filters name: a plan for each place, in the kernel list's order.
function rerunPlans(args: Args, deps: CliDeps): Plan[] {
  const dir = resolve(deps.root, args.reports ?? '');
  let list: ReturnType<typeof collectTimeouts>;
  try {
    list = collectTimeouts(dir);
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  if (list.reported.length === 0) {
    throw new UsageError(`No package report (<package>/mutation.json) in ${dir}.`);
  }
  const { selected, unmatched } = selectTimeouts(list.timeouts, args.names);
  if (unmatched.length > 0) {
    throw new UsageError(`No timeout of those reports is at: ${unmatched.join(', ')}.`);
  }
  const byPackage = new Map<string, TimeoutMutant[]>();
  for (const timeout of selected) {
    const own = byPackage.get(timeout.package) ?? [];
    own.push(timeout);
    byPackage.set(timeout.package, own);
  }
  return KERNEL_PACKAGES.flatMap((pkg) => {
    const own = byPackage.get(shortName(pkg));
    return rerunPlaces(pkg, own ?? []).map((place) => ({
      pkg,
      mutate: [place.range],
      timeouts: place.timeouts,
      place: place.range,
    }));
  });
}

function plansOf(args: Args, deps: CliDeps): Plan[] {
  if (args.mode === 'timeouts') return rerunPlans(args, deps);
  if (args.mode === 'all')
    return KERNEL_PACKAGES.map((pkg) => ({ pkg, mutate: mutateOfPackage(deps.root, pkg) }));
  if (args.mode === 'packages') {
    return [...new Set(args.names)].map((name) => {
      const pkg = findKernelPackage(name);
      if (pkg === undefined) {
        const known = KERNEL_PACKAGES.map(shortName).join(', ');
        throw new UsageError(`${name} is not a kernel package (${known}).`);
      }
      return { pkg, mutate: mutateOfPackage(deps.root, pkg) };
    });
  }
  // The changed lines: committed since the merge base, and what the working tree changed too.
  const mergeBase = deps.git(['merge-base', args.base, 'HEAD']).trim();
  const diff = deps.git([
    'diff',
    '-U0',
    '--no-color',
    '--no-ext-diff',
    '--diff-filter=AMR',
    mergeBase,
  ]);
  const untracked = deps
    .git(['ls-files', '--others', '--exclude-standard'])
    .split(/\r?\n/)
    .filter(Boolean);
  const changes = parseDiff(diff);
  return [...KERNEL_PACKAGES, ...CRITICAL_PLACES]
    .map((pkg) => ({
      pkg,
      mutate: mutateOfChanges(pkg, changes, untracked),
    }))
    .filter((plan) => plan.mutate.length > 0);
}

interface Outcome {
  label: string;
  undetected: number;
  /** A run of changed lines: its mutants that timed out, were left out or were invalid. */
  unclean?: number;
  failed: boolean;
  /** A rerun of timeouts: its timeouts by what the rerun found. */
  rerun?: { killed: number; again: number; notFound: number };
}

/** Where a plan's report goes: a rerun's in its place's own folder of the package's. */
function reportDir(plan: Plan): string {
  const name = shortName(plan.pkg);
  return plan.place === undefined
    ? `${REPORT_DIR}/${name}`
    : `${RERUN_REPORT_DIR}/${name}/${placeFolder(plan.place)}`;
}

// A rerun's findings: each timeout's status, then anything beside them that was not seen.
function reportRerun(
  plan: Plan,
  results: MutantResult[],
  cwd: string,
  log: CliDeps['log'],
): Outcome {
  const { verdicts, others } = verdictsOf(plan.pkg, plan.timeouts ?? [], results, cwd);
  const count = (status: string) => verdicts.filter((verdict) => verdict.status === status).length;
  const undetected = verdicts.filter(
    (verdict) => verdict.status === 'Survived' || verdict.status === 'NoCoverage',
  ).length;
  const rerun = { killed: count('Killed'), again: count('Timeout'), notFound: count('NotFound') };
  log(
    `${labelOf(plan)}: of ${String(verdicts.length)} timeouts, ${String(rerun.killed)} killed, ${String(undetected)} undetected, ${String(rerun.again)} timed out again, ${String(rerun.notFound)} not found (report: ${reportDir(plan)}/mutation.html)`,
  );
  for (const verdict of verdicts) log(`  ${describeVerdict(verdict)}`);
  const missed = summarise(others).undetected;
  const base = cwd.replaceAll('\\', '/');
  for (const mutant of missed) log(`  beside them: ${describeMutant(mutant, base)}`);
  return { label: labelOf(plan), undetected: undetected + missed.length, failed: false, rerun };
}

async function runPlan(
  plan: Plan,
  args: Args,
  deps: CliDeps,
  integration: boolean,
): Promise<Outcome> {
  const { root, log } = deps;
  const name = shortName(plan.pkg);
  const copy = join(copiesRoot(deps.env), name);
  const rerun = plan.timeouts;
  const reports = join(root, reportDir(plan));
  copyRepository(
    root,
    copy,
    deps
      .git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
      .split('\0')
      .filter(Boolean),
  );
  // Stryker runs in the copy's real path, the one Vitest names the test files by. Run from a
  // packaged (MSIX) Windows app, a new folder in LOCALAPPDATA really lives in the app's own
  // LocalCache, and with two names for one file Stryker's report loses its test files.
  const cwd = join(realpathSync.native(copy), plan.pkg.dir);

  const scope =
    rerun !== undefined
      ? `${String(rerun.length)} timed-out mutant(s) again, ${String(RERUN_TIMEOUT_MS / 1000)} s each, one at a time`
      : args.mode === 'changed'
        ? `${String(plan.mutate.length)} changed range(s)`
        : 'the whole src';
  log(`\n== ${labelOf(plan)}: ${scope}, copy ${copy}`);
  const options = strykerOptions({
    mutate: plan.mutate,
    // Integration tests share one MongoDB, and on a slow disk too many at once time out (LESSONS §5).
    // A rerun of timeouts goes one at a time: a test then waits on nothing another one holds.
    concurrency: rerun !== undefined ? 1 : integration ? 2 : Math.max(1, deps.cpus - 1),
    disableBail: integration,
    ...(rerun === undefined
      ? {}
      : { timeoutMS: RERUN_TIMEOUT_MS, placesIgnorer: join(copy, IGNORER_FILE) }),
  });
  const ports = integration
    ? {
        BQ_MONGO_PORT: MUTATION_CONTAINERS['BQ_MONGO_PORT'] ?? '',
        BQ_VALKEY_PORT: MUTATION_CONTAINERS['BQ_VALKEY_PORT'] ?? '',
      }
    : {};
  const places = rerun === undefined ? {} : { [PLACES_ENV]: JSON.stringify(rerun.map(spanOf)) };
  let results: MutantResult[];
  try {
    results = await deps.runStryker(cwd, options, { ...STRYKER_ENV, ...ports, ...places });
  } catch (error) {
    log(`${labelOf(plan)}: the run failed: ${(error as Error).message}`);
    return { label: labelOf(plan), undetected: 0, failed: true };
  } finally {
    copyBack(join(cwd, REPORT_DIR), reports);
  }

  if (rerun !== undefined) return reportRerun(plan, results, cwd, log);
  const summary = summarise(results);
  log(
    `${name}: ${String(summary.detected - summary.timedOut)} killed, ${String(summary.undetected.length)} undetected, ${String(summary.timedOut)} timed out, ${String(summary.ignored)} left out, ${String(summary.invalid)} invalid (report: ${REPORT_DIR}/${name}/mutation.html)`,
  );
  const base = cwd.replaceAll('\\', '/');
  for (const mutant of summary.undetected) log(`  ${describeMutant(mutant, base)}`);
  if (args.mode !== 'changed') {
    return { label: name, undetected: summary.undetected.length, failed: false };
  }
  // Changed lines are killed by tests that end: a timeout, an error outside a test, a compile
  // error or a mutant left out fails the run too (RT-22, owner 2026-12-08, D-472).
  for (const mutant of summary.unclean) log(`  ${describeMutant(mutant, base)}`);
  return {
    label: name,
    undetected: summary.undetected.length,
    unclean: summary.unclean.length,
    failed: false,
  };
}

export async function main(argv: readonly string[], deps: CliDeps): Promise<number> {
  const { log } = deps;
  let args: Args;
  let plans: Plan[];
  try {
    args = parseArgs(argv);
    plans = plansOf(args, deps);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    log(`${error.message}\n${USAGE}`);
    return 2;
  }

  // RT-22: no mutant of a kernel package is left out; each is killed by a test.
  const disabled = packageDisableComments(deps.root, KERNEL_PACKAGES);
  if (disabled.length > 0) {
    log(
      'A kernel package has no "Stryker disable" comment: kill the mutant with a test, or write the code so that a test can (docs/RULES.md RT-22):',
    );
    for (const comment of disabled)
      log(`  ${comment.file}:${String(comment.line)} ${comment.text}`);
    return 2;
  }
  if (plans.length === 0) {
    log(
      args.mode === 'timeouts'
        ? `No timed-out mutant in the reports at ${args.reports ?? ''}: nothing to run again.`
        : `No source of a kernel package or a critical place changed since ${args.base}: nothing to mutate.`,
    );
    return 0;
  }

  const integration = new Set(
    plans.filter((plan) => hasIntegrationTests(deps.root, plan.pkg)).map((plan) => plan.pkg),
  );
  // The mutation project's SSH tunnel, on the secondary, has a record of its own beside the
  // development one's, so the development containers may stay up during a run (docs/LESSONS.md §2).
  const env = mutationEnv(deps.env);

  // A rerun's places each have a report folder of their own: the package's old ones go first.
  if (args.mode === 'timeouts') {
    for (const pkg of new Set(plans.map((plan) => plan.pkg))) {
      rmSync(join(deps.root, RERUN_REPORT_DIR, shortName(pkg)), { recursive: true, force: true });
    }
  }

  // Each package with integration tests (and each place of a rerun) gets fresh containers: what one
  // run leaves (a fail point still on, a test lock of a stopped test, dropped files) never reaches
  // the next (LESSONS §6).
  const outcomes: Outcome[] = [];
  for (const plan of plans) {
    if (!integration.has(plan.pkg)) {
      outcomes.push(await runPlan(plan, args, deps, false));
      continue;
    }
    if (deps.infra(INFRA_UP, env) !== 0) {
      log('The mutation containers did not start (see above).');
      deps.infra(INFRA_DOWN, env);
      return 2;
    }
    try {
      outcomes.push(await runPlan(plan, args, deps, true));
    } finally {
      deps.infra(INFRA_DOWN, env);
    }
  }

  log('\n== Summary');
  const total = { killed: 0, undetected: 0, again: 0, notFound: 0 };
  for (const outcome of outcomes) {
    const { rerun } = outcome;
    let state = `${String(outcome.undetected)} undetected`;
    if (outcome.unclean !== undefined) state += `, ${String(outcome.unclean)} not killed cleanly`;
    if (outcome.failed) state = 'the run failed';
    else if (rerun !== undefined) {
      state = `${String(rerun.killed)} killed, ${state}, ${String(rerun.again)} timed out again`;
      if (rerun.notFound > 0) {
        state += `, ${String(rerun.notFound)} not found (code changed since the full run)`;
      }
      total.killed += rerun.killed;
      total.undetected += outcome.undetected;
      total.again += rerun.again;
      total.notFound += rerun.notFound;
    }
    log(`  ${outcome.label}: ${state}`);
  }
  if (args.mode === 'timeouts') {
    log(
      `  All ${String(outcomes.length)} place(s): ${String(total.killed)} killed, ${String(total.undetected)} undetected, ${String(total.again)} timed out again, ${String(total.notFound)} not found.`,
    );
  }
  const notFound = outcomes.some((outcome) => (outcome.rerun?.notFound ?? 0) > 0);
  if (notFound || outcomes.some((outcome) => outcome.failed)) return 2;
  return outcomes.some((outcome) => outcome.undetected > 0 || (outcome.unclean ?? 0) > 0) ? 1 : 0;
}
