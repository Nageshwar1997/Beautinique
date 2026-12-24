// Tests of the secret scan (AC-FOUNDATION-5): a commit with a secret fails the scan, and the secret
// never reaches the log. CI's guard job runs them with its pinned gitleaks before the real scan:
// GITLEAKS=<path to gitleaks> node --test .github/scripts/secret-scan.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const GITLEAKS = process.env.GITLEAKS ?? 'gitleaks';
const CONFIG = fileURLToPath(new URL('../../.gitleaks.toml', import.meta.url));
// Which commits and diffs CI's own scan reads, taken from ci.yml, so these tests hold for that scan.
const CI = readFileSync(new URL('../workflows/ci.yml', import.meta.url), 'utf8');
const LOG_OPTS = /gitleaks" git .*--log-opts="([^"]+)"/.exec(CI)?.[1];

/** @type {string[]} */
const repos = [];
after(() => {
  for (const repo of repos) rmSync(repo, { recursive: true, force: true });
});

// A throwaway repository on the branch `base`. The identity is given on the command line, so no git
// config anywhere changes.
function emptyRepo() {
  const repo = mkdtempSync(join(tmpdir(), 'bq-secret-scan-'));
  repos.push(repo);
  const identity = ['-c', 'user.name=Scan Test', '-c', 'user.email=scan-test@example.invalid'];
  /** @param {string[]} args */
  const run = (...args) =>
    spawnSync('git', [...identity, ...args], { cwd: repo, encoding: 'utf8' });
  /** @param {string[]} args */
  const git = (...args) => {
    const result = run(...args);
    assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stdout}${result.stderr}`);
  };
  /** @param {string} name @param {string} content */
  const write = (name, content) => {
    writeFileSync(join(repo, name), content);
  };
  /** @param {string} name @param {string} content */
  const commit = (name, content) => {
    write(name, content);
    git('add', name);
    git('commit', '--quiet', '-m', name);
  };
  git('init', '--quiet', '-b', 'base');
  return { repo, run, git, write, commit };
}

// A repository with one commit of `content`.
/** @param {string} content */
function repoWith(content) {
  const { repo, commit } = emptyRepo();
  commit('config.ts', content);
  return repo;
}

/** @param {string} repo */
function scan(repo) {
  assert.ok(LOG_OPTS, "ci.yml's scan has no --log-opts");
  const options = ['--config', CONFIG, `--log-opts=${LOG_OPTS}`, '--redact', '--verbose'];
  const result = spawnSync(GITLEAKS, ['git', ...options, '--no-banner', '--exit-code', '1', repo], {
    encoding: 'utf8',
  });
  assert.notEqual(
    /** @type {NodeJS.ErrnoException | undefined} */ (result.error)?.code,
    'ENOENT',
    `gitleaks not found at ${GITLEAKS}`,
  );
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('secret scan (.gitleaks.toml)', () => {
  it('AC-FOUNDATION-5: a committed connection URL with a password fails, and the password stays out of the log', () => {
    // Made at run time, so the repository's own scan never sees a secret in this file.
    const password = randomBytes(18).toString('base64url');
    const repo = repoWith(
      `export const uri = 'mongodb://app:${password}@cluster0.example.net/shop';\n`,
    );
    const { status, output } = scan(repo);
    assert.equal(status, 1, output);
    assert.match(output, /url-with-password/);
    assert.ok(!output.includes(password), 'the secret must be redacted in the log');
  });

  it('a Valkey URL with a password and no user is a secret too', () => {
    for (const scheme of ['redis', 'rediss', 'valkey']) {
      const password = randomBytes(18).toString('base64url');
      const repo = repoWith(`export const url = '${scheme}://:${password}@red-x.example.net';\n`);
      const { status, output } = scan(repo);
      assert.equal(status, 1, `${scheme}: ${output}`);
      assert.match(output, /url-with-password/);
      assert.ok(!output.includes(password), 'the secret must be redacted in the log');
    }
  });

  it('a placeholder password, with a user or without, or no password at all is not a secret', () => {
    for (const url of [
      'mongodb://app:<password>@cluster0.example.net/shop',
      'rediss://:<password>@red-x.example.net:6379',
      'redis://:${VALKEY_PASSWORD}@127.0.0.1:6379',
      'redis://127.0.0.1:6379',
    ]) {
      const { status, output } = scan(repoWith(`export const url = \`${url}\`;\n`));
      assert.equal(status, 0, `${url}: ${output}`);
    }
  });

  // A merge commit's own changes are in no other commit: what was typed while a conflict was
  // resolved, or added to a merge that had none.
  for (const conflict of [true, false]) {
    it(`a secret that comes in only through a merge commit ${conflict ? 'with' : 'without'} a conflict fails`, () => {
      const password = randomBytes(18).toString('base64url');
      const line = `export const uri = 'mongodb://app:${password}@cluster0.example.net/shop';\n`;
      const { repo, run, git, write, commit } = emptyRepo();
      commit('config.ts', "export const uri = 'one';\n");
      git('switch', '--quiet', '-c', 'work');
      commit(conflict ? 'config.ts' : 'other.ts', "export const uri = 'two';\n");
      git('switch', '--quiet', 'base');
      commit(conflict ? 'config.ts' : 'third.ts', "export const uri = 'three';\n");
      assert.equal(scan(repo).status, 0, 'nothing to find before the merge');

      const merge = run('merge', '--no-ff', '--no-commit', 'work');
      assert.equal(merge.status, conflict ? 1 : 0, merge.stdout);
      write('config.ts', line);
      git('add', 'config.ts');
      git('commit', '--quiet', '-m', 'merge');
      // Later commits do not touch the line, so only the merge can show it.
      commit('later.ts', 'export {};\n');

      const { status, output } = scan(repo);
      assert.equal(status, 1, output);
      assert.match(output, /url-with-password/);
      assert.equal(output.match(/RuleID:/g)?.length, 1, output);
      assert.ok(!output.includes(password), 'the secret must be redacted in the log');
    });
  }

  it('a merge that only brings in reviewed commits adds no finding of its own', () => {
    const password = randomBytes(18).toString('base64url');
    const { repo, git, commit } = emptyRepo();
    commit('config.ts', 'export {};\n');
    git('switch', '--quiet', '-c', 'work');
    commit('url.ts', `export const url = 'redis://:${password}@red-x.example.net';\n`);
    git('switch', '--quiet', 'base');
    commit('third.ts', 'export {};\n');
    git('merge', '--quiet', '--no-ff', '-m', 'merge', 'work');
    // Once, under the commit that wrote it: its line in .gitleaksignore stays enough.
    assert.equal(scan(repo).output.match(/RuleID:/g)?.length, 1);
  });
});
