import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { CliError } from './cli-error.ts';
import type { Exec } from './exec.ts';
import type { Logger } from './logger.ts';
import { packedPathProblems, packedPaths } from './pack.ts';
import { packageProblems, type Problem } from './rules.ts';
import { readJson } from './utils/read-json.ts';
import { buildOrder, discoverPackages, resolvePackage, type PackageInfo } from './workspace.ts';

export interface VerifyOptions {
  root: string;
  names: string[];
  log: Logger;
  exec: Exec;
  /**
   * `verify --ci`: the CI test job, whose static job already ran typecheck and lint on every
   * workspace, so they are left out here (D-501). Only inside GitHub Actions.
   */
  ci?: boolean;
  /** The check at the end of `create`: the new README's "Visibility" is still to be written. */
  isNew?: boolean;
  env?: Record<string, string | undefined>;
}

function repositoryUrl(root: string): string {
  const manifest = readJson(join(root, 'package.json')) as { repository?: { url?: string } };
  return manifest.repository?.url ?? '';
}

// Every file `exports` points at must exist after the build, and the types too.
function exportProblems(pkg: PackageInfo): Problem[] {
  const problems: Problem[] = [];
  const walk = (value: unknown): string[] =>
    typeof value === 'string'
      ? [value]
      : typeof value === 'object' && value !== null
        ? Object.values(value).flatMap(walk)
        : [];
  for (const target of walk(pkg.manifest.exports)) {
    if (target.startsWith('./') && !existsSync(join(pkg.dir, target))) {
      problems.push({
        package: pkg.name,
        rule: 'exports',
        message: `exports points at ${target}, which does not exist after the build`,
      });
    }
  }
  return problems;
}

// `verify`: everything `publish` checks, without publishing. Dependencies are built first (by
// Turborepo), so it also works on a fresh clone and on CI.
export function verify({
  root,
  names,
  log,
  exec,
  ci = false,
  isNew = false,
  env = {},
}: VerifyOptions): number {
  if (ci && env.GITHUB_ACTIONS !== 'true') {
    throw new CliError(
      'VERIFY_CI_OUTSIDE_ACTIONS',
      'verify --ci runs only inside GitHub Actions, after its static job.',
      'From a laptop, run verify without --ci.',
    );
  }
  const all = discoverPackages(root);
  if (all.length === 0) {
    log.info('No packages to verify yet.');
    return 0;
  }
  const selected = names.length > 0 ? names.map((name) => resolvePackage(all, name)) : all;
  buildOrder(all, selected);

  const context = { repositoryUrl: repositoryUrl(root), all, isNew };
  const problems = selected.flatMap((pkg) => packageProblems(pkg, context));

  // Build, typecheck, lint and tests of the chosen packages and what they need. The checks run side
  // by side; the tests one package at a time, since the integration tests of several packages at
  // once share one MongoDB, and on a slow disk their index builds push a majority write past its
  // 2 s (docs/LESSONS.md §5). In the CI `npm test` runs first, so these tests come from its cache.
  const filters =
    names.length > 0
      ? selected.map((pkg) => `--filter=${pkg.name}...`)
      : ['--filter=./packages/*/*'];
  const runs = [
    ci
      ? { tasks: ['build'], what: 'Build' }
      : { tasks: ['build', 'typecheck', 'lint'], what: 'Build, typecheck or lint' },
    { tasks: ['test', '--concurrency=1'], what: 'Tests' },
  ];
  for (const { tasks, what } of runs) {
    const turbo = exec('turbo', ['run', ...tasks, ...filters], { cwd: root, inherit: true });
    if (turbo.status !== 0) {
      throw new CliError(
        'VERIFY_CHECKS_FAILED',
        `${what} failed (turbo exit code ${String(turbo.status)}).`,
        'Read the output above, fix what it names, then run verify again.',
      );
    }
  }

  for (const pkg of selected) {
    problems.push(...exportProblems(pkg));
    const packed = packedPaths(pkg, exec);
    if (packed.error !== undefined) {
      problems.push({ package: pkg.name, rule: 'pack', message: packed.error });
    } else {
      problems.push(...packedPathProblems(pkg, packed.paths));
    }
  }

  if (problems.length > 0) {
    const lines = problems.map((p) => `  ${p.package} [${p.rule}] ${p.message}`);
    throw new CliError(
      'VERIFY_FAILED',
      `${String(problems.length)} problem(s):\n${lines.join('\n')}`,
      'Fix each problem above (the rule is in brackets: docs/RULES.md or docs/tasks/28-packages/TASK.md), then run verify again.',
    );
  }
  log.info(
    `Verified ${String(selected.length)} package(s): ${selected.map((p) => p.name).join(', ')}`,
  );
  return 0;
}

// Used by `create` and the tests: the static rules alone, with no build and no npm.
export function staticProblems(root: string, names: string[] = []): Problem[] {
  const all = discoverPackages(root);
  const selected = names.length > 0 ? names.map((name) => resolvePackage(all, name)) : all;
  const context = { repositoryUrl: repositoryUrl(root), all };
  return selected.flatMap((pkg) => packageProblems(pkg, context));
}
