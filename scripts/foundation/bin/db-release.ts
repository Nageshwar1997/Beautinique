// `npm run db:release -- logs [--from <file>]` (D-400, D-479): the service's own release script,
// with the rest of the arguments.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

import { releaseCommandOf } from '../src/db-release.ts';

const root = resolve(import.meta.dirname, '../../..');
try {
  const { script, args } = releaseCommandOf(root, process.argv.slice(2));
  const run = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
  process.exitCode = run.status ?? 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
