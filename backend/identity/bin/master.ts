// The laptop's Master command (D-488, D-491): `npm run identity:master -- setup <email>`, `renew` or
// `reset`, and `--from <file>` for live. A setup code shows only in this terminal.
import { readFileSync } from 'node:fs';
import { hostname } from 'node:os';

import { systemClock } from '@beautinique/shared-clock';

import { masterArgsOf, runMaster } from '../src/master.ts';

try {
  const { command, target } = masterArgsOf(process.argv.slice(2), {
    readFile: (path) => readFileSync(path, 'utf8'),
  });
  const lines = await runMaster(command, target, {
    clock: systemClock,
    owner: `master-${hostname()}`,
  });
  console.log(`identity (${target.where}): ${command.kind}`);
  for (const line of lines) console.log(`  ${line}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
