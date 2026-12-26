import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { addEntry, changelogEntry, escapeMarkdown } from '../src/changelog.ts';
import { rangeFor, satisfies } from '../src/ranges.ts';
import { republish, type RepublishOptions } from '../src/republish.ts';
import { fixtureRepo, recordingLogger, writeText } from './utils/fixture-repo.ts';
import { git, gitOnlyExec, initGit, realEnv, routedExec, setIdentity } from './utils/real-env.ts';
import { FAKE_TOKEN, startFakeRegistry, type FakeRegistry } from './utils/fake-registry.ts';

// Real git in a throwaway repo (a few seconds each).
vi.setConfig({ testTimeout: 60_000 });

const IDS = '@beautinique/shared-ids';
const MONEY = '@beautinique/shared-money';

// A registry that a failed test left open: its process would keep the run from ending.
const open = new Set<FakeRegistry>();
afterEach(async () => {
  for (const registry of open) await registry.close();
  open.clear();
});

// Two released packages (ids, and money that needs ids at `range`), tagged, then one new commit on a
// work branch that touches ids. `origin/prerelease` is the first commit.
async function setup(
  options: {
    range?: string;
    identity?: boolean;
    branch?: string;
    /** Workspaces outside packages/, by folder: what their package.json holds beside the name. */
    outside?: Record<string, Record<string, unknown>>;
  } = {},
) {
  const registry = await startFakeRegistry();
  open.add(registry);
  const env = realEnv(registry);
  const root = fixtureRepo({ 'shared/ids': [], 'shared/money': [IDS] });
  if (options.range) {
    const path = join(root, 'packages/shared/money/package.json');
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as {
      dependencies: Record<string, string>;
    };
    manifest.dependencies[IDS] = options.range;
    writeFileSync(path, JSON.stringify(manifest, null, 2));
  }
  for (const [folder, fields] of Object.entries(options.outside ?? {})) {
    const manifest = { name: `@beautinique/${folder.replace('/', '-')}`, private: true, ...fields };
    writeText(root, `${folder}/package.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  initGit(root, env, 'prerelease');
  git(root, ['update-ref', 'refs/remotes/origin/prerelease', 'HEAD'], env);
  git(root, ['tag', `${IDS}@1.0.0`], env);
  git(root, ['tag', `${MONEY}@1.0.0`], env);
  const branch = options.branch ?? 'feat/change';
  if (branch !== 'prerelease') git(root, ['switch', '-q', '-c', branch], env);
  if (options.identity ?? true) setIdentity(root, env);
  writeFileSync(join(root, 'packages/shared/ids/src/index.ts'), 'export const X = 1;\n');
  git(root, ['add', '-A'], env);
  git(
    root,
    [
      '-c',
      'user.name=Test Owner',
      '-c',
      'user.email=owner@example.com',
      'commit',
      '-q',
      '-m',
      'feat(shared-ids): add a parser',
    ],
    env,
  );
  const { exec, calls } = gitOnlyExec(root, env);
  const logger = recordingLogger();
  const answers: string[] = [];
  const base: RepublishOptions = {
    root,
    names: [],
    bump: 'minor',
    dryRun: false,
    ask: () => Promise.resolve(answers.shift() ?? 'haan'),
    log: logger.log,
    exec,
    now: () => new Date('2026-11-23T10:00:00Z'),
  };
  const close = async () => {
    open.delete(registry);
    await registry.close();
  };
  return { root, env, base, calls, answers, registry, close, ...logger };
}

const readJson = (root: string, path: string) =>
  JSON.parse(readFileSync(join(root, path), 'utf8')) as Record<string, unknown> & {
    version: string;
    dependencies: Record<string, string>;
  };
const commitCount = (root: string, env: Record<string, string>) =>
  Number(git(root, ['rev-list', '--count', 'origin/prerelease..HEAD'], env));

describe('republish', () => {
  it('AC-PACKAGES-6: a minor bump of a package changes only it when the dependent range still takes the new version', async () => {
    const { root, env, base, calls, close } = await setup();
    await republish({ ...base, names: ['shared-ids'] });
    expect(readJson(root, 'packages/shared/ids/package.json').version).toBe('1.1.0');
    expect(readJson(root, 'packages/shared/money/package.json').version).toBe('1.0.0');
    expect(readJson(root, 'packages/shared/money/package.json').dependencies[IDS]).toBe('^1.0.0');
    expect(readFileSync(join(root, 'packages/shared/ids/CHANGELOG.md'), 'utf8')).toContain(
      '## 1.1.0 (2026-11-23)\n\n### Features\n\n- shared-ids: add a parser',
    );
    // One commit for the whole change, and nothing published.
    expect(commitCount(root, env)).toBe(2);
    expect(calls.some((call) => call.args.includes('publish'))).toBe(false);
    await close();
  });

  it('AC-PACKAGES-6: a major bump moves the dependent range and patches the dependent, all in one commit', async () => {
    const { root, env, base, close } = await setup();
    await republish({ ...base, names: ['shared-ids'], bump: 'major' });
    expect(readJson(root, 'packages/shared/ids/package.json').version).toBe('2.0.0');
    const money = readJson(root, 'packages/shared/money/package.json');
    expect(money.version).toBe('1.0.1');
    expect(money.dependencies[IDS]).toBe('^2.0.0');
    expect(readFileSync(join(root, 'packages/shared/money/CHANGELOG.md'), 'utf8')).toContain(
      `### Dependencies\n\n- Updated ${escapeMarkdown(IDS)} ^2.0.0`,
    );
    expect(commitCount(root, env)).toBe(2);
    const files = git(root, ['show', '--name-only', '--format=', 'HEAD'], env).split('\n').sort();
    expect(files).toEqual([
      'packages/shared/ids/CHANGELOG.md',
      'packages/shared/ids/package.json',
      'packages/shared/money/CHANGELOG.md',
      'packages/shared/money/package.json',
    ]);
    await close();
  });

  it('AC-PACKAGES-6: the kind of range (exact, ~, ^) stays the same', async () => {
    for (const range of ['1.0.0', '~1.0.0']) {
      const { root, base, close } = await setup({ range });
      await republish({ ...base, names: ['shared-ids'], bump: 'major' });
      expect(readJson(root, 'packages/shared/money/package.json').dependencies[IDS]).toBe(
        `${range.startsWith('~') ? '~' : ''}2.0.0`,
      );
      await close();
    }
  });

  it('chooses the packages changed since their last tag when none is named', async () => {
    const { root, base, close, out } = await setup();
    await republish(base);
    expect(out[1]).toContain(`${IDS}: 1.0.0 -> 1.1.0 (minor)`);
    expect(readJson(root, 'packages/shared/money/package.json').version).toBe('1.0.0');
    await close();
  });

  it('asks for the bump of each package when --bump is not given', async () => {
    const { root, base, answers, close } = await setup();
    answers.push('patch', 'haan');
    await republish({ ...base, bump: undefined });
    expect(readJson(root, 'packages/shared/ids/package.json').version).toBe('1.0.1');
    await close();
  });

  it('uses the owner git identity and no AI attribution in the commit', async () => {
    const { root, env, base, close } = await setup();
    await republish({ ...base, names: ['shared-ids'] });
    expect(git(root, ['log', '-1', '--format=%an <%ae>'], env)).toBe(
      'Test Owner <owner@example.com>',
    );
    const message = git(root, ['log', '-1', '--format=%B'], env);
    expect(message).toMatch(/^chore\(release\): republish /);
    expect(message).not.toMatch(/co-authored-by|generated (with|by)|anthropic|claude code/i);
    await close();
  });

  it('says so when no package changed since its tag', async () => {
    const { root, env, base, out, close } = await setup();
    git(root, ['tag', '-f', `${IDS}@1.0.0`, 'HEAD'], env);
    expect(await republish(base)).toBe(0);
    expect(out.at(-1)).toBe('No package changed since its last release tag.');
    await close();
  });

  it('writes nothing on --dry-run or when the answer is not haan', async () => {
    const { root, env, base, answers, close } = await setup();
    await republish({ ...base, names: ['shared-ids'], dryRun: true });
    answers.push('no');
    await republish({ ...base, names: ['shared-ids'] });
    expect(readJson(root, 'packages/shared/ids/package.json').version).toBe('1.0.0');
    expect(commitCount(root, env)).toBe(1);
    await close();
  });

  it('refuses on release or prerelease, on a dirty tree, behind origin/prerelease, or without an identity', async () => {
    const onPrerelease = await setup({ branch: 'prerelease' });
    await expect(republish(onPrerelease.base)).rejects.toMatchObject({
      code: 'REPUBLISH_NOT_READY',
      message: expect.stringContaining('not a work branch') as string,
    });
    await onPrerelease.close();

    const dirty = await setup();
    writeFileSync(join(dirty.root, 'stray.txt'), 'x');
    await expect(republish(dirty.base)).rejects.toMatchObject({
      message: expect.stringContaining('not clean') as string,
    });
    await dirty.close();

    const behind = await setup();
    git(behind.root, ['update-ref', 'refs/remotes/origin/prerelease', 'HEAD~0'], behind.env);
    git(behind.root, ['switch', '-q', '--detach', 'HEAD~1'], behind.env);
    git(behind.root, ['switch', '-q', '-c', 'feat/old'], behind.env);
    await expect(republish(behind.base)).rejects.toMatchObject({
      message: expect.stringContaining('latest origin/prerelease') as string,
    });
    await behind.close();

    const noIdentity = await setup({ identity: false });
    await expect(republish(noIdentity.base)).rejects.toMatchObject({
      message: expect.stringContaining('No git identity') as string,
    });
    await noIdentity.close();
  });

  it('refuses a package that was never released', async () => {
    const { base, close } = await setup();
    await expect(republish({ ...base, names: ['shared-nope'] })).rejects.toMatchObject({
      code: 'PACKAGE_UNKNOWN',
    });
    await close();
  });

  it('puts the files back when the lockfile cannot be updated', async () => {
    const { root, env, base, close } = await setup();
    const { exec } = gitOnlyExec(root, env);
    const failing: RepublishOptions['exec'] = (command, args, options) =>
      command === 'npm' ? { status: 1, stdout: '', stderr: 'boom' } : exec(command, args, options);
    await expect(
      republish({ ...base, names: ['shared-ids'], exec: failing }),
    ).rejects.toMatchObject({
      code: 'REPUBLISH_LOCK_FAILED',
    });
    expect(readJson(root, 'packages/shared/ids/package.json').version).toBe('1.0.0');
    expect(git(root, ['status', '--porcelain'], env)).toBe('');
    await close();
  });

  it('removes a CHANGELOG.md it made when the lockfile cannot be updated (QA-PKG-004)', async () => {
    const { root, env, base, close } = await setup();
    git(root, ['rm', '-q', 'packages/shared/ids/CHANGELOG.md'], env);
    git(root, ['commit', '-q', '-m', 'docs: drop the changelog'], env);
    const { exec } = gitOnlyExec(root, env);
    const failing: RepublishOptions['exec'] = (command, args, options) =>
      command === 'npm' ? { status: 1, stdout: '', stderr: 'boom' } : exec(command, args, options);
    await expect(
      republish({ ...base, names: ['shared-ids'], exec: failing }),
    ).rejects.toMatchObject({ code: 'REPUBLISH_LOCK_FAILED' });
    expect(git(root, ['status', '--porcelain'], env)).toBe('');
    await close();
  });
});

