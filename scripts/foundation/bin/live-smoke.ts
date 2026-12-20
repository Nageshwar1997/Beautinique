// `npm run live:smoke`: the live smoke check's part with no account (docs/OPERATIONS.md §3 rule 9,
// D-524), after each release, from a checkout of the released commit. It only reads live: `GET`,
// `HEAD` and one `POST` the gateway refuses. One `Fail` makes the exit code 1.
import { LIVE_GATEWAY_ORIGIN } from '../../../packages/frontend/app-shell/src/hosting.ts';
import { ROOT } from '../src/constants/paths.ts';
import { liveAppsIn, liveSmoke, smokeLineText } from '../src/live-smoke.ts';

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
