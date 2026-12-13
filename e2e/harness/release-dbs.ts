// `npm run test:e2e`'s second step: the TEST databases of logs and audit at this code's schema,
// by their own release (D-400), as `npm run db:release` does on the laptop's own. Their release is
// never at the gateway's boot, so a gateway on a database not released does not start. Identity,
// notify and media release at their boot.
import { hostname } from 'node:os';

import { systemClock } from '@beautinique/shared-clock';

import { releaseAuditSchema } from '../../backend/audit/src/release.ts';
import { releaseLogsSchema } from '../../backend/logs/src/release.ts';
import { testDatabaseOf } from './setup.ts';

const run = { clock: systemClock, owner: `e2e-${hostname()}` };
for (const [service, release] of [
  ['logs', () => releaseLogsSchema(testDatabaseOf('logs', 'LOGS'), run)],
  ['audit', () => releaseAuditSchema(testDatabaseOf('audit', 'AUDIT'), run)],
] as const) {
  const result = await release();
  console.log(`${service} (test): ${result.kind}, fingerprint ${result.fingerprint}`);
}
