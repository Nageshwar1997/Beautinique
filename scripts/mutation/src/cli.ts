import { join } from 'node:path';

import { mutateOfChanges, mutateOfPackage, parseDiff } from './changed.ts';
import { INFRA_DOWN, INFRA_UP, MUTATION_CONTAINERS, mutationEnv } from './containers.ts';
import { copiesRoot, copyBack, copyRepository } from './copy.ts';
import {
  findKernelPackage,
  hasIntegrationTests,
  KERNEL_PACKAGES,
  shortName,
  type KernelPackage,
} from './kernel.ts';
import { packageReasonProblems } from './reasons.ts';
import {
  describeMutant,
  REPORT_DIR,
  strykerOptions,
  summarise,
  type MutantResult,
} from './stryker.ts';

// `npm run mutation -- <package...>`, `npm run mutation -- --all` and `npm run mutation:changed`
// (docs/tasks/02-platform/TASK.md §3.13, D-472). Exit 0: every mutant was killed or has its written
// reason; 1: some survived, or no test reached them (RT-22); 2: the run itself could not be made.
export const USAGE = [
  'Usage: npm run mutation -- <package...>            every kernel package named (short or full name)',
  '       npm run mutation -- --all                     every kernel package, one after another',
  '       npm run mutation:changed [-- --base <ref>]    only the lines changed since <ref> (origin/prerelease)',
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
  /** Whether the development containers' SSH tunnel is open (the one tunnel the secondary has). */
  devTunnelOpen: () => Promise<boolean>;
  /** One Stryker run in `cwd`, with `env` added to the process environment. */
  runStryker: (
    cwd: string,
    options: Record<string, unknown>,
    env: Readonly<Record<string, string>>,
  ) => Promise<MutantResult[]>;
}

interface Args {
  mode: 'packages' | 'all' | 'changed';
  names: string[];
  base: string;
}

class UsageError extends Error {}

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = { mode: 'packages', names: [], base: 'origin/prerelease' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg === '--all') args.mode = 'all';
    else if (arg === '--changed') args.mode = 'changed';
    else if (arg === '--base') {
      const base = argv[i + 1];
      if (base === undefined || base.startsWith('--'))
        throw new UsageError('--base needs a git ref.');
      args.base = base;
      i += 1;
    } else if (arg.startsWith('--')) throw new UsageError(`Unknown flag: ${arg}.`);
    else args.names.push(arg);
  }
  if (args.mode !== 'packages' && args.names.length > 0) {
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
}

function plansOf(args: Args, deps: CliDeps): Plan[] {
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
  return KERNEL_PACKAGES.map((pkg) => ({
    pkg,
    mutate: mutateOfChanges(pkg, changes, untracked),
  })).filter((plan) => plan.mutate.length > 0);
}

interface Outcome {
  pkg: KernelPackage;
  undetected: number;
  failed: boolean;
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
  const cwd = join(copy, plan.pkg.dir);
  const reports = join(root, REPORT_DIR, name);
  copyRepository(
    root,
    copy,
    deps
      .git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
      .split('\0')
      .filter(Boolean),
  );

  const full = args.mode !== 'changed';

  log(
    `\n== ${name}: ${full ? 'the whole src' : `${String(plan.mutate.length)} changed range(s)`}, copy ${copy}`,
  );
  const options = strykerOptions({
    mutate: plan.mutate,
    // Integration tests share one MongoDB, and on a slow disk too many at once time out (LESSONS §5).
    concurrency: integration ? 2 : Math.max(1, deps.cpus - 1),
    disableBail: integration,
  });
  const ports = integration
    ? {
        BQ_MONGO_PORT: MUTATION_CONTAINERS['BQ_MONGO_PORT'] ?? '',
        BQ_VALKEY_PORT: MUTATION_CONTAINERS['BQ_VALKEY_PORT'] ?? '',
      }
    : {};
  let results: MutantResult[];
  try {
    results = await deps.runStryker(cwd, options, ports);
  } catch (error) {
    log(`${name}: the run failed: ${(error as Error).message}`);
    return { pkg: plan.pkg, undetected: 0, failed: true };
  } finally {
    copyBack(join(cwd, REPORT_DIR), reports);
  }

  const summary = summarise(results);
  log(
    `${name}: ${String(summary.detected)} killed, ${String(summary.undetected.length)} undetected, ${String(summary.ignored)} with a reason, ${String(summary.invalid)} invalid (report: ${REPORT_DIR}/${name}/mutation.html)`,
  );
  const base = cwd.replaceAll('\\', '/');
  for (const mutant of summary.undetected) log(`  ${describeMutant(mutant, base)}`);
  return { pkg: plan.pkg, undetected: summary.undetected.length, failed: false };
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

  // RT-22: a mutant left alone has its reason written next to it.
  const unreasoned = packageReasonProblems(deps.root, KERNEL_PACKAGES);
  if (unreasoned.length > 0) {
    log('A "Stryker disable" comment needs its reason after a colon (docs/RULES.md RT-22):');
    for (const problem of unreasoned)
      log(`  ${problem.file}:${String(problem.line)} ${problem.text}`);
    return 2;
  }
  if (plans.length === 0) {
    log(`No kernel package source changed since ${args.base}: nothing to mutate.`);
    return 0;
  }

  const integration = new Set(
    plans.filter((plan) => hasIntegrationTests(deps.root, plan.pkg)).map((plan) => plan.pkg),
  );
  const env = mutationEnv(deps.env);
  if (integration.size > 0) {
    // The secondary has one SSH tunnel: the mutation containers' would replace the development one.
    if (await deps.devTunnelOpen()) {
      log(
        'The development containers are up through the SSH tunnel: run npm run infra:down first.',
      );
      return 2;
    }
  }

  // Each package with integration tests gets fresh containers: what one run leaves (a fail point
  // still on, a test lock of a stopped test, dropped files) never reaches the next (LESSONS §6).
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
  for (const outcome of outcomes) {
    const state = outcome.failed ? 'the run failed' : `${String(outcome.undetected)} undetected`;
    log(`  ${shortName(outcome.pkg)}: ${state}`);
  }
  if (outcomes.some((outcome) => outcome.failed)) return 2;
  return outcomes.some((outcome) => outcome.undetected > 0) ? 1 : 0;
}
