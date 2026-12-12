import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { composeProject } from '../../foundation/src/infra.ts';
import {
  readTunnel,
  rememberedTunnels,
  tunnelStateFile,
} from '../../foundation/src/remote-infra.ts';

import { type CliDeps, main, parseArgs } from '../src/cli.ts';
import type { MutantResult } from '../src/stryker.ts';
import { fixtureRepo, write } from './utils/fixture.ts';

interface Recorded {
  out: string[];
  stryker: { cwd: string; options: Record<string, unknown>; env: Record<string, string> }[];
  infra: { args: string[]; project: string | undefined }[];
}

function mutant(status: string): MutantResult {
  return {
    fileName: 'src/allocate.ts',
    mutatorName: 'StringLiteral',
    replacement: '""',
    status,
    location: { start: { line: 3, column: 9 } },
  };
}

function setup(
  options: {
    files?: Record<string, string>;
    /** What Stryker gives back; a function of the run's folder for results with its paths. */
    results?: MutantResult[] | ((cwd: string) => MutantResult[]);
    diff?: string;
    untracked?: string[];
    infraStatus?: number;
    strykerFails?: boolean;
  } = {},
) {
  const { root, temp } = fixtureRepo({
    'packages/shared/money/src/allocate.ts': 'export const a = 1;\n',
    ...options.files,
  });
  const recorded: Recorded = { out: [], stryker: [], infra: [] };
  const deps: CliDeps = {
    root,
    env: { LOCALAPPDATA: temp },
    cpus: 8,
    log: (line) => {
      recorded.out.push(line);
    },
    git: (args) => {
      if (args[0] === 'ls-files' && args[1] === '-z') {
        return ['packages/shared/money/src/allocate.ts', 'package.json'].join('\0');
      }
      if (args[0] === 'ls-files') return (options.untracked ?? []).join('\n');
      if (args[0] === 'merge-base') return 'abc123\n';
      if (args[0] === 'diff') return options.diff ?? '';
      throw new Error(`unexpected git ${args.join(' ')}`);
    },
    infra: (args, env) => {
      recorded.infra.push({ args, project: env['COMPOSE_PROJECT_NAME'] });
      return options.infraStatus ?? 0;
    },
    runStryker: (cwd, strykerOptions, env) => {
      recorded.stryker.push({ cwd, options: strykerOptions, env: { ...env } });
      write(cwd, 'reports/mutation/mutation.json', '{}');
      if (options.strykerFails === true)
        return Promise.reject(new Error('No tests were executed.'));
      const results = options.results ?? [mutant('Killed')];
      return Promise.resolve(typeof results === 'function' ? results(cwd) : results);
    },
  };
  return { root, temp, deps, recorded };
}

describe('the mutation CLI: arguments', () => {
  it('reads packages, --all, --changed and --base', () => {
    expect(parseArgs(['shared-money'])).toEqual({
      mode: 'packages',
      names: ['shared-money'],
      base: 'origin/prerelease',
    });
    expect(parseArgs(['--all']).mode).toBe('all');
    expect(parseArgs(['--changed', '--base', 'origin/release'])).toMatchObject({
      mode: 'changed',
      base: 'origin/release',
    });
  });

  it('reads --timeouts with its reports folder, and the rest as filters of the timeouts', () => {
    expect(parseArgs(['--timeouts', 'run/reports', 'backend-mongo', 'src/a.ts:4'])).toEqual({
      mode: 'timeouts',
      names: ['backend-mongo', 'src/a.ts:4'],
      base: 'origin/prerelease',
      reports: 'run/reports',
    });
  });

  it('refuses what cannot be run, with the usage', async () => {
    for (const argv of [
      [],
      ['--all', 'shared-money'],
      ['--changed', '--base'],
      ['--base', 'x', 'shared-money'],
      ['--fast'],
      ['shared-clock'],
      ['--timeouts'],
      ['--timeouts', '--all'],
      ['--all', '--timeouts', 'run'],
      ['--changed', '--all'],
      ['--timeouts', 'run', '--base', 'origin/release'],
    ]) {
      const { deps, recorded } = setup();
      expect(await main(argv, deps)).toBe(2);
      expect(recorded.out.join('\n')).toContain('Usage: npm run mutation');
      expect(recorded.stryker).toEqual([]);
    }
  });
});

