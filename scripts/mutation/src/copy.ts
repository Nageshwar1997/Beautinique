import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';

// The folder of the copies: outside the repository, where no dev server or watcher looks
// (CLAUDE.md, docs/OPERATIONS.md §1 rule 5). %LOCALAPPDATA% on Windows, the runner's temp on CI.
export const COPY_FOLDER = 'bq-mutation';

export function copiesRoot(env: NodeJS.ProcessEnv): string {
  return join(env['LOCALAPPDATA'] ?? env['RUNNER_TEMP'] ?? tmpdir(), COPY_FOLDER);
}

/**
 * Makes `dest` a fresh copy of the repository's files (`files`, from the root) and links the root
 * `node_modules` into it, so the copy runs as the repository does. `dest` must sit in a
 * `bq-mutation` folder: the old copy there is removed first, and nothing else ever is.
 */
export function copyRepository(root: string, dest: string, files: readonly string[]): void {
  if (!`${dest}${sep}`.includes(`${sep}${COPY_FOLDER}${sep}`)) {
    throw new Error(`The copy must be inside a "${COPY_FOLDER}" folder, not ${dest}.`);
  }
  if (dest.startsWith(`${root}${sep}`) || dest === root) {
    throw new Error(`The copy must be outside the repository (${root}).`);
  }
  rmSync(dest, { recursive: true, force: true });
  for (const file of files) {
    const from = join(root, file);
    // A file deleted in the working tree is still listed by git until the deletion is staged.
    if (!existsSync(from)) continue;
    const to = join(dest, file);
    mkdirSync(dirname(to), { recursive: true });
    cpSync(from, to);
  }
  // A junction on Windows needs no admin rights; on Linux it is a plain symbolic link.
  symlinkSync(join(root, 'node_modules'), join(dest, 'node_modules'), 'junction');
}

/** Copies a folder of the copy back into the repository (the reports), replacing what was there. */
export function copyBack(from: string, to: string): boolean {
  if (!existsSync(from)) return false;
  rmSync(to, { recursive: true, force: true });
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
  return true;
}
