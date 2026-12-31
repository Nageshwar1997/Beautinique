// `npm run memory:measure`: the 512 MB measure (docs/OPERATIONS.md §10, D-525), on the laptop only,
// on the Docker that `infra:use` picked; never against live. Each run: the measure's own MongoDB and
// Valkey, the Master's seed, the gateway's cold start, a minute idle, the usual load, then the worst
// moment, and everything taken away with its data. A run that stops does not stop the measure: the
// rest still run, a limit's rows come right after its runs, and each says how many runs finished.
// At the end §10's table rows and the judged limit's check against live's boot; one `Fail` (at the
// judged limit only, a run that stopped there too) makes the exit code 1.
//   --live-boot 9.5       live's boot in seconds, from Render's logs (needed with the judged limit)
//   --cpus 0.4,0.15       the CPU limits (0.4, 0.15 and 0.1 by default: only 0.4 is judged)
//   --rate 5              requests a second in states 3 and 4 (§10 judges at 5)
//   --runs 3              runs at each limit
//   --idle-seconds 60     --steady-minutes 10     --peak-minutes 2
import { spawn, spawnSync, type SpawnSyncOptions } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { ROOT } from '../src/constants/paths.ts';
import { dockerIsRunning, readComposeConfig } from '../src/infra.ts';
import { loadResultOf, type LoadStats } from '../src/memory-load.ts';
import {
  blueprintVars,
  buildManifestOf,
  calibrationLine,
  calibrationOf,
  coldStartOf,
  CPU_LIMITS,
  DEFAULT_SETTINGS,
  failCountOf,
  gatewayEnv,
  GATEWAY_PATHS,
  JUDGED_CPUS,
  masterVersion,
  MEASURE_COMPOSE_FILE,
  MEASURE_PROJECT,
  newFakeSecrets,
  oomKillsOf,
  rowLines,
  rowsOf,
  runLine,
  stateNumbersOf,
  tableLines,
  toolsEnv,
  type ContainerEnd,
  type MeasureSettings,
  type Row,
  type RunResult,
} from '../src/memory-measure.ts';
import { probeLinesOf } from '../src/memory-probe.ts';
import { sshEnv } from '../src/ssh.ts';

const { values } = parseArgs({
  options: {
    cpus: { type: 'string' },
    runs: { type: 'string' },
    'idle-seconds': { type: 'string' },
    'steady-minutes': { type: 'string' },
    'peak-minutes': { type: 'string' },
    rate: { type: 'string' },
    'live-boot': { type: 'string' },
  },
});
const positive = (text: string | undefined, fallback: number, name: string): number => {
  if (text === undefined) return fallback;
  const value = Number(text);
  if (!(value > 0)) throw new Error(`--${name} must be more than 0`);
  return value;
};
// Any limit but the judged one only looks (its rows are Tulna): to find the limit nearest live's.
const cpusList = values.cpus?.split(',').map((each) => each.trim());
if (cpusList?.some((each) => !/^(0\.\d+|[12](\.\d+)?)$/.test(each)) === true) {
  throw new Error(`--cpus is CPU limits like ${CPU_LIMITS.join(',')}`);
}
const settings: MeasureSettings = {
  cpus: cpusList ?? DEFAULT_SETTINGS.cpus,
  runs: Math.floor(positive(values.runs, DEFAULT_SETTINGS.runs, 'runs')),
  idleSeconds: positive(values['idle-seconds'], DEFAULT_SETTINGS.idleSeconds, 'idle-seconds'),
  steadyMinutes: positive(
    values['steady-minutes'],
    DEFAULT_SETTINGS.steadyMinutes,
    'steady-minutes',
  ),
  peakMinutes: positive(values['peak-minutes'], DEFAULT_SETTINGS.peakMinutes, 'peak-minutes'),
  rate: positive(values.rate, DEFAULT_SETTINGS.rate, 'rate'),
};
// The judged limit is judged only if it still matches live (Q-505), so it needs live's boot.
const liveBootMs =
  values['live-boot'] === undefined
    ? undefined
    : Math.round(positive(values['live-boot'], 0, 'live-boot') * 1000);