describe('the mutation CLI: a run (D-472)', () => {
  it('runs a unit-tested package in its copy, all cores but one, no containers, and passes', async () => {
    const { root, temp, deps, recorded } = setup();
    expect(await main(['shared-money'], deps)).toBe(0);
    const [run] = recorded.stryker;
    expect(run?.cwd).toBe(join(temp, 'bq-mutation', 'shared-money', 'packages/shared/money'));
    expect(run?.options).toMatchObject({
      mutate: ['src/allocate.ts'],
      concurrency: 7,
      incremental: false,
    });
    // Vitest's job summary is off: Stryker runs the tests once per mutant (2026-12-04).
    expect(run?.env).toEqual({ GITHUB_STEP_SUMMARY: '' });
    expect(recorded.infra).toEqual([]);
    // The copy has the repository's file, and the report came back into the repository.
    expect(existsSync(join(temp, 'bq-mutation', 'shared-money', 'package.json'))).toBe(false);
    expect(existsSync(join(root, 'reports/mutation/shared-money/mutation.json'))).toBe(true);
  });

  it("runs Stryker in the copy's real path, the one Vitest names the test files by (2026-12-07)", async () => {
    const { temp, deps, recorded } = setup({ results: [mutant('Survived')] });
    // LOCALAPPDATA as a packaged Windows app sees it: a new folder in it lives somewhere else.
    const real = join(temp, 'real-local');
    mkdirSync(real);
    symlinkSync(real, join(temp, 'local'), 'junction');
    expect(
      await main(['shared-money'], { ...deps, env: { LOCALAPPDATA: join(temp, 'local') } }),
    ).toBe(1);
    const cwd = join(real, 'bq-mutation', 'shared-money', 'packages/shared/money');
    expect(recorded.stryker[0]?.cwd).toBe(cwd);
    expect(recorded.out.join('\n')).toContain(
      `copy ${join(temp, 'local', 'bq-mutation', 'shared-money')}`,
    );
  });

  it('RT-22: a surviving or unreached mutant fails the run and is named', async () => {
    const { deps, recorded } = setup({
      results: [mutant('Killed'), mutant('Survived'), mutant('NoCoverage')],
    });
    expect(await main(['shared-money'], deps)).toBe(1);
    const out = recorded.out.join('\n');
    expect(out).toContain('shared-money: 1 killed, 2 undetected');
    expect(out).toContain('src/allocate.ts:3:9 StringLiteral (Survived) -> ""');
  });

  it('D-472: every run is fresh, so --force is no flag', async () => {
    const { deps, recorded } = setup();
    expect(await main(['shared-money', '--force'], deps)).toBe(2);
    expect(recorded.out[0]).toContain('Unknown flag: --force.');
  });

  it('starts the mutation containers for integration tests, two at a time, and stops them after', async () => {
    const { deps, recorded } = setup({
      files: {
        'packages/backend/mongo/src/lease.ts': 'export const l = 1;\n',
        'packages/backend/mongo/test/lease.int.test.ts': '',
      },
    });
    expect(await main(['backend-mongo'], deps)).toBe(0);
    expect(recorded.infra).toEqual([
      {
        args: ['scripts/foundation/bin/infra.ts', 'up', 'backend'],
        project: 'beautinique-mutation',
      },
      { args: ['scripts/foundation/bin/infra.ts', 'down'], project: 'beautinique-mutation' },
    ]);
    expect(recorded.stryker[0]?.options).toMatchObject({ concurrency: 2, disableBail: true });
    expect(recorded.stryker[0]?.env).toEqual({
      GITHUB_STEP_SUMMARY: '',
      BQ_MONGO_PORT: '27018',
      BQ_VALKEY_PORT: '6380',
    });
  });

  it('runs beside the development containers, and never replaces or removes their SSH tunnel record (2026-12-01)', async () => {
    const { temp, deps } = setup({
      files: { 'packages/backend/mongo/test/lease.int.test.ts': '' },
    });
    // `infra:up -- backend` of the development project is up on the secondary, its tunnel remembered.
    const dir = join(temp, 'bq-infra');
    mkdirSync(dir);
    const devFile = tunnelStateFile(composeProject(deps.env), dir);
    const dev = { pid: 4242, ports: [6379, 27017] };
    writeFileSync(devFile, JSON.stringify(dev));
    // The infra CLI's own bookkeeping, as bin/infra.ts does it: `up` remembers the tunnel of the
    // project it is called with, `down` closes it and forgets it.
    const files: string[] = [];
    deps.infra = (args, env) => {
      const file = tunnelStateFile(composeProject(env), dir);
      files.push(file);
      if (args[1] === 'up')
        writeFileSync(file, JSON.stringify({ pid: 5151, ports: [6380, 27018] }));
      else rmSync(file, { force: true });
      return 0;
    };

    expect(await main(['backend-mongo'], deps)).toBe(0);
    const mutationFile = tunnelStateFile('beautinique-mutation', dir);
    expect(files).toEqual([mutationFile, mutationFile]);
    expect(readTunnel(devFile)).toEqual(dev);
    expect(rememberedTunnels(dir).map((remembered) => remembered.project)).toEqual(['beautinique']);
  });

  it('stops when the containers do not start, and stops them', async () => {
    const files = { 'packages/backend/mongo/test/lease.int.test.ts': '' };
    const broken = setup({ files, infraStatus: 1 });
    expect(await main(['backend-mongo'], broken.deps)).toBe(2);
    expect(broken.recorded.infra.map((call) => call.args[1])).toEqual(['up', 'down']);
    expect(broken.recorded.stryker).toEqual([]);
  });

  it('a run that breaks fails with 2, still brings its report back and stops the containers', async () => {
    const { root, deps, recorded } = setup({
      files: { 'packages/backend/mongo/test/lease.int.test.ts': '' },
      strykerFails: true,
    });
    expect(await main(['backend-mongo'], deps)).toBe(2);
    expect(recorded.out.join('\n')).toContain(
      'backend-mongo: the run failed: No tests were executed.',
    );
    expect(existsSync(join(root, 'reports/mutation/backend-mongo/mutation.json'))).toBe(true);
    expect(recorded.infra.at(-1)?.args[1]).toBe('down');
  });

  it('RT-22: a Stryker disable comment in a kernel package, even with its reason, stops the run before it starts', async () => {
    const { deps, recorded } = setup({
      files: {
        'packages/shared/money/src/allocate.ts':
          '// Stryker disable next-line StringLiteral: the message is only read by people\n',
      },
    });
    expect(await main(['shared-money'], deps)).toBe(2);
    const out = recorded.out.join('\n');
    expect(out).toContain('A kernel package has no "Stryker disable" comment');
    expect(out).toContain('packages/shared/money/src/allocate.ts:1');
    expect(recorded.stryker).toEqual([]);
  });

  it('gives each package with integration tests fresh containers', async () => {
    const { deps, recorded } = setup({
      files: {
        'packages/backend/mongo/test/lease.int.test.ts': '',
        'packages/backend/events/test/outbox.int.test.ts': '',
      },
    });
    expect(await main(['backend-mongo', 'shared-money', 'backend-events'], deps)).toBe(0);
    expect(recorded.infra.map((call) => call.args[1])).toEqual(['up', 'down', 'up', 'down']);
    expect(recorded.stryker).toHaveLength(3);
  });

  it('--all runs every kernel package, one after another', async () => {
    const { deps, recorded } = setup();
    expect(await main(['--all'], deps)).toBe(0);
    expect(
      recorded.stryker.map((run) => run.cwd.split(/[\\/]bq-mutation[\\/]/)[1]?.split(/[\\/]/)[0]),
    ).toEqual([
      'shared-money',
      'shared-contracts',
      'backend-config',
      'backend-logger',
      'backend-server-kit',
      'backend-mongo',
      'backend-events',
      'backend-crypto',
    ]);
  });
});

