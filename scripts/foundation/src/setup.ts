// `npm run setup` on a new laptop (docs/OPERATIONS.md §1 rule 10). It runs before `npm ci` has
// installed anything, so this module and everything it imports use Node's own modules only.
import { spawnSync, type SpawnSyncOptions } from 'node:child_process';

import { rangeFloor, type RootManifest } from './root-checks.ts';

export interface Versions {
  node: string;
  npm: string;
}

export function expectedVersions(manifest: RootManifest): Versions {
  return {
    node: manifest.devEngines?.runtime?.version ?? '',
    npm: manifest.devEngines?.packageManager?.version ?? '',
  };
}

const parts = (version: string): number[] =>
  version
    .replace(/^v/, '')
    .split('.')
    .map((part) => Number.parseInt(part, 10));

// In a `>=x.y.z <x+1` range: the same major as its floor and not older than it.
function satisfies(version: string, range: string): boolean {
  const floor = rangeFloor(range);
  if (floor === undefined) return false;
  const [major = 0, minor = 0, patch = 0] = parts(version);
  const [floorMajor = 0, floorMinor = 0, floorPatch = 0] = parts(floor);
  if (major !== floorMajor) return false;
  if (minor !== floorMinor) return minor > floorMinor;
  return patch >= floorPatch;
}

const majorOf = (range: string): string => String(parts(rangeFloor(range) ?? '')[0] ?? '');

// The running Node and npm must be in the pinned ranges (D-458: `>=24.22.3 <25`, `>=12.2.3 <13`);
// anything else stops setup before it installs or creates anything. The fix names the major, whose
// newest patch is in the range.
export function versionProblems(expected: Versions, actual: Versions): string[] {
  const problems: string[] = [];
  if (!satisfies(actual.node, expected.node)) {
    const major = majorOf(expected.node);
    problems.push(
      `Node ${actual.node} is running, but this repository needs Node ${expected.node} ` +
        `(package.json devEngines). Install it, for example: nvm install ${major} && ` +
        `nvm use ${major}`,
    );
  }
  if (!satisfies(actual.npm, expected.npm)) {
    problems.push(
      `npm ${actual.npm} is running, but this repository needs npm ${expected.npm}. ` +
        `Install it: npm install --global npm@${majorOf(expected.npm)}`,
    );
  }
  return problems;
}

// npm itself: the one running this script when started through `npm run`, else the one on PATH
// (a shell on Windows, where npm is a .cmd file).
export function npm(args: string[], options: SpawnSyncOptions = {}) {
  const npmCli = process.env.npm_execpath;
  if (npmCli?.endsWith('.js')) {
    return spawnSync(process.execPath, [npmCli, ...args], { encoding: 'utf8', ...options });
  }
  return spawnSync('npm', args, {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    ...options,
  });
}
