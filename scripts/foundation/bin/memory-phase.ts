// One phase of the 512 MB measure, in the `tools` container on the measure's own network
// (infra/memory.compose.yaml, D-525); `npm run memory:measure` runs each in its turn. Never against
// live: its addresses are the measure's containers. Each phase prints one tagged line of JSON.
//   seed                          the logs and audit schemas, then the first Master: its setup code
//   boot                          the gateway's first /health 200 and first /ready 200
//   setup --token <code>          the Master's password and authenticator: its secret
//   steady|peak --secret <s> --after <step> --minutes <n> [--rate <r>]   a sign-in, then the load
import { hostname } from 'node:os';
import { parseArgs } from 'node:util';

import { releaseAuditSchema } from '../../../backend/audit/src/release.ts';
import { runMaster } from '../../../backend/identity/src/master.ts';
import { releaseLogsSchema } from '../../../backend/logs/src/release.ts';
import { systemClock } from '../../../packages/shared/clock/src/index.ts';
import {
  authenticator,
  loadLine,
  runLoad,
  setUpStaff,
  waitForBoot,
  type GatewayTarget,
  type LoadPlan,
} from '../src/memory-load.ts';
import { MEASURE_DATABASES, PEAK_PLAN, STEADY_RATE } from '../src/memory-measure.ts';

const env = process.env;
const need = (key: string): string => {
  const value = env[key];
  if (value === undefined || value === '') throw new Error(`${key} is missing`);
  return value;
};

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    token: { type: 'string' },
    secret: { type: 'string' },
    after: { type: 'string' },
    minutes: { type: 'string' },
    rate: { type: 'string' },
  },
});
const phase = positionals[0] ?? '';

const target = (): GatewayTarget => ({
  gateway: need('MEMORY_GATEWAY'),
  appOrigin: need('MEMORY_APP_ORIGIN'),
  edgeSecret: need('MEMORY_EDGE_SECRET'),
  appVersion: need('MEMORY_APP_VERSION'),
  clientIp: need('MEMORY_CLIENT_IP'),
});
const credentials = () => {
  const secret = values.secret ?? '';
  const after = Number(values.after ?? 'NaN');
  if (secret === '' || !Number.isInteger(after)) throw new Error('--secret and --after are needed');
  return {
    email: need('MEMORY_EMAIL'),
    password: need('MEMORY_PASSWORD'),
    codes: authenticator(secret, after),
  };
};
const minutes = (): number => {
  const value = Number(values.minutes ?? 'NaN');
  if (!(value > 0)) throw new Error('--minutes must be more than 0');
  return value;
};

const run = { clock: systemClock, owner: `memory-${hostname()}` };

switch (phase) {
  case 'seed': {
    const uri = need('MEMORY_MONGO_URI');
    await releaseLogsSchema({ where: 'development', uri, dbName: MEASURE_DATABASES.logs }, run);
    await releaseAuditSchema({ where: 'development', uri, dbName: MEASURE_DATABASES.audit }, run);
    const lines = await runMaster(
      { kind: 'setup', email: need('MEMORY_EMAIL') },
      { where: 'development', uri, dbName: MEASURE_DATABASES.identity },
      run,
    );
    const token = lines
      .map((line) => /^Setup code \(shown once\): (\S+)$/.exec(line)?.[1])
      .find(Boolean);
    if (token === undefined) throw new Error('The Master command gave no setup code');
    console.log(loadLine('seed', { token }));
    break;
  }
  case 'boot':
    console.log(loadLine('boot', await waitForBoot(target())));
    break;
  case 'setup': {
    const token = values.token ?? '';
    if (token === '') throw new Error('--token is needed');
    console.log(
      loadLine('setup', await setUpStaff(target(), { token, password: need('MEMORY_PASSWORD') })),
    );
    break;
  }
  case 'steady':
  case 'peak': {
    const given = credentials();
    const rate = values.rate === undefined ? STEADY_RATE : Number(values.rate);
    if (!(rate > 0)) throw new Error('--rate must be more than 0');
    const plan: LoadPlan =
      phase === 'steady'
        ? { rate, durationMs: minutes() * 60_000 }
        : { ...PEAK_PLAN, rate, durationMs: minutes() * 60_000 };
    const stats = await runLoad(target(), given, plan);
    console.log(loadLine(phase, { stats, lastStep: given.codes.lastStep }));
    break;
  }
  default:
    throw new Error(`Unknown phase "${phase}": seed, boot, setup, steady or peak`);
}