describe('the mutation CLI: a rerun of timeouts (D-472)', () => {
  // A full run's reports folder: a timeout and a killed one in allocate.ts, as Stryker writes them.
  const report = (mutants: Record<string, unknown>[]) =>
    JSON.stringify({ files: { 'src/allocate.ts': { mutants } } });
  const TIMEOUT = {
    mutatorName: 'ConditionalExpression',
    replacement: 'true',
    status: 'Timeout',
    location: { start: { line: 3, column: 9 }, end: { line: 3, column: 20 } },
    coveredBy: ['1', '2'],
  };
  const KILLED = { ...TIMEOUT, replacement: 'false', status: 'Killed' };
  const REPORTS = { 'run/reports/shared-money/mutation.json': report([TIMEOUT, KILLED]) };
  // What the rerun gives back for that place: its status, by the copy's own path.
  const rerun =
    (status: string, change: Partial<MutantResult> = {}) =>
    (cwd: string): MutantResult[] => [
      {
        fileName: join(cwd, 'src/allocate.ts'),
        mutatorName: 'ConditionalExpression',
        replacement: 'true',
        status,
        location: { start: { line: 3, column: 9 } },
        ...change,
      },
    ];

  it('mutates only the timed-out places, 60 s each, one at a time, with the places ignorer', async () => {
    const { root, deps, recorded } = setup({
      // A rerun before this one: its reports go, the place's come back.
      files: { ...REPORTS, 'reports/mutation-rerun/shared-money/old/mutation.json': '{}' },
      results: rerun('Killed'),
    });
    expect(await main(['--timeouts', 'run/reports'], deps)).toBe(0);
    const [run] = recorded.stryker;
    expect(run?.options).toMatchObject({
      mutate: ['src/allocate.ts:3:8-3:19'],
      concurrency: 1,
      timeoutMS: 60_000,
      disableBail: false,
      ignorers: ['beautinique-places'],
    });
    const plugins = run?.options['plugins'] as string[];
    expect(plugins[0]).toBe('@stryker-mutator/vitest-runner');
    expect(plugins[1]?.replaceAll('\\', '/')).toMatch(
      /\/bq-mutation\/shared-money\/scripts\/mutation\/src\/places-ignorer\.ts$/,
    );
    expect(JSON.parse(run?.env['BQ_MUTATION_PLACES'] ?? '')).toEqual([
      { start: { line: 3, column: 8 }, end: { line: 3, column: 19 } },
    ]);
    expect(run?.env['GITHUB_STEP_SUMMARY']).toBe('');
    // Each place's report has a folder of its own: the full run's stays as it was.
    const rerunReports = join(root, 'reports/mutation-rerun/shared-money');
    expect(existsSync(join(rerunReports, 'src-allocate.ts-3-8-3-19/mutation.json'))).toBe(true);
    expect(existsSync(join(rerunReports, 'old'))).toBe(false);
    expect(existsSync(join(root, 'reports/mutation/shared-money'))).toBe(false);
    const out = recorded.out.join('\n');
    expect(out).toContain('1 timed-out mutant(s) again, 60 s each, one at a time');
    expect(out).toContain(
      'shared-money src/allocate.ts:3:8-3:19: of 1 timeouts, 1 killed, 0 undetected, 0 timed out again, 0 not found (report: reports/mutation-rerun/shared-money/src-allocate.ts-3-8-3-19/mutation.html)',
    );
    expect(out).toContain(
      'All 1 place(s): 1 killed, 0 undetected, 0 timed out again, 0 not found.',
    );
    expect(out).toContain(
      'packages/shared/money/src/allocate.ts:3:9 ConditionalExpression -> true: Killed',
    );
  });

  it('a timeout that survives the rerun, or a mutant beside it, fails the run with 1', async () => {
    const survived = setup({ files: REPORTS, results: rerun('Survived') });
    expect(await main(['--timeouts', 'run/reports'], survived.deps)).toBe(1);
    expect(survived.recorded.out.join('\n')).toContain('0 killed, 1 undetected');

    const beside = setup({
      files: REPORTS,
      results: (cwd) => [
        ...rerun('Timeout')(cwd),
        ...rerun('Survived', { replacement: 'false' })(cwd),
      ],
    });
    expect(await main(['--timeouts', 'run/reports'], beside.deps)).toBe(1);
    const out = beside.recorded.out.join('\n');
    expect(out).toContain('1 timed out again');
    expect(out).toContain('Timeout again at 60 s');
    expect(out).toContain(
      'beside them: src/allocate.ts:3:9 ConditionalExpression (Survived) -> false',
    );
  });

  it('a timeout whose code changed since the full run is not found, and fails the run with 2', async () => {
    const { deps, recorded } = setup({
      files: REPORTS,
      results: rerun('Killed', { location: { start: { line: 4, column: 9 } } }),
    });
    expect(await main(['--timeouts', 'run/reports'], deps)).toBe(2);
    const out = recorded.out.join('\n');
    expect(out).toContain('NotFound (its code changed since the full run)');
    expect(out).toContain(
      'shared-money src/allocate.ts:3:8-3:19: 0 killed, 0 undetected, 0 timed out again, 1 not found (code changed since the full run)',
    );
  });

  it('runs each place alone, in fresh containers for integration tests, still one at a time', async () => {
    const LINE_7 = {
      ...TIMEOUT,
      location: { start: { line: 7, column: 3 }, end: { line: 9, column: 4 } },
    };
    const { deps, recorded } = setup({
      files: {
        'packages/backend/mongo/test/lease.int.test.ts': '',
        // Two mutators at one place, and a place of its own.
        'run/reports/backend-mongo/mutation.json': report([
          TIMEOUT,
          { ...TIMEOUT, replacement: 'false' },
          LINE_7,
        ]),
        ...REPORTS,
      },
      results: [],
    });
    // Only the timeouts the filters name: the package's own.
    expect(await main(['--timeouts', 'run/reports', 'backend-mongo'], deps)).toBe(2);
    expect(recorded.stryker.map((run) => run.options['mutate'])).toEqual([
      ['src/allocate.ts:3:8-3:19'],
      ['src/allocate.ts:7:2-9:3'],
    ]);
    expect(
      recorded.stryker.map((run) => JSON.parse(run.env['BQ_MUTATION_PLACES'] ?? '') as unknown),
    ).toEqual([
      [
        { start: { line: 3, column: 8 }, end: { line: 3, column: 19 } },
        { start: { line: 3, column: 8 }, end: { line: 3, column: 19 } },
      ],
      [{ start: { line: 7, column: 2 }, end: { line: 9, column: 3 } }],
    ]);
    expect(recorded.stryker[0]?.cwd).toContain('backend-mongo');
    expect(recorded.stryker[0]?.options).toMatchObject({ concurrency: 1, disableBail: true });
    expect(recorded.stryker[1]?.env).toMatchObject({ BQ_MONGO_PORT: '27018' });
    // Each place its own containers: what one leaves behind never reaches the next.
    expect(recorded.infra.map((call) => call.args[1])).toEqual(['up', 'down', 'up', 'down']);
    expect(recorded.out.join('\n')).toContain(
      'All 2 place(s): 0 killed, 0 undetected, 0 timed out again, 3 not found.',
    );
  });

  it('runs nothing when the reports have no timeout', async () => {
    const { deps, recorded } = setup({
      files: { 'run/reports/shared-money/mutation.json': report([KILLED]) },
    });
    expect(await main(['--timeouts', 'run/reports'], deps)).toBe(0);
    expect(recorded.out).toEqual([
      'No timed-out mutant in the reports at run/reports: nothing to run again.',
    ]);
    expect(recorded.stryker).toEqual([]);
  });

  it('refuses a folder with no report, a broken report, and a filter that names no timeout', async () => {
    for (const [files, argv, text] of [
      [{}, ['--timeouts', 'run/none'], 'No package report (<package>/mutation.json) in'],
      [
        { 'run/reports/shared-money/mutation.json': '{ broken' },
        ['--timeouts', 'run/reports'],
        'is not a Stryker JSON report',
      ],
      [
        REPORTS,
        ['--timeouts', 'run/reports', 'packages/shared/money/src/allocate.ts:9'],
        'No timeout of those reports is at: packages/shared/money/src/allocate.ts:9.',
      ],
    ] as const) {
      const { deps, recorded } = setup({ files });
      expect(await main(argv, deps)).toBe(2);
      expect(recorded.out.join('\n')).toContain(text);
      expect(recorded.stryker).toEqual([]);
    }
  });
});

