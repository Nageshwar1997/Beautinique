import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, test } from 'vitest';

import { ROOT } from '../src/constants/paths.ts';
import {
  BACKUP_DIR,
  backupIgnoreProblems,
  backupProblems,
  CLAUDE_SETTINGS,
  type ClaudeSettings,
  claudeSettingsProblems,
  oldCodeProblems,
  ownPackageLockProblems,
  rangeFloor,
  REQUIRED_DENY,
  type RootManifest,
  versionPinProblems,
  workspacePrivacyProblems,
} from '../src/root-checks.ts';
import { trackedFiles } from '../src/utils/git.ts';
import { readJson } from '../src/utils/read-json.ts';

// The git and old-code checks start git: seconds when the whole suite runs, not 5 s.
describe('backups (D-013)', { timeout: 60_000 }, () => {
  test('AC-FOUNDATION-8: git ignores the backup folder, and no backup file is tracked', () => {
    assert.equal(BACKUP_DIR, 'backups');
    assert.deepEqual(backupIgnoreProblems(ROOT), []);
    assert.deepEqual(backupProblems(trackedFiles(ROOT)), []);
  });

  test('AC-FOUNDATION-8: a backup file in git, or a .gitignore that lets the folder through, is caught', () => {
    assert.deepEqual(
      backupProblems([
        'backups/2026-11-23/manifest.json',
        'docs/backups.md',
        'scripts/backups/x.ts',
      ]),
      ['backups/2026-11-23/manifest.json: backup files never go into git'],
    );
    const repo = mkdtempSync(join(tmpdir(), 'bq-backup-git-'));
    try {
      assert.equal(spawnSync('git', ['init', '--quiet'], { cwd: repo }).status, 0);
      writeFileSync(join(repo, '.gitignore'), 'node_modules/\n');
      assert.deepEqual(backupIgnoreProblems(repo), ['backups/: git must ignore the whole folder']);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});

describe('old code', { timeout: 60_000 }, () => {
  test('AC-FOUNDATION-11: the repository tracks no *-old folder', () => {
    const tracked = trackedFiles(ROOT);
    assert.ok(tracked.includes('package.json'), 'git ls-files must list the repository');
    assert.deepEqual(oldCodeProblems(tracked), []);
  });

  test('AC-FOUNDATION-11: an old folder in git is caught, a name that only contains "-old" is not', () => {
    assert.deepEqual(
      oldCodeProblems([
        'backend-old/identity/src/index.ts',
        'packages-old/shared/ids/package.json',
        'backend-old/core/package.json',
        'docs/how-old-orders-work.md',
        'scripts/foundation/fold-old.ts',
        'gold-older/x.ts',
      ]),
      [
        'backend-old/: old code must not be in the repository',
        'packages-old/: old code must not be in the repository',
      ],
    );
  });
});

describe('root package.json version pins', () => {
  test('the repository pins Node and npm to a range within one major each', () => {
    assert.deepEqual(versionPinProblems(readJson(join(ROOT, 'package.json')) as RootManifest), []);
  });

  test('a range from a version to the next major has that version as its floor', () => {
    assert.equal(rangeFloor('>=24.22.3 <25'), '24.22.3');
    for (const other of ['>=24.22.3 <26', '>=24', '24.x', '24.22.3', '>=24.22 <25', undefined]) {
      assert.equal(rangeFloor(other), undefined, String(other));
    }
  });

  test('an exact, open or two-major version, a missing pin or a drift is caught', () => {
    const pinned = {
      engines: { node: '>=24.22.3 <25' },
      devEngines: {
        runtime: { name: 'node', version: '>=24.22.3 <25' },
        packageManager: { name: 'npm', version: '>=12.2.3 <13' },
      },
      packageManager: 'npm@12.2.3',
    };
    assert.deepEqual(versionPinProblems(pinned), []);

    for (const version of ['24.22.3', '>=24', '24.x', '>=24.22.3 <26']) {
      const other = structuredClone(pinned);
      other.devEngines.runtime.version = version;
      other.engines.node = version;
      assert.deepEqual(versionPinProblems(other), [
        'devEngines.runtime must be node with a range >=x.y.z <x+1',
      ]);
    }

    const drift = structuredClone(pinned);
    drift.engines.node = '>=24.21.0 <25';
    assert.deepEqual(versionPinProblems(drift), [
      'engines.node must equal devEngines.runtime.version',
    ]);

    const npmExact = structuredClone(pinned);
    npmExact.devEngines.packageManager.version = '12.2.3';
    assert.equal(versionPinProblems(npmExact).length, 2);

    for (const packageManager of ['npm@12.2.4', 'npm@>=12.2.3 <13', 'pnpm@12.2.3']) {
      const npmDrift = structuredClone(pinned);
      npmDrift.packageManager = packageManager;
      assert.deepEqual(versionPinProblems(npmDrift), [
        'packageManager must be npm@<the lowest version of devEngines.packageManager>',
      ]);
    }

    assert.equal(versionPinProblems({}).length, 3);
  });
});

// They import the packages' `dist`: an old one would release an old schema with no word of it.
describe('a command of the laptop that runs a service builds it first', () => {
  const { scripts } = readJson(join(ROOT, 'package.json')) as { scripts: Record<string, string> };

  test.each([
    ['db:release', ['service-logs', 'service-audit'], 'scripts/foundation/bin/db-release.ts'],
    ['location:prepare', ['service-logistics'], 'backend/logistics/bin/location-prepare.ts'],
  ])('%s', (name, services, file) => {
    const filters = services.map((service) => `--filter=@beautinique/${service}...`).join(' ');
    // No quotes and no `^`: npm runs a script through cmd.exe on Windows, which takes `^` away.
    assert.equal(
      scripts[name],
      `turbo run build ${filters} --output-logs=errors-only && node ${file}`,
    );
  });
});

describe('workspace privacy', () => {
  const dirs: string[] = [];
  afterAll(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  });

  const workspace = (root: string, dir: string, manifest: object) => {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, 'package.json'), JSON.stringify(manifest));
  };

  test('deployables and repo tools in the repository are private, packages are not', () => {
    assert.deepEqual(workspacePrivacyProblems(ROOT), []);
  });

  test('a public app, service or tool and a private package are caught', () => {
    const root = mkdtempSync(join(tmpdir(), 'bq-privacy-'));
    dirs.push(root);
    workspace(root, 'frontend/customer', { name: 'customer' });
    workspace(root, 'backend/identity', { name: 'identity', private: false });
    workspace(root, 'scripts/tool', { name: 'tool', private: true });
    workspace(root, 'packages/shared/ids', { name: '@beautinique/shared-ids', private: true });
    workspace(root, 'packages/frontend/ui', { name: '@beautinique/frontend-ui' });

    assert.deepEqual(workspacePrivacyProblems(root), [
      'frontend/customer: must have "private": true',
      'backend/identity: must have "private": true',
      'packages/shared/ids: packages are public on npm, remove "private": true',
    ]);
  });
});