if (settings.cpus.includes(JUDGED_CPUS) && liveBootMs === undefined) {
  throw new Error(
    `CPU ${JUDGED_CPUS} is judged, so pass live's boot: in Render's logs, from "Running 'sh scripts/render/start.sh'" to "The gateway is listening.", the median of the last 10 boots in seconds, as --live-boot 9.5 (docs/OPERATIONS.md §10 rule 4).`,
  );
}

if (!dockerIsRunning()) {
  throw new Error(
    'Docker does not answer. On the secondary: `ping bq-infra.local`, then `npm run infra:status` (docs/OPERATIONS.md §1).',
  );
}

const git = (args: string[]): string =>
  spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
const commit = git(['rev-parse', '--short', 'HEAD']);
// The image is built from the working tree: a change to what the gateway's build reads, not yet in
// a commit, marks the table's commit with +.
const dirty =
  git(['status', '--porcelain', '--', ...GATEWAY_PATHS]) !== '' ||
  buildManifestOf(git(['show', 'HEAD:package.json'])) !==
    buildManifestOf(readFileSync(join(ROOT, 'package.json'), 'utf8'));
if (dirty)
  console.log("The gateway's code has changes not in a commit: the table's commit gets a +.");

const infra = readComposeConfig(['backend']).services ?? {};
const imageVars = {
  BQ_MEMORY_MONGO_IMAGE: infra['mongo']?.image ?? '',
  BQ_MEMORY_VALKEY_IMAGE: infra['valkey']?.image ?? '',
  BQ_MEMORY_NODE_VERSION: process.versions.node,
};
const vars = blueprintVars();
const appVersion = masterVersion();

/** Compose on the measure's own project, with a run's env (every key, since the file names them all). */
function composer(env: NodeJS.ProcessEnv) {
  const base = ['compose', '-f', MEASURE_COMPOSE_FILE, '-p', MEASURE_PROJECT];
  const options: SpawnSyncOptions = { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 ** 2 };
  const run = (args: string[], { allowFail = false } = {}): string => {
    const result = spawnSync('docker', [...base, ...args], { ...options, env: sshEnv(env) });
    if (result.status !== 0 && !allowFail) {
      throw new Error(
        `docker compose ${args.join(' ')} failed:\n${String(result.stderr).slice(-4000)}`,
      );
    }
    return String(result.stdout);
  };
  const runAsync = (args: string[]): Promise<string> =>
    new Promise((resolve, reject) => {
      const child = spawn('docker', [...base, ...args], { cwd: ROOT, env: sshEnv(env) });
      let out = '';
      let err = '';
      child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
      child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString()));
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve(out);
        else reject(new Error(`docker compose ${args.join(' ')} failed:\n${err.slice(-4000)}`));
      });
    });
  const docker = (args: string[], { allowFail = false } = {}): string => {
    const result = spawnSync('docker', args, { ...options, env: sshEnv(env) });
    if (result.status !== 0 && !allowFail) {
      throw new Error(`docker ${args.join(' ')} failed:\n${String(result.stderr).slice(-2000)}`);
    }
    return String(result.stdout);
  };
  return { run, runAsync, docker };
}

const envOf = (cpus: string) => {
  const secrets = newFakeSecrets();
  return {
    env: {
      ...process.env,
      ...imageVars,
      ...gatewayEnv(vars, secrets),
      ...toolsEnv(secrets, appVersion),
      BQ_MEMORY_CPUS: cpus,
    },
  };
};

const PHASE = [
  'run',
  '--rm',
  '--no-deps',
  'tools',
  'node',
  'scripts/foundation/bin/memory-phase.ts',
];
const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
const stamp = () => new Date().toTimeString().slice(0, 8);

interface PhaseResults {
  seed: { token: string };
  boot: { healthAt: string; readyAt: string };
  setup: { secret: string; lastStep: number };
  steady: { stats: LoadStats; lastStep: number };
  peak: { stats: LoadStats; lastStep: number };
}

