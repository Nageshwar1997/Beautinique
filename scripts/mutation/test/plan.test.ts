import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { KERNEL_PACKAGES, shortName } from '../src/kernel.ts';
import {
  backMergeGap,
  DEVELOPMENT_BRANCH,
  main,
  packagesOf,
  PlanError,
  RELEASE_REF,
  SHOWN_FILES,
  type PlanDeps,
} from '../src/plan.ts';

const ALL = KERNEL_PACKAGES.map(shortName);
const SHA = 'a'.repeat(40);

interface Fake {
  deps: PlanDeps;
  lines: string[];
  outputs: string[];
  calls: string[][];
}

// A plan run with a made-up git: the branch it is on and the files of its back-merge gap.
function fake(env: Record<string, string>, branch: string, gap: string[] = []): Fake {
  const lines: string[] = [];
  const outputs: string[] = [];
  const calls: string[][] = [];
  const deps: PlanDeps = {
    env,
    git: (args) => {
      calls.push(args);
      if (args[0] === 'branch') return `${branch}\n`;
      if (args[0] === 'diff') return gap.map((file) => `${file}\n`).join('');
      if (args[0] === 'rev-parse') return `${SHA}\n`;
      throw new Error(`unexpected git ${args.join(' ')}`);
    },
    log: (line) => lines.push(line),
    output: (text) => outputs.push(text),
  };
  return { deps, lines, outputs, calls };
}

describe("the full run's packages input (mutation-full.yml, D-472)", () => {
  it('names every kernel package when empty, or only spaces and commas', () => {
    expect(packagesOf('')).toEqual(ALL);
    expect(packagesOf(' ,  , ')).toEqual(ALL);
    expect(ALL.length).toBeGreaterThan(1);
  });

  it('takes short and full names between spaces or commas, once each, in their order', () => {
    expect(
      packagesOf(
        'backend-crypto, @beautinique/shared-money  backend-crypto,@beautinique/backend-crypto',
      ),
    ).toEqual(['backend-crypto', 'shared-money']);
  });

  it('stops at a flag or a name that is not a kernel package, and names the known ones', () => {
    expect(() => packagesOf('shared-money --all')).toThrow(
      new PlanError('The packages input takes kernel package names, not flags: --all.'),
    );
    expect(() => packagesOf('-x')).toThrow(PlanError);
    expect(() => packagesOf('shared-money shared-clock')).toThrow(
      new PlanError(`shared-clock is not a kernel package (${ALL.join(', ')}).`),
    );
  });
});

describe('the plan job (D-472)', () => {
  it('outputs the packages as JSON and the commit, so every job tests the same one', () => {
    const run = fake({ PACKAGES: 'shared-money backend-mongo' }, 'feat/x');
    expect(main(run.deps)).toBe(0);
    expect(run.outputs).toEqual([`packages=["shared-money","backend-mongo"]\nsha=${SHA}\n`]);
    expect(run.lines).toEqual([`feat/x at ${SHA}: shared-money, backend-mongo, a job each.`]);
  });

  it('every kernel package with no input; a detached checkout says HEAD', () => {
    const run = fake({}, '');
    expect(main(run.deps)).toBe(0);
    expect(run.outputs).toEqual([`packages=${JSON.stringify(ALL)}\nsha=${SHA}\n`]);
    expect(run.lines[0]).toMatch(/^HEAD at /);
  });

  it('a bad input stops the run before git, with an error for the run page', () => {
    const run = fake({ PACKAGES: '--all' }, DEVELOPMENT_BRANCH);
    expect(main(run.deps)).toBe(2);
    expect(run.calls).toEqual([]);
    expect(run.outputs).toEqual([]);
    expect(run.lines).toEqual([
      '::error::The packages input takes kernel package names, not flags: --all.',
    ]);
  });

  it('on prerelease, checks release for a hotfix without its back-merge', () => {
    const run = fake({}, DEVELOPMENT_BRANCH);
    expect(main(run.deps)).toBe(0);
    expect(run.calls).toContainEqual(['diff', '--name-only', `HEAD...${RELEASE_REF}`]);
    expect(run.outputs).toHaveLength(1);
  });

  it('on any other branch, never asks git about release', () => {
    for (const branch of ['release', 'hotfix/x', '']) {
      const run = fake({}, branch, ['packages/backend/mongo/src/release.ts']);
      expect(main(run.deps)).toBe(0);
      expect(run.calls.some((args) => args[0] === 'diff')).toBe(false);
    }
  });

  it('a back-merge gap stops the run with the files, at most twenty, and no outputs', () => {
    const few = fake({}, DEVELOPMENT_BRANCH, ['configs/vitest/workspace.ts', 'docs/LESSONS.md']);
    expect(main(few.deps)).toBe(2);
    expect(few.outputs).toEqual([]);
    expect(few.lines).toEqual([
      '::error::release has changes that prerelease lacks (2 file(s)): a hotfix without its back-merge. Merge release into prerelease (a pull request from release), then run this workflow again.',
      '  configs/vitest/workspace.ts',
      '  docs/LESSONS.md',
    ]);

    const files = Array.from({ length: SHOWN_FILES + 3 }, (_, i) => `docs/f${String(i)}.md`);
    const many = fake({}, DEVELOPMENT_BRANCH, files);
    expect(main(many.deps)).toBe(2);
    expect(many.lines).toHaveLength(1 + SHOWN_FILES + 1);
    expect(many.lines.at(-2)).toBe(`  docs/f${String(SHOWN_FILES - 1)}.md`);
    expect(many.lines.at(-1)).toBe('  and 3 more');

    const exact = fake({}, DEVELOPMENT_BRANCH, files.slice(0, SHOWN_FILES));
    expect(main(exact.deps)).toBe(2);
    expect(exact.lines).toHaveLength(1 + SHOWN_FILES);
  });

  it('an error that is not about the input is not swallowed', () => {
    const run = fake({}, DEVELOPMENT_BRANCH);
    const broken: PlanDeps = {
      ...run.deps,
      env: {
        get PACKAGES(): string {
          throw new Error('env');
        },
      },
    };
    expect(() => main(broken)).toThrow('env');
  });
});

