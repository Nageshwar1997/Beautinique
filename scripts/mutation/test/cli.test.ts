import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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
    results?: MutantResult[];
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
      return Promise.resolve(options.results ?? [mutant('Killed')]);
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

  it('refuses what cannot be run, with the usage', async () => {
    for (const argv of [
      [],
      ['--all', 'shared-money'],
      ['--changed', '--base'],
      ['--base', 'x', 'shared-money'],
      ['--fast'],
      ['shared-clock'],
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

  it('RT-22: a Stryker disable comment without its reason stops the run before it starts', async () => {
    const { deps, recorded } = setup({
      files: {
        'packages/shared/money/src/allocate.ts': '// Stryker disable next-line StringLiteral\n',
      },
    });
    expect(await main(['shared-money'], deps)).toBe(2);
    expect(recorded.out.join('\n')).toContain('packages/shared/money/src/allocate.ts:1');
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

describe('the mutation CLI: the changed lines (D-372)', () => {
  const DIFF = [
    '+++ b/packages/shared/money/src/allocate.ts',
    '@@ -1,0 +2,3 @@',
    '+++ b/docs/HANDOFF.md',
    '@@ -3 +3 @@',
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

  it('passes at once when no kernel source changed', async () => {
    const { deps, recorded } = setup({ diff: '+++ b/docs/HANDOFF.md\n@@ -3 +3 @@' });
    expect(await main(['--changed', '--base', 'origin/release'], deps)).toBe(0);
    expect(recorded.out).toEqual([
      'No kernel package source changed since origin/release: nothing to mutate.',
    ]);
    expect(recorded.stryker).toEqual([]);
  });
});