describe('the mutation CLI: the changed lines (D-372)', () => {
  const DIFF = [
    '+++ b/packages/shared/money/src/allocate.ts',
    '@@ -1,0 +2,3 @@',
    '+a',
    '+b',
    '+c',
    '+++ b/docs/HANDOFF.md',
    '@@ -3 +3 @@',
    '-old',
    '+new',
  ].join('\n');

  it('mutates only the changed lines, with no incremental file', async () => {
    const { deps, recorded } = setup({
      diff: DIFF,
      untracked: ['packages/shared/money/src/new.ts'],
    });
    expect(await main(['--changed'], deps)).toBe(0);
    expect(recorded.stryker).toHaveLength(1);
    expect(recorded.stryker[0]?.options).toMatchObject({
      mutate: ['src/new.ts', 'src/allocate.ts:2-4'],
      incremental: false,
    });
  });

  it('RT-21 b: mutates the changed lines of a critical place, and nothing of its other files (QA S3-04)', async () => {
    const diff = [
      'diff --git a/backend/identity/src/grants.ts b/backend/identity/src/grants.ts',
      '--- a/backend/identity/src/grants.ts',
      '+++ b/backend/identity/src/grants.ts',
      '@@ -150 +150,2 @@',
      '-old',
      '+new',
      '+new',
      'diff --git a/backend/identity/src/sign-in.ts b/backend/identity/src/sign-in.ts',
      '--- a/backend/identity/src/sign-in.ts',
      '+++ b/backend/identity/src/sign-in.ts',
      '@@ -9 +9 @@',
      '-old',
      '+new',
    ].join('\n');
    const { deps, recorded } = setup({ diff, untracked: [] });
    expect(await main(['--changed'], deps)).toBe(0);
    expect(recorded.stryker).toHaveLength(1);
    expect(recorded.stryker[0]?.options).toMatchObject({ mutate: ['src/grants.ts:150-151'] });
  });

  it('RT-22: a timeout, an error outside a test, a compile error or a mutant left out fails a run of changed lines, each named', async () => {
    const statuses = ['Killed', 'Timeout', 'RuntimeError', 'CompileError', 'Ignored'];
    const { deps, recorded } = setup({ diff: DIFF, results: statuses.map(mutant) });
    expect(await main(['--changed'], deps)).toBe(1);
    const out = recorded.out.join('\n');
    expect(out).toContain(
      'shared-money: 1 killed, 0 undetected, 1 timed out, 1 left out, 2 invalid',
    );
    for (const status of statuses.slice(1)) {
      expect(out).toContain(`src/allocate.ts:3:9 StringLiteral (${status}) -> ""`);
    }
    expect(out).toContain('shared-money: 0 undetected, 4 not killed cleanly');
  });

  it('RT-22: a run of changed lines whose mutants are all killed passes', async () => {
    const { deps } = setup({ diff: DIFF, results: [mutant('Killed'), mutant('Killed')] });
    expect(await main(['--changed'], deps)).toBe(0);
  });

  it('D-472: a run of a whole package counts its timeouts and the rest, and fails only on an undetected one', async () => {
    const { deps, recorded } = setup({
      results: [mutant('Killed'), mutant('Timeout'), mutant('Ignored')],
    });
    expect(await main(['shared-money'], deps)).toBe(0);
    expect(recorded.out.join('\n')).toContain(
      'shared-money: 1 killed, 0 undetected, 1 timed out, 1 left out, 0 invalid',
    );
  });

  it('passes at once when no kernel source changed', async () => {
    const { deps, recorded } = setup({ diff: '+++ b/docs/HANDOFF.md\n@@ -3 +3 @@' });
    expect(await main(['--changed', '--base', 'origin/release'], deps)).toBe(0);
    expect(recorded.out).toEqual([
      'No source of a kernel package or a critical place changed since origin/release: nothing to mutate.',
    ]);
    expect(recorded.stryker).toEqual([]);
  });
});