// Real git in a temporary repository: a dozen git processes, slow on Windows under a full run.
describe('the back-merge gap against real git (CLAUDE.md git flow)', { timeout: 60_000 }, () => {
  const temps: string[] = [];
  afterEach(() => {
    for (const temp of temps.splice(0)) rmSync(temp, { recursive: true, force: true });
  });

  function repo() {
    const root = mkdtempSync(join(tmpdir(), 'bq-mutation-plan-'));
    temps.push(root);
    const git = (args: string[]): string => {
      const result = spawnSync(
        'git',
        [
          '-c',
          'user.name=test',
          '-c',
          'user.email=test@example.invalid',
          '-c',
          'commit.gpgsign=false',
          '-c',
          'core.hooksPath=/dev/null',
          ...args,
        ],
        { cwd: root, encoding: 'utf8' },
      );
      if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
      return result.stdout;
    };
    const commit = (file: string, text: string): void => {
      writeFileSync(join(root, file), text);
      git(['add', file]);
      git(['commit', '-q', '-m', file]);
    };
    // release's tip as the plan job's checkout has it: a remote-tracking ref.
    const fetchRelease = (): void => {
      git(['update-ref', 'refs/remotes/origin/release', 'release']);
    };
    git(['init', '-q', '-b', DEVELOPMENT_BRANCH]);
    commit('a.ts', 'a\n');
    git(['branch', 'release']);
    return { git, commit, fetchRelease };
  }

  it('a release merge of prerelease needs no back-merge; a hotfix does, until it is merged back', () => {
    const { git, commit, fetchRelease } = repo();
    commit('b.ts', 'b\n');
    // The release pull request: prerelease merged into release, nothing else.
    git(['switch', '-q', 'release']);
    git(['merge', '-q', '--no-ff', '-m', 'release', DEVELOPMENT_BRANCH]);
    git(['switch', '-q', DEVELOPMENT_BRANCH]);
    commit('c.ts', 'c\n');
    fetchRelease();
    expect(backMergeGap(git)).toEqual([]);

    // A hotfix pull request into release.
    git(['switch', '-q', 'release']);
    commit('fix.ts', 'fix\n');
    git(['switch', '-q', DEVELOPMENT_BRANCH]);
    fetchRelease();
    expect(backMergeGap(git)).toEqual(['fix.ts']);

    // The back-merge: release into prerelease.
    git(['merge', '-q', '--no-ff', '-m', 'back-merge', 'release']);
    expect(backMergeGap(git)).toEqual([]);
  });
});
