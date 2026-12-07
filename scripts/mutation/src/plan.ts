import { findKernelPackage, KERNEL_PACKAGES, shortName } from './kernel.ts';

// The plan job of the full run (mutation-full.yml, D-472): the kernel packages to run, a job each,
// side by side, and the one commit every job tests. A run of prerelease first checks that release
// has nothing prerelease lacks: a hotfix merged into release before its back-merge (CLAUDE.md git
// flow) leaves prerelease testing code the next release never takes (docs/LESSONS.md §6).

/** The branch the scheduled run tests: release's changes must already be in it. */
export const DEVELOPMENT_BRANCH = 'prerelease';
/** Release's tip in the plan job's checkout, which has the whole history. */
export const RELEASE_REF = 'origin/release';
/** The files of a back-merge gap shown in the log; the count says how many more. */
export const SHOWN_FILES = 20;

export class PlanError extends Error {}

/**
 * The kernel packages the `packages` input names (short or full names, spaces or commas between
 * them), by short name, once each, in the input's order. An empty input names every one.
 */
export function packagesOf(input: string): string[] {
  const names = input.split(/[\s,]+/).filter(Boolean);
  if (names.length === 0) return KERNEL_PACKAGES.map(shortName);
  const picked = new Set<string>();
  for (const name of names) {
    if (name.startsWith('-')) {
      throw new PlanError(`The packages input takes kernel package names, not flags: ${name}.`);
    }
    const pkg = findKernelPackage(name);
    if (pkg === undefined) {
      const known = KERNEL_PACKAGES.map(shortName).join(', ');
      throw new PlanError(`${name} is not a kernel package (${known}).`);
    }
    picked.add(shortName(pkg));
  }
  return [...picked];
}

/** The files release changed since it parted from HEAD: empty once every hotfix is back-merged. */
export function backMergeGap(git: (args: string[]) => string): string[] {
  // Three dots: release's side only. A release merge of prerelease adds nothing prerelease lacks,
  // so it needs no back-merge for this check; a hotfix or a conflict fixed on release does.
  return git(['diff', '--name-only', `HEAD...${RELEASE_REF}`])
    .split(/\r?\n/)
    .filter(Boolean);
}

export interface PlanDeps {
  env: NodeJS.ProcessEnv;
  /** git's output in the repository; throws when git fails. */
  git: (args: string[]) => string;
  log: (line: string) => void;
  /** Appends to the step's outputs (`$GITHUB_OUTPUT`). */
  output: (text: string) => void;
}

/** Exit 0 with the outputs `packages` (a JSON list) and `sha`; 2 when the run cannot be made. */
export function main(deps: PlanDeps): number {
  const { git, log } = deps;
  let packages: string[];
  try {
    packages = packagesOf(deps.env['PACKAGES'] ?? '');
  } catch (error) {
    if (!(error instanceof PlanError)) throw error;
    log(`::error::${error.message}`);
    return 2;
  }

  const branch = git(['branch', '--show-current']).trim();
  if (branch === DEVELOPMENT_BRANCH) {
    const gap = backMergeGap(git);
    if (gap.length > 0) {
      log(
        `::error::release has changes that ${DEVELOPMENT_BRANCH} lacks (${String(gap.length)} file(s)): a hotfix without its back-merge. Merge release into ${DEVELOPMENT_BRANCH} (a pull request from release), then run this workflow again.`,
      );
      for (const file of gap.slice(0, SHOWN_FILES)) log(`  ${file}`);
      if (gap.length > SHOWN_FILES) log(`  and ${String(gap.length - SHOWN_FILES)} more`);
      return 2;
    }
  }

  const sha = git(['rev-parse', 'HEAD']).trim();
  deps.output(`packages=${JSON.stringify(packages)}\nsha=${sha}\n`);
  log(`${branch || 'HEAD'} at ${sha}: ${packages.join(', ')}, a job each.`);
  return 0;
}
