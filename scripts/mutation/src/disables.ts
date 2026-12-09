import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { KernelPackage } from './kernel.ts';

/** A `Stryker disable` comment in the source of a kernel package (docs/RULES.md RT-22). */
export interface DisableComment {
  file: string;
  line: number;
  text: string;
}

const DISABLE = /(?:\/\/|\/\*)\s*Stryker\s+disable\b/;

/**
 * The `Stryker disable` comments of a file. A kernel package has none (RT-22, owner 2026-12-08,
 * D-472): each mutant is killed by a test, and code whose mutant no test can tell apart is written
 * another way, so that a report has nothing left out.
 */
export function disableComments(file: string, text: string): DisableComment[] {
  const comments: DisableComment[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (DISABLE.test(line)) comments.push({ file, line: index + 1, text: line.trim() });
  });
  return comments;
}

/** The `Stryker disable` comments in the source of the given packages. */
export function packageDisableComments(
  root: string,
  packages: readonly KernelPackage[],
): DisableComment[] {
  return packages.flatMap((pkg) => {
    const src = join(root, pkg.dir, 'src');
    return readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts'))
      .sort()
      .flatMap((file) =>
        disableComments(
          `${pkg.dir}/src/${file.replaceAll('\\', '/')}`,
          readFileSync(join(src, file), 'utf8'),
        ),
      );
  });
}
