// `npm run live:smoke`: the live smoke check's part with no account (docs/OPERATIONS.md §3 rule 9,
// D-524), after each release, from a checkout of the released commit. It only reads live: `GET`,
// `HEAD` and one `POST` the gateway refuses. One `Fail` makes the exit code 1.
import { spawnSync } from 'node:child_process';

import { LIVE_GATEWAY_ORIGIN } from '../../../packages/frontend/app-shell/src/hosting.ts';
import { ROOT } from '../src/constants/paths.ts';
import {
  expectedGatewayCommit,
  gatewayCommitText,
  liveAppsIn,
  liveSmoke,
  smokeLineText,
} from '../src/live-smoke.ts';
import { readBlueprint } from '../src/memory-measure.ts';

const apps = liveAppsIn(ROOT);
console.log(`Live smoke: the gateway ${LIVE_GATEWAY_ORIGIN} and ${String(apps.length)} app(s).`);
const { asleep, lines } = await liveSmoke({ gatewayOrigin: LIVE_GATEWAY_ORIGIN, apps });
for (const line of lines) console.log(smokeLineText(line));
const count = (outcome: string) => lines.filter((line) => line.outcome === outcome).length;
console.log(
  asleep
    ? 'Stopped: the server is asleep.'
    : `${String(count('pass'))} pass, ${String(count('fail'))} fail, ${String(count('warn'))} warn.`,
);
process.exitCode = asleep || count('fail') > 0 ? 1 : 0;
if (!asleep) {
  const git = (args: string[]): string => {
    const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`git ${String(args[0])} failed: ${result.stderr}`);
    return result.stdout.trim();
  };
  const web = readBlueprint().services?.find(({ type }) => type === 'web');
  const expected = expectedGatewayCommit(web?.buildFilter, git);
  console.log(gatewayCommitText(git(['rev-parse', 'HEAD']), expected));
}
