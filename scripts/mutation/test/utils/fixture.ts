import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { KERNEL_PACKAGES } from '../../src/kernel.ts';

/** A made-up repository with every kernel package's `src`, and a `bq-mutation`-ready temp folder. */
export function fixtureRepo(files: Record<string, string> = {}): { root: string; temp: string } {
  // Its real path: the CLI runs Stryker in the copy's real path (a short or linked temp folder is not).
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'bq-mutation-test-')));
  const root = join(temp, 'repo');
  for (const pkg of KERNEL_PACKAGES) {
    write(root, `${pkg.dir}/src/index.ts`, "export const name = 'x';\n");
  }
  mkdirSync(join(root, 'node_modules'), { recursive: true });
  for (const [path, text] of Object.entries(files)) write(root, path, text);
  return { root, temp };
}

export function write(root: string, path: string, text: string): void {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}
