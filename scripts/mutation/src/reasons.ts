import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { KernelPackage } from './kernel.ts';

/** A `Stryker disable` comment without its reason (docs/RULES.md RT-22). */
export interface ReasonProblem {
  file: string;
  line: number;
  text: string;
}

// The shortest reason that says something.
const MIN_REASON = 10;
const DISABLE = /(?:\/\/|\/\*)\s*Stryker\s+disable\b(.*)$/;

/**
 * The `Stryker disable` comments of a file that give no reason. A surviving mutant is either killed
 * by a test or left with a written reason next to it (RT-22, D-472):
 * `// Stryker disable next-line StringLiteral: <why the change makes no difference>`.
 */
export function reasonProblems(file: string, text: string): ReasonProblem[] {
  const problems: ReasonProblem[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    const found = DISABLE.exec(line);
    if (found === null) return;
    const rest = (found[1] ?? '').replace(/\*\/.*$/, '');
    const colon = rest.indexOf(':');
    const reason = colon < 0 ? '' : rest.slice(colon + 1).trim();
    if (reason.length < MIN_REASON) problems.push({ file, line: index + 1, text: line.trim() });
  });
  return problems;
}

/** The comments without a reason in the source of the given packages. */
export function packageReasonProblems(
  root: string,
  packages: readonly KernelPackage[],
): ReasonProblem[] {
  return packages.flatMap((pkg) => {
    const src = join(root, pkg.dir, 'src');
    return readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts'))
      .sort()
      .flatMap((file) =>
        reasonProblems(
          `${pkg.dir}/src/${file.replaceAll('\\', '/')}`,
          readFileSync(join(src, file), 'utf8'),
        ),
      );
  });
}