function resultOf<P extends keyof PhaseResults>(output: string, phase: P): PhaseResults[P] {
  const result = loadResultOf(output, phase);
  if (result === undefined)
    throw new Error(`The ${phase} phase gave no result:\n${output.slice(-2000)}`);
  return result as PhaseResults[P];
}

function containerEndOf(docker: ReturnType<typeof composer>['docker'], id: string): ContainerEnd {
  const [stateJson = '{}', restarts = '0'] = docker([
    'inspect',
    '--format',
    '{{json .State}}|{{.RestartCount}}',
    id,
  ])
    .trim()
    .split('|');
  const state = JSON.parse(stateJson) as { Running?: boolean; OOMKilled?: boolean };
  const read = (file: string) =>
    docker(['exec', id, 'cat', `/sys/fs/cgroup/${file}`], { allowFail: true }).trim();
  const peak = Number(read('memory.peak'));
  return {
    running: state.Running === true,
    oomKilled: state.OOMKilled === true,
    restarts: Number(restarts),
    peakMb: Number.isFinite(peak) ? Math.round((peak / 1024 ** 2) * 10) / 10 : 0,
    oomKills: oomKillsOf(read('memory.events')),
  };
}

async function measureRun(cpus: string, run: number): Promise<RunResult> {
  const { env } = envOf(cpus);
  const { run: compose, runAsync, docker } = composer(env);
  const say = (text: string): void => {
    console.log(`${stamp()} [cpus ${cpus}, run ${String(run)}] ${text}`);
  };
  // Every container of the project, the runner's one-off ones too, then the network and the data.
  const clean = (): void => {
    const left = docker(
      ['ps', '--all', '--quiet', '--filter', `label=com.docker.compose.project=${MEASURE_PROJECT}`],
      { allowFail: true },
    )
      .split(/\s+/)
      .filter(Boolean);
    if (left.length > 0) docker(['rm', '--force', ...left], { allowFail: true });
    compose(['down', '--volumes', '--remove-orphans'], { allowFail: true });
  };
  clean();
  try {
    say('MongoDB and Valkey');
    compose(['up', '--detach', '--wait', '--wait-timeout', '180', 'mongo', 'valkey']);
    say('seed: the logs and audit schemas, the first Master');
    const { token } = resultOf(compose([...PHASE, 'seed']), 'seed');
    say('cold start');
    const booting = runAsync([...PHASE, 'boot']);
    compose(['up', '--detach', '--no-deps', 'gateway']);
    const id = compose(['ps', '--all', '--quiet', 'gateway']).trim();
    // A gateway that stops while it boots (its config, say) ends the run at once.
    const bootState = { done: false };
    const stopped = (async () => {
      while (!bootState.done) {
        await sleep(2_000);
        const running = docker(['inspect', '--format', '{{.State.Running}}', id], {
          allowFail: true,
        }).trim();
        if (running !== 'true') throw new Error('The gateway stopped while it booted.');
      }
    })();
    const boot = resultOf(
      await Promise.race([booting, stopped.then(() => '')]).finally(() => {
        bootState.done = true;
      }),
      'boot',
    );
    const startedAt = docker(['inspect', '--format', '{{.State.StartedAt}}', id]).trim();
    const { healthMs, readyMs } = coldStartOf(startedAt, boot);
    say(`health ${String(healthMs)} ms, ready ${String(readyMs)} ms; the Master's setup`);
    const setup = resultOf(compose([...PHASE, 'setup', '--token', token]), 'setup');
    const window = (): void => {
      compose(['kill', '--signal', 'SIGUSR2', 'gateway']);
    };
    window();
    say(`idle, ${String(settings.idleSeconds)} s`);
    await sleep(settings.idleSeconds * 1000);
    window();
    say(`usual load, ${String(settings.steadyMinutes)} min`);
    const steady = resultOf(
      compose([
        ...PHASE,
        'steady',
        '--secret',
        setup.secret,
        '--after',
        String(setup.lastStep),
        '--minutes',
        String(settings.steadyMinutes),
        '--rate',
        String(settings.rate),
      ]),
      'steady',
    );
    window();
    say(`worst moment, ${String(settings.peakMinutes)} min`);
    const peak = resultOf(
      compose([
        ...PHASE,
        'peak',
        '--secret',
        setup.secret,
        '--after',
        String(steady.lastStep),
        '--minutes',
        String(settings.peakMinutes),
        '--rate',
        String(settings.rate),
      ]),
      'peak',
    );
    window();
    await sleep(2_000);
    const container = containerEndOf(docker, id);
    const states = stateNumbersOf(
      probeLinesOf(compose(['logs', '--no-color', '--no-log-prefix', 'gateway'])),
    );
    const result: RunResult = {
      cpus,
      run,
      healthMs,
      readyMs,
      states,
      steady: steady.stats,
      peak: peak.stats,
      container,
    };
    say(runLine(result));
    return result;
  } catch (error) {
    const tail = compose(['logs', '--no-color', '--tail', '60', 'gateway'], { allowFail: true });
    console.error(`The gateway's last lines:\n${tail}`);
    throw error;
  } finally {
    clean();
  }
}