// Apps, services, tools and e2e are never published, but they use the packages: a range of theirs
// that no longer takes the new version moves with it, or npm installs the old version beside the
// workspace's own copy.
describe('republish and the workspaces outside packages/', () => {
  const OUTSIDE = {
    'backend/gateway': { version: '1.0.0', dependencies: { [IDS]: '^1.0.0', [MONEY]: '^1.0.0' } },
    'frontend/shop': {
      dependencies: { [MONEY]: '^1.0.0' },
      devDependencies: { [IDS]: '~1.0.0', zod: '4.0.0' },
    },
    e2e: { peerDependencies: { [IDS]: '1.0.0' }, optionalDependencies: { [IDS]: '^1.0.0' } },
    // Not in the root's `workspaces`: nobody's business here.
    'examples/demo': { dependencies: { [IDS]: '^1.0.0' } },
  };
  const manifestOf = (root: string, folder: string) => readJson(root, `${folder}/package.json`);
  const RANGES = [
    `  @beautinique/backend-gateway: ${IDS} ^1.0.0 -> ^2.0.0`,
    `  @beautinique/e2e: ${IDS} 1.0.0 -> 2.0.0`,
    `  @beautinique/e2e: ${IDS} ^1.0.0 -> ^2.0.0`,
    `  @beautinique/frontend-shop: ${IDS} ~1.0.0 -> ~2.0.0`,
  ];

  it('moves their ranges in every kind of dependency, shows them in the plan and commits them, with no version or CHANGELOG', async () => {
    const { root, env, base, out, answers, close } = await setup({ outside: OUTSIDE });
    const before = readFileSync(join(root, 'backend/gateway/package.json'), 'utf8');
    const shown: string[][] = [];
    const ask: RepublishOptions['ask'] = () => {
      shown.push([...out]);
      return Promise.resolve(answers.shift() ?? 'haan');
    };
    await republish({ ...base, names: ['shared-ids'], bump: 'major', ask });

    // Everything is on the screen before the question is asked.
    expect(shown[0]?.filter((line) => RANGES.includes(line))).toEqual(RANGES);
    expect(manifestOf(root, 'backend/gateway')).toMatchObject({
      version: '1.0.0',
      dependencies: { [IDS]: '^2.0.0', [MONEY]: '^1.0.0' },
    });
    expect(manifestOf(root, 'frontend/shop').devDependencies).toEqual({
      [IDS]: '~2.0.0',
      zod: '4.0.0',
    });
    expect(manifestOf(root, 'e2e')).toMatchObject({
      peerDependencies: { [IDS]: '2.0.0' },
      optionalDependencies: { [IDS]: '^2.0.0' },
    });
    // Only the range changed in the file, and only folders of the root's `workspaces` are touched.
    expect(readFileSync(join(root, 'backend/gateway/package.json'), 'utf8')).toBe(
      before.replace(`"${IDS}": "^1.0.0"`, `"${IDS}": "^2.0.0"`),
    );
    expect(manifestOf(root, 'examples/demo').dependencies[IDS]).toBe('^1.0.0');
    expect(git(root, ['show', '--name-only', '--format=', 'HEAD'], env).split('\n').sort()).toEqual(
      [
        'backend/gateway/package.json',
        'e2e/package.json',
        'frontend/shop/package.json',
        'packages/shared/ids/CHANGELOG.md',
        'packages/shared/ids/package.json',
        'packages/shared/money/CHANGELOG.md',
        'packages/shared/money/package.json',
      ],
    );
    expect(git(root, ['log', '-1', '--format=%b'], env).split('\n').slice(2)).toEqual(
      RANGES.map((line) => line.replace('  ', '- ')),
    );
    expect(git(root, ['status', '--porcelain'], env)).toBe('');
    await close();
  });

  it('lists them on --dry-run and leaves every file as it is', async () => {
    const { root, env, base, out, close } = await setup({ outside: OUTSIDE });
    await republish({ ...base, names: ['shared-ids'], bump: 'major', dryRun: true });
    expect(out.filter((line) => RANGES.includes(line))).toEqual(RANGES);
    expect(git(root, ['status', '--porcelain'], env)).toBe('');
    await close();
  });

  it('leaves a range alone that still takes the new version', async () => {
    const { root, base, out, close } = await setup({ outside: OUTSIDE });
    await republish({ ...base, names: ['shared-ids'], bump: 'minor' });
    expect(manifestOf(root, 'backend/gateway').dependencies[IDS]).toBe('^1.0.0');
    // `~` and an exact version do not take 1.1.0.
    expect(manifestOf(root, 'frontend/shop').devDependencies).toMatchObject({ [IDS]: '~1.1.0' });
    expect(manifestOf(root, 'e2e').peerDependencies).toEqual({ [IDS]: '1.1.0' });
    expect(out.some((line) => line.includes('backend-gateway'))).toBe(false);
    await close();
  });

  it('puts them back when the lockfile cannot be updated', async () => {
    const { root, env, base, close } = await setup({ outside: OUTSIDE });
    const { exec } = gitOnlyExec(root, env);
    const failing: RepublishOptions['exec'] = (command, args, options) =>
      command === 'npm' ? { status: 1, stdout: '', stderr: 'boom' } : exec(command, args, options);
    await expect(
      republish({ ...base, names: ['shared-ids'], bump: 'major', exec: failing }),
    ).rejects.toMatchObject({ code: 'REPUBLISH_LOCK_FAILED' });
    expect(git(root, ['status', '--porcelain'], env)).toBe('');
    await close();
  });

  it('leaves only links to the own packages in the lockfile (real npm, fake registry)', async () => {
    const { root, env, base, registry, close } = await setup({
      outside: { 'backend/gateway': { dependencies: { [IDS]: '^1.0.0' } } },
    });
    // The old version is on npm, so npm could take it from there.
    const old = {
      name: IDS,
      version: '1.0.0',
      dist: { tarball: `${registry.url}/ids-1.0.0.tgz`, integrity: 'sha512-AAAA' },
    };
    const stored = await fetch(`${registry.url}/${encodeURIComponent(IDS)}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${FAKE_TOKEN}` },
      body: JSON.stringify({ versions: { '1.0.0': old } }),
    });
    expect(stored.status).toBe(200);

    await republish({ ...base, names: ['shared-ids'], bump: 'major', ...routedExec(root, env) });
    const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')) as {
      packages: Record<string, { link?: boolean }>;
    };
    const own = Object.entries(lock.packages).filter(([path]) =>
      path.includes('node_modules/@beautinique/'),
    );
    expect(own.map(([path]) => path).sort()).toEqual([
      'node_modules/@beautinique/backend-gateway',
      `node_modules/${IDS}`,
      `node_modules/${MONEY}`,
    ]);
    expect(own.filter(([, entry]) => entry.link !== true)).toEqual([]);
    await close();
  });
});

