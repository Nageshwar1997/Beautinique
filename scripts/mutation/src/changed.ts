import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { KernelPackage } from './kernel.ts';

/** The lines of one file that a change added or changed (the new side of a diff). */
export interface ChangedLines {
  /** From the repository root, with `/`. */
  file: string;
  start: number;
  end: number;
}

// A hunk of `git diff -U0`: `@@ -12,3 +14,5 @@`; a count of 1 is left out, and 0 is a deletion.
const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

/** The added and changed lines of a `git diff -U0` (deleted lines leave nothing to mutate). */
export function parseDiff(diff: string): ChangedLines[] {
  const changes: ChangedLines[] = [];
  let file: string | null = null;
  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith('+++ ')) {
      const path = line.slice(4);
      file = path === '/dev/null' ? null : path.replace(/^b\//, '');
      continue;
    }
    const hunk = HUNK.exec(line);
    if (hunk === null || file === null) continue;
    const start = Number(hunk[1]);
    const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
    if (count > 0) changes.push({ file, start, end: start + count - 1 });
  }
  return changes;
}

/**
 * Whether a file, from its package's folder, is mutated: a package's `src`, but not tests, type
 * declarations or the entry that only re-exports (D-472).
 */
export function isMutated(path: string): boolean {
  return (
    /^src\/.+\.ts$/.test(path) &&
    !path.endsWith('.test.ts') &&
    !path.endsWith('.d.ts') &&
    path !== 'src/index.ts'
  );
}

/**
 * Stryker's `mutate` for a whole package: its mutated files by name, in order (a negated glob that
 * matches nothing only makes Stryker warn).
 */
export function mutateOfPackage(root: string, pkg: KernelPackage): string[] {
  return readdirSync(join(root, pkg.dir, 'src'), { recursive: true, encoding: 'utf8' })
    .map((file) => `src/${file.replaceAll('\\', '/')}`)
    .filter(isMutated)
    .sort();
}

/**
 * Stryker's `mutate` for the changed lines of one package: `src/file.ts:12-16` for each range, and
 * a file alone for a new file. Empty when nothing of the package's source changed.
 */
export function mutateOfChanges(
  pkg: KernelPackage,
  changes: readonly ChangedLines[],
  newFiles: readonly string[] = [],
): string[] {
  const prefix = `${pkg.dir}/`;
  const local = (file: string) => (file.startsWith(prefix) ? file.slice(prefix.length) : null);
  const whole = new Set(
    newFiles.map(local).filter((path): path is string => path !== null && isMutated(path)),
  );
  const ranges = changes.flatMap(({ file, start, end }) => {
    const path = local(file);
    if (path === null || !isMutated(path) || whole.has(path)) return [];
    return [`${path}:${String(start)}-${String(end)}`];
  });
  return [...whole].sort().concat(ranges);
}
