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
const HUNK = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

// The comments that keep Stryker off code: one line, or a block up to its restore.
const DISABLE_NEXT_LINE = /Stryker disable next-line/;
const DISABLE_BLOCK = /Stryker disable(?! next-line)/;
const RESTORE = /Stryker restore/;

/**
 * The added and changed lines of a `git diff -U0` (deleted lines leave nothing to mutate), and the
 * lines that a deleted `// Stryker disable` comment kept from mutation, so that taking one out has
 * its code mutated: the next line, or the block up to the deleted `// Stryker restore`
 * (`end: Infinity`, the rest of the file, when no restore went with it).
 */
export function parseDiff(diff: string): ChangedLines[] {
  const changes: ChangedLines[] = [];
  let file: string | null = null;
  // The lines of the hunk being read that are still to come: with -U0, its deleted and added ones.
  let left = 0;
  // The new side's lines just before and just after that hunk.
  let before = 0;
  let after = 0;
  // The first line of a block whose `Stryker disable` was deleted, until its restore is.
  let block: number | null = null;
  const endBlock = () => {
    if (file !== null && block !== null)
      changes.push({ file, start: block, end: Number.POSITIVE_INFINITY });
    block = null;
  };
  for (const line of diff.split(/\r?\n/)) {
    if (left > 0) {
      // "\ No newline at end of file" is not a line of the hunk.
      if (line.startsWith('\\')) continue;
      left -= 1;
      if (file === null || !line.startsWith('-')) continue;
      if (DISABLE_NEXT_LINE.test(line)) changes.push({ file, start: after, end: after });
      else if (DISABLE_BLOCK.test(line)) block ??= after;
      else if (RESTORE.test(line) && block !== null) {
        if (before >= block) changes.push({ file, start: block, end: before });
        block = null;
      }
      continue;
    }
    if (line.startsWith('+++ ')) {
      endBlock();
      const path = line.slice(4);
      file = path === '/dev/null' ? null : path.replace(/^b\//, '');
      continue;
    }
    const hunk = HUNK.exec(line);
    if (hunk === null || file === null) continue;
    const deleted = hunk[1] === undefined ? 1 : Number(hunk[1]);
    const start = Number(hunk[2]);
    const count = hunk[3] === undefined ? 1 : Number(hunk[3]);
    left = deleted + count;
    if (count > 0) changes.push({ file, start, end: start + count - 1 });
    // A count of 0 is a deletion just after line `start`.
    before = count > 0 ? start - 1 : start;
    after = count > 0 ? start + count : start + 1;
  }
  endBlock();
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
 * a file alone for a new file (or one with `end: Infinity`). Empty when nothing of the package's
 * source changed.
 */
export function mutateOfChanges(
  pkg: KernelPackage,
  changes: readonly ChangedLines[],
  newFiles: readonly string[] = [],
): string[] {
  const prefix = `${pkg.dir}/`;
  // A critical place takes only its own files; a kernel package all of its src.
  const local = (file: string) => {
    if (!file.startsWith(prefix)) return null;
    const path = file.slice(prefix.length);
    return pkg.files === undefined || pkg.files.includes(path) ? path : null;
  };
  // A new file, and a file the rest of which a deleted block comment kept from mutation, go whole.
  const rest = changes
    .filter(({ end }) => end === Number.POSITIVE_INFINITY)
    .map(({ file }) => file);
  const whole = new Set(
    [...newFiles, ...rest]
      .map(local)
      .filter((path): path is string => path !== null && isMutated(path)),
  );
  const ranges = changes.flatMap(({ file, start, end }) => {
    const path = local(file);
    if (path === null || !isMutated(path) || whole.has(path)) return [];
    return [`${path}:${String(start)}-${String(end)}`];
  });
  return [...whole].sort().concat(ranges);
}