describe('ranges', () => {
  it('knows when a version is in an exact, ~ or ^ range', () => {
    expect(satisfies('1.1.0', '^1.0.0')).toBe(true);
    expect(satisfies('2.0.0', '^1.0.0')).toBe(false);
    expect(satisfies('1.0.5', '~1.0.0')).toBe(true);
    expect(satisfies('1.1.0', '~1.0.0')).toBe(false);
    expect(satisfies('1.0.0', '1.0.0')).toBe(true);
    expect(satisfies('1.0.1', '1.0.0')).toBe(false);
    expect(satisfies('0.2.5', '^0.2.1')).toBe(true);
    expect(satisfies('0.3.0', '^0.2.1')).toBe(false);
    expect(satisfies('0.0.4', '^0.0.3')).toBe(false);
    expect(satisfies('1.0.0', '^1.0.1')).toBe(false);
  });

  it('keeps the kind of range and refuses other forms', () => {
    expect(rangeFor('^1.0.0', '2.0.0')).toBe('^2.0.0');
    expect(rangeFor('1.0.0', '2.0.0')).toBe('2.0.0');
    expect(() => rangeFor('>=1.0.0', '2.0.0')).toThrow(
      expect.objectContaining({ code: 'RANGE_UNSUPPORTED' }) as Error,
    );
  });
});

describe('changelog', () => {
  it('groups commits by type and escapes what Markdown would act on', () => {
    const entry = changelogEntry('1.2.0', '2026-11-23', [
      { subject: 'feat(money): add *rounding* [x]' },
      { subject: 'fix: stop a crash' },
      { subject: 'not conventional' },
    ]);
    expect(entry).toBe(
      [
        '## 1.2.0 (2026-11-23)',
        '',
        '### Features',
        '',
        '- money: add \\*rounding\\* \\[x\\]',
        '',
        '### Fixes',
        '',
        '- stop a crash',
        '',
        '### Other',
        '',
        '- not conventional',
        '',
      ].join('\n'),
    );
  });

  it('puts a new entry under the title and above the older ones', () => {
    const next = addEntry('# Changelog: x\n\n## 1.0.0 (2026-01-01)\n\n- a\n', '## 1.1.0 (d)\n');
    expect(next).toBe('# Changelog: x\n\n## 1.1.0 (d)\n\n## 1.0.0 (2026-01-01)\n\n- a\n');
  });
});
