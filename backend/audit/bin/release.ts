// The release step of the audit database from the laptop (D-400): `npm run db:release -- audit`.
import { readFileSync } from 'node:fs';
import { hostname } from 'node:os';

import { systemClock } from '@beautinique/shared-clock';

import { releaseAuditSchema, releaseTargetOf } from '../src/release.ts';

try {
  const target = releaseTargetOf(process.argv.slice(2), {
    env: process.env,
    readFile: (path) => readFileSync(path, 'utf8'),
  });
  const result = await releaseAuditSchema(target, {
    clock: systemClock,
    owner: `release-${hostname()}`,
  });
  console.log(`audit (${target.where}): ${result.kind}, fingerprint ${result.fingerprint}`);
  for (const change of result.changes) console.log(`  ${change}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
