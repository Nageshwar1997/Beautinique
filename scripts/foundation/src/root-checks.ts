import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { isIgnored } from './utils/git.ts';
import { readJson } from './utils/read-json.ts';

// `>=24.22.3 <25`: from a version up to, not into, the next major (D-458).
const RANGE = /^>=((\d+)\.\d+\.\d+) <(\d+)$/;

/** The lowest version of a `>=x.y.z <x+1` range, or undefined for any other shape. */
export function rangeFloor(range: string | undefined): string | undefined {
  const match = RANGE.exec(range ?? '');
  if (!match) return undefined;
  const [, floor, major, ceiling] = match;
  return Number(ceiling) === Number(major) + 1 ? floor : undefined;
}

// The fields of the root package.json that the root checks read.
export interface RootManifest {
  engines?: { node?: string };
  devEngines?: {
    runtime?: { name?: string; version?: string };
    packageManager?: { name?: string; version?: string };
  };
  packageManager?: string;
  workspaces?: string[];
}

interface WorkspaceManifest {
  name?: string;
  private?: boolean;
}

// Node and npm are pinned once, in the root package.json, each to a range within one major from
// its last security release (D-458): any newer patch of that major runs, as on Vercel, which
// picks the major only. Render reads `engines`, npm and CI's setup-node read `devEngines`;
// Turborepo reads `packageManager`, which takes no range, so it names the range's lowest npm.
export function versionPinProblems(manifest: RootManifest): string[] {
  const problems: string[] = [];
  const node = manifest.devEngines?.runtime;
  const npm = manifest.devEngines?.packageManager;

  if (node?.name !== 'node' || rangeFloor(node.version) === undefined) {
    problems.push('devEngines.runtime must be node with a range >=x.y.z <x+1');
  }
  if (manifest.engines?.node !== node?.version) {
    problems.push('engines.node must equal devEngines.runtime.version');
  }
  const npmFloor = rangeFloor(npm?.version);
  if (npm?.name !== 'npm' || npmFloor === undefined) {
    problems.push('devEngines.packageManager must be npm with a range >=x.y.z <x+1');
  }
  if (npmFloor === undefined || manifest.packageManager !== `npm@${npmFloor}`) {
    problems.push('packageManager must be npm@<the lowest version of devEngines.packageManager>');
  }
  return problems;
}

// Deployables (frontend/, backend/) and repo tools (scripts/) are never published, so each one is
// private. Every package under packages/ is public on npm (npm's free plan has no private packages),
// so none of them is.
export function workspacePrivacyProblems(rootDir: string): string[] {
  const problems: string[] = [];
  const check = (dir: string, mustBePrivate: boolean) => {
    const manifestPath = join(rootDir, dir, 'package.json');
    if (!existsSync(manifestPath)) return;
    const manifest = readJson(manifestPath) as WorkspaceManifest;
    if (mustBePrivate && manifest.private !== true) {
      problems.push(`${dir}: must have "private": true`);
    }
    if (!mustBePrivate && manifest.private === true) {
      problems.push(`${dir}: packages are public on npm, remove "private": true`);
    }
  };

  for (const area of ['frontend', 'backend', 'scripts']) {
    for (const name of subfolders(join(rootDir, area))) check(`${area}/${name}`, true);
  }
  for (const category of subfolders(join(rootDir, 'packages'))) {
    for (const name of subfolders(join(rootDir, 'packages', category))) {
      check(`packages/${category}/${name}`, false);
    }
  }
  return problems;
}

// The repository runs its own packages from packages/, never a copy from npm: every entry of theirs
// in package-lock.json is a link. A range that no longer takes a package's version would bring one.
export function ownPackageLockProblems(lock: {
  packages?: Record<string, { link?: boolean; version?: string }>;
}): string[] {
  return Object.entries(lock.packages ?? {})
    .filter(([path, entry]) => /(?:^|\/)node_modules\/@beautinique\//.test(path) && !entry.link)
    .map(
      ([path, entry]) =>
        `${path}: ${entry.version ?? 'no version'} from the registry, not the workspace`,
    );
}

// The repository never holds two setups side by side, so no top-level `*-old/` folder is tracked
// (AC-FOUNDATION-11). Git paths use `/` on every platform.
export function oldCodeProblems(trackedPaths: string[]): string[] {
  const oldFolders = new Set(
    trackedPaths
      .filter((path) => path.includes('/'))
      .map((path) => path.slice(0, path.indexOf('/')))
      .filter((folder) => folder.endsWith('-old')),
  );
  return [...oldFolders]
    .sort()
    .map((folder) => `${folder}/: old code must not be in the repository`);
}

function subfolders(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

// The backup command's files (D-013, D-460) live in backups/, outside git: git ignores the folder,
// and a file of it that reaches git anyway is caught (AC-FOUNDATION-8).
export const BACKUP_DIR = 'backups';

export function backupProblems(trackedPaths: string[]): string[] {
  return trackedPaths
    .filter((path) => path.startsWith(`${BACKUP_DIR}/`))
    .map((path) => `${path}: backup files never go into git`);
}

export function backupIgnoreProblems(repoDir: string): string[] {
  const sample = `${BACKUP_DIR}/2026-01-01/manifest.json`;
  return isIgnored(repoDir, sample) ? [] : [`${BACKUP_DIR}/: git must ignore the whole folder`];
}

// Claude Code's own guards in .claude/settings.json (CLAUDE.md): no AI attribution, and no reading
// or editing of any env file, the backups, the PRODUCTION-ENVs folder or the owner's other repo
// All-ENVs through its file tools. A deny
// beats an allow, so `.env.example` too is left to the shell (D-441).
export const CLAUDE_SETTINGS = join('.claude', 'settings.json');
export const REQUIRED_DENY = [
  'Read(//**/.env)',
  'Read(//**/.env.*)',
  'Read(//**/PRODUCTION-ENVs/**)',
  'Read(//**/All-ENVs/**)',
  'Read(//**/backups/**)',
  'Edit(//**/.env)',
  'Edit(//**/.env.*)',
  'Edit(//**/PRODUCTION-ENVs/**)',
  'Edit(//**/All-ENVs/**)',
  'Edit(//**/backups/**)',
];

export interface ClaudeSettings {
  attribution?: { commit?: unknown; pr?: unknown; sessionUrl?: unknown };
  permissions?: { deny?: unknown };
}

export function claudeSettingsProblems(settings: ClaudeSettings): string[] {
  const problems: string[] = [];
  const { attribution } = settings;
  if (attribution?.commit !== '' || attribution.pr !== '' || attribution.sessionUrl !== false) {
    problems.push('attribution must be { commit: "", pr: "", sessionUrl: false }');
  }
  const deny = Array.isArray(settings.permissions?.deny) ? settings.permissions.deny : [];
  for (const rule of REQUIRED_DENY) {
    if (!deny.includes(rule)) problems.push(`permissions.deny lacks ${rule}`);
  }
  return problems;
}
