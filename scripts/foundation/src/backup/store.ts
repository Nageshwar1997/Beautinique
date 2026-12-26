// The folder of the backups (docs/OPERATIONS.md §6 rule 4, D-460): which backups are there, which go,
// and the list of the runs. Only a folder with a backup's name and its manifest is a backup; nothing
// else in `backups/` is ever touched.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

import { ROOT } from '../constants/paths.ts';
import { BACKUP_DIR } from '../root-checks.ts';
import {
  BackupError,
  isBackupId,
  MANIFEST_FILE,
  parseManifest,
  timeOfBackup,
  type BackupManifest,
} from './files.ts';

export const BACKUPS = join(ROOT, BACKUP_DIR);
/** The newest backups that stay on the laptop (§6 rule 4). */
export const KEEP_BACKUPS = 3;
/** A whole backup within a week of the last one is asked about first (§6 rule 6). */
export const WEEK_MS = 7 * 24 * 60 * 60_000;

const PARTIAL = '.partial';
export const partialOf = (id: string): string => `${id}${PARTIAL}`;

export function removeFolder(path: string): void {
  // Windows holds a file a moment after it is closed (an antivirus reads it): a few tries.
  rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

/** An empty folder at `path`, whatever was there. */
export function emptyFolder(path: string): void {
  removeFolder(path);
  mkdirSync(path, { recursive: true });
}

/** The backups of the folder, the oldest first. */
export function backupsIn(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && isBackupId(entry.name))
    .map((entry) => entry.name)
    .filter((id) => existsSync(join(dir, id, MANIFEST_FILE)))
    .sort();
}

/** The last backup, when it is less than a week old at `now`. */
export function recentBackup(dir: string, now: Date): string | undefined {
  const last = backupsIn(dir).at(-1);
  if (last === undefined) return undefined;
  return now.getTime() - timeOfBackup(last).getTime() < WEEK_MS ? last : undefined;
}

/** Gives a written and checked backup its name. */
export async function finishBackup(dir: string, id: string): Promise<string> {
  const path = join(dir, id);
  for (let left = 5; ; left -= 1) {
    try {
      renameSync(join(dir, partialOf(id)), path);
      return path;
    } catch (error) {
      const held = ['EPERM', 'EBUSY', 'EACCES'].includes(
        String((error as { code?: unknown }).code),
      );
      if (!held || left === 0) throw error;
      await pause(500);
    }
  }
}

/** Takes the older backups away, down to KEEP_BACKUPS, and what a stopped run left half written. */
export function rotateBackups(dir: string, keep: number = KEEP_BACKUPS): string[] {
  const all = backupsIn(dir);
  const old = all.slice(0, Math.max(0, all.length - keep));
  // First out of the backups' names, whole: a delete that stops half way leaves no broken backup.
  for (const id of old) renameSync(join(dir, id), join(dir, partialOf(id)));
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const half = entry.name.endsWith(PARTIAL) && isBackupId(entry.name.slice(0, -PARTIAL.length));
    if (entry.isDirectory() && half) removeFolder(join(dir, entry.name));
  }
  return old;
}

/**
 * `rotateBackups` after a new backup has its name. That one is whole, so an older one that Windows
 * still holds (a terminal or a file open in it) is no failure of it: said, and tried by the next run.
 */
export function takeOldAway(
  dir: string,
  say: (line: string) => void,
  rotate: (dir: string) => string[] = rotateBackups,
): string[] {
  try {
    return rotate(dir);
  } catch {
    say(
      'An older backup could not be taken away (is something open in its folder?): the next backup tries again.',
    );
    return [];
  }
}

/** One backup of the folder: the named one, or the newest. */
export function findBackup(dir: string, id?: string): { folder: string; manifest: BackupManifest } {
  const all = backupsIn(dir);
  const wanted = id ?? all.at(-1);
  if (wanted === undefined) throw new BackupError(`There is no backup in ${dir}.`);
  if (!all.includes(wanted)) {
    throw new BackupError(`There is no backup ${wanted}. There are: ${all.join(', ') || 'none'}.`);
  }
  const folder = join(dir, wanted);
  const manifest = parseManifest(readFileSync(join(folder, MANIFEST_FILE), 'utf8'));
  if (manifest.id !== wanted) {
    throw new BackupError(`The folder ${wanted} has the manifest of ${manifest.id}.`);
  }
  return { folder, manifest };
}

/** A run of either command, for the list on the laptop (D-543 rule 4): no data and no secret. */
export interface RunRecord {
  at: string;
  command: 'backup' | 'restore';
  result: 'done' | 'failed';
  backup?: string;
  commit: string;
  note: string;
}

export const RUNS_FILE = 'runs.jsonl';

export function recordRun(dir: string, run: RunRecord): void {
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, RUNS_FILE), `${JSON.stringify(run)}\n`);
}
