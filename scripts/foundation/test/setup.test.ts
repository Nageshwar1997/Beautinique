import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, test } from 'vitest';

import { ROOT } from '../src/constants/paths.ts';
import { isListening, readTunnel } from '../src/remote-infra.ts';
import { rangeFloor, type RootManifest } from '../src/root-checks.ts';
import { expectedVersions, versionProblems } from '../src/setup.ts';
import { readJson } from '../src/utils/read-json.ts';
import { cleanEnv } from './utils/env.ts';
import { standIn } from './utils/stand-ins.ts';

const manifest = readJson(join(ROOT, 'package.json')) as RootManifest;
const pinned = expectedVersions(manifest);

describe('npm run setup: versions', () => {
  test('the expected versions are the pins in package.json', () => {
    assert.deepEqual(pinned, {
      node: manifest.devEngines?.runtime?.version,
      npm: manifest.devEngines?.packageManager?.version,
    });
  });

  test('AC-FOUNDATION-1: a version in the pinned ranges runs; any other is named, with the fix', () => {
    const fixed = {
      node: '>=24.22.3 <25',
      npm: '>=12.2.3 <13',
    };
    for (const actual of [
      { node: '24.22.3', npm: '12.2.3' },
      { node: 'v24.24.0', npm: '12.10.0' },
      { node: '24.99.9', npm: '12.99.9' },
    ]) {
      assert.deepEqual(versionProblems(fixed, actual), [], JSON.stringify(actual));
    }
    for (const actual of [
      { node: '24.22.2', npm: '12.2.2' },
      { node: '24.21.9', npm: '12.1.9' },
      { node: '25.0.0', npm: '13.0.0' },
      { node: '22.12.0', npm: '11.6.0' },
    ]) {
      assert.equal(versionProblems(fixed, actual).length, 2, JSON.stringify(actual));
    }
    const [node, npm] = versionProblems(fixed, { node: '22.12.0', npm: '11.6.0' });
    assert.match(node ?? '', /Node 22\.12\.0 is running.*needs Node >=24\.22\.3 <25/);
    assert.match(node ?? '', /nvm install 24 && nvm use 24/);
    assert.match(npm ?? '', /npm 11\.6\.0 is running.*needs npm >=12\.2\.3 <13/);
    assert.match(npm ?? '', /npm install --global npm@12$/);
    // The Node running these tests (the laptop's, CI's from devEngines) is in the repository's range.
    assert.deepEqual(
      versionProblems(pinned, { node: process.versions.node, npm: rangeFloor(pinned.npm) ?? '' }),
      [],
    );
  });

  const dirs: string[] = [];
  afterAll(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  });

  /** A copy of the setup tool in a root of its own, which pins this Node. */
  function setupRoot(node: string): string {
    const root = mkdtempSync(join(tmpdir(), 'bq-setup-version-'));
    dirs.push(root);
    cpSync(join(ROOT, 'scripts', 'foundation', 'bin'), join(root, 'scripts/foundation/bin'), {
      recursive: true,
    });
    cpSync(join(ROOT, 'scripts', 'foundation', 'src'), join(root, 'scripts/foundation/src'), {
      recursive: true,
    });
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        devEngines: {
          runtime: { name: 'node', version: node },
          packageManager: { name: 'npm', version: pinned.npm },
        },
      }),
    );
    return root;
  }

  test('AC-FOUNDATION-1: on the wrong Node, setup stops before it installs or creates anything', () => {
    // A Node nobody runs.
    const root = setupRoot('>=1.0.0 <2');

    const result = spawnSync(process.execPath, [join(root, 'scripts/foundation/bin/setup.ts')], {
      cwd: root,
      encoding: 'utf8',
      env: cleanEnv(),
    });
    assert.equal(result.status, 1, `${result.stdout}\n${result.stderr}`);
    assert.match(
      result.stderr,
      /Setup stopped: Node \S+ is running, but this repository needs Node >=1\.0\.0 <2/,
    );
    assert.ok(!existsSync(join(root, 'node_modules')), 'npm ci must not have run');
    assert.ok(!existsSync(join(root, 'package-lock.json')));
  }, 60_000);

  test.skipIf(process.platform === 'win32')(
    'AC-FOUNDATION-12: with the containers on the secondary, setup opens the tunnel to their ports, as infra:up does',
    async () => {
      const root = setupRoot(pinned.node);
      const bin = join(root, 'stand-ins');
      const log = join(root, 'log.txt');
      mkdirSync(bin);
      const ports = [6391, 27029];
      const services = Object.fromEntries(
        ports.map((published) => [`port-${String(published)}`, { ports: [{ published }] }]),
      );
      standIn(bin, 'npm', [
        `[ "$1" = --version ] && echo ${rangeFloor(pinned.npm) ?? ''}`,
        'exit 0',
      ]);
      standIn(bin, 'docker', [
        `echo "docker $*" >> '${log}'`,
        'case "$*" in',
        '  "context show") echo bq-infra ;;',
        '  "context inspect"*) echo ssh://bq-infra ;;',
        '  *"config --profiles") echo backend ;;',
        `  *"config --format json") echo '${JSON.stringify({ services })}' ;;`,
        'esac',
      ]);
      // Listens on each forwarded port, as the tunnel does.
      writeFileSync(
        join(bin, 'tunnel.cjs'),
        [
          "const { createServer } = require('node:net');",
          "const forwards = process.argv.filter((_, i, all) => all[i - 1] === '-L');",
          "for (const one of forwards) createServer((s) => s.end()).listen(+one.split(':')[1], '127.0.0.1');",
          'setTimeout(() => process.exit(), 60_000);',
        ].join('\n'),
      );
      standIn(bin, 'ssh', [`exec '${process.execPath}' '${join(bin, 'tunnel.cjs')}' "$@"`]);

      const result = spawnSync(process.execPath, [join(root, 'scripts/foundation/bin/setup.ts')], {
        cwd: root,
        encoding: 'utf8',
        // Only what setup needs: the npm and the Docker of whoever runs the tests stay out of it.
        env: { PATH: bin, HOME: root, COMPOSE_PROJECT_NAME: 'bq-setup-tunnel-test' },
      });
      const tunnel = readTunnel(join(root, '.bq-infra', 'tunnel-bq-setup-tunnel-test.json'));
      try {
        assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
        assert.match(readFileSync(log, 'utf8'), /--profile backend up --detach --wait/);
        assert.deepEqual(tunnel?.ports, ports);
        assert.deepEqual(await Promise.all(ports.map(isListening)), [true, true]);
        assert.match(result.stdout, /Setup done\./);
      } finally {
        if (tunnel) process.kill(tunnel.pid);
      }
    },
    60_000,
  );
});