describe('package-lock.json', () => {
  type Lock = Parameters<typeof ownPackageLockProblems>[0];

  test("the repository's own packages are links to the workspaces, never copies from npm", () => {
    const lock = readJson(join(ROOT, 'package-lock.json')) as Lock;
    assert.equal(lock.packages?.['node_modules/@beautinique/shared-contracts']?.link, true);
    assert.deepEqual(ownPackageLockProblems(lock), []);
  });

  test('a copy from npm is caught, at the top and under an app', () => {
    const copy = { version: '1.0.0' };
    const lock: Lock = {
      packages: {
        'packages/shared/ids': { version: '2.0.0' },
        'node_modules/@beautinique/shared-ids': { link: true },
        'node_modules/@beautinique/shared-money': copy,
        'backend/gateway/node_modules/@beautinique/shared-ids': copy,
        'backend/gateway/node_modules/zod': copy,
      },
    };
    assert.deepEqual(ownPackageLockProblems(lock), [
      'node_modules/@beautinique/shared-money: 1.0.0 from the registry, not the workspace',
      'backend/gateway/node_modules/@beautinique/shared-ids: 1.0.0 from the registry, not the workspace',
    ]);
  });
});

describe('.claude/settings.json (CLAUDE.md)', () => {
  test('no AI attribution, and Claude may not read or edit any env file, the backups, PRODUCTION-ENVs or All-ENVs (QA-TOOL-001)', () => {
    const settings = readJson(join(ROOT, CLAUDE_SETTINGS)) as ClaudeSettings;
    assert.deepEqual(claudeSettingsProblems(settings), []);
  });

  test('a deny list without the broad env rule, or with attribution on, is caught', () => {
    assert.deepEqual(
      claudeSettingsProblems({
        attribution: { commit: 'Co-Authored-By', pr: '', sessionUrl: false },
        permissions: { deny: REQUIRED_DENY.filter((rule) => !rule.includes('.env.*')) },
      }),
      [
        'attribution must be { commit: "", pr: "", sessionUrl: false }',
        'permissions.deny lacks Read(//**/.env.*)',
        'permissions.deny lacks Edit(//**/.env.*)',
      ],
    );
  });
});

describe('turbo.json', () => {
  interface Task {
    cache?: boolean;
    dependsOn?: string[];
    env?: string[];
  }
  const turbo = readJson(join(ROOT, 'turbo.json')) as {
    remoteCache?: { enabled?: boolean };
    tasks: Record<string, Task | undefined>;
  };

  test('remote cache is off: work is reused from the local cache only', () => {
    assert.equal(turbo.remoteCache?.enabled, false);
  });

  // The tools' tests guard files all over the repository (render.yaml, the workflows, the docs), and
  // foundation, mutation and e2e compile files of other workspaces. Turborepo hashes only a task's
  // own workspace, so a stored pass would be replayed after such a file changed.
  test('a task of scripts/ or e2e that reads files outside its workspace always runs, never from the cache', () => {
    const names = readdirSync(join(ROOT, 'scripts'))
      .map((folder) => join(ROOT, 'scripts', folder, 'package.json'))
      .filter((path) => existsSync(path))
      .map((path) => (readJson(path) as { name: string }).name);
    assert.ok(names.includes('@beautinique/scripts-foundation'), names.join(', '));
    const tasks = names.map((name) => [name, 'test']);
    for (const name of [
      '@beautinique/scripts-foundation',
      '@beautinique/scripts-mutation',
      '@beautinique/e2e',
    ]) {
      tasks.push([name, 'typecheck'], [name, 'lint']);
    }
    for (const [name, task] of tasks) {
      const entry = turbo.tasks[`${String(name)}#${String(task)}`];
      assert.equal(entry?.cache, false, `${String(name)}#${String(task)} must have "cache": false`);
      // An entry for one workspace replaces the general one, so it has to say all of it again.
      const general = turbo.tasks[String(task)];
      assert.deepEqual(entry.env, general?.env, `${String(name)}#${String(task)}: env`);
      assert.ok(entry.dependsOn?.includes('^build'), `${String(name)}#${String(task)}: dependsOn`);
    }
  });
});
