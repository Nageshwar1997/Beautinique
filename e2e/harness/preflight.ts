// Playwright's global setup, after the gateway is up: the gateway knows each app's TEST secret. A
// laptop's `.env.test` is made once and then kept (`env-files.ts` never opens it), so one made
// before its `.env.example` last changed holds older TEST values, and every call of the flow
// would come back a bare 403. This says so, and what to do, before any test runs. Then the run
// starts from no rate-limit counts (rate-limits.ts).
import { EDGE_SECRET_HEADER } from '../../scripts/foundation/src/vercel-config.ts';
import { clearRateLimits } from './rate-limits.ts';
import { APP_PORTS, GATEWAY_ORIGIN, edgeSecretOf } from './setup.ts';

export default async function preflight(): Promise<void> {
  for (const app of Object.keys(APP_PORTS)) {
    const answer = await fetch(`${GATEWAY_ORIGIN}/ready`, {
      headers: { [EDGE_SECRET_HEADER]: edgeSecretOf(app) },
    });
    if (answer.status === 403) {
      throw new Error(
        `The gateway does not know the TEST secret of ${app}: backend/gateway/.env.test is older ` +
          'than the [TEST] section of its .env.example. Remove the .env.test files older than ' +
          'their .env.example, then run `node scripts/foundation/bin/env-files.ts test` (TEST ' +
          'values are fake, and all of them are in git).',
      );
    }
  }
  await clearRateLimits();
}