const minutes =
  settings.cpus.length *
  settings.runs *
  (settings.idleSeconds / 60 + settings.steadyMinutes + settings.peakMinutes + 2);
console.log(
  `Memory measure: CPU ${settings.cpus.join(' and ')}, ${String(settings.runs)} run(s) each, about ${String(Math.ceil(minutes))} minutes after the image's build.`,
);
{
  const { env } = envOf(settings.cpus[0] ?? '0.1');
  const result = spawnSync(
    'docker',
    ['compose', '-f', MEASURE_COMPOSE_FILE, '-p', MEASURE_PROJECT, 'build', 'gateway'],
    { cwd: ROOT, env: sshEnv(env), stdio: 'inherit' },
  );
  if (result.status !== 0) throw new Error('The image of the measure did not build.');
}

// The laptop's own date (India), as the docs write dates.
const source = () => ({
  date: new Date().toLocaleDateString('en-CA'),
  commit: dirty ? `${commit}+` : commit,
});
const results: RunResult[] = [];
const rows: Row[] = [];
let dockerAnswers = true;
for (const cpus of settings.cpus) {
  for (let run = 1; run <= settings.runs && dockerAnswers; run += 1) {
    try {
      results.push(await measureRun(cpus, run));
    } catch (error) {
      console.error(`${stamp()} [cpus ${cpus}, run ${String(run)}] stopped:`, error);
      // With no Docker (the secondary asleep, say) every later run would only wait and stop too.
      dockerAnswers = dockerIsRunning();
      if (!dockerAnswers) console.error('Docker does not answer: no more runs.');
    }
  }
  const limitRows = rowsOf(results, cpus, {
    rate: settings.rate,
    liveBootMs,
    runs: settings.runs,
  });
  rows.push(...limitRows);
  if (limitRows.length === 0) console.log(`\nNo run finished at CPU ${cpus}.\n`);
  else if (cpus !== settings.cpus.at(-1)) {
    console.log(`\nThe rows at CPU ${cpus} (the whole table comes at the end):\n`);
    for (const line of rowLines(limitRows, source())) console.log(line);
    console.log('');
  }
}
console.log(
  `\ndocs/OPERATIONS.md §10's table (median (worst) of ${String(settings.runs)} run(s)):\n`,
);
for (const line of tableLines(rows, source())) console.log(line);
if (liveBootMs !== undefined) {
  const calibrations = settings.cpus.flatMap(
    (cpus) => calibrationOf(results, cpus, liveBootMs) ?? [],
  );
  console.log(`\n${calibrationLine(calibrations)}`);
}
const failed = failCountOf(rows, settings.cpus);
console.log(failed === 0 ? '\nNo Fail.' : `\n${String(failed)} Fail.`);
process.exitCode = failed > 0 ? 1 : 0;
