// The 512 MB measure (docs/OPERATIONS.md §10, D-525), on the laptop only, never against live:
// `npm run memory:measure` starts a compose project of its own (infra/memory.compose.yaml) on the
// Docker that `infra:use` picked: the gateway built and started as Render does, in 512 MB with no
// swap and a CPU limit, its own empty MongoDB and Valkey, and the load runner on the same network,
// which has no way out. Every value of its env is made here: fake, and new for each run; no env
// file is read. This file holds the parts the tests check: the env, the numbers of a run from the
// probe's and the runner's lines, the median and the worst of the runs, the check of the judged CPU
// limit against live's boot, the verdict and the table.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse } from 'yaml';

import { generateVapidKeys } from '../../../backend/notify/src/push/webpush.ts';
import { generateSealingKeyPair } from '../../../packages/backend/crypto/src/break-glass.ts';
import { newKeyText, randomToken } from '../../../packages/backend/crypto/src/index.ts';
import { ROOT } from './constants/paths.ts';
import type { LoadStats } from './memory-load.ts';
import type { LoopWindow, MemorySample, ProbeLine } from './memory-probe.ts';
import { BLUEPRINT_FILE, blueprintEnv, type Blueprint, type EnvVar } from './production-env.ts';

/** The measure's own compose project: never the development one, so no development data is touched. */
export const MEASURE_PROJECT = 'beautinique-memory';
export const MEASURE_COMPOSE_FILE = join(ROOT, 'infra', 'memory.compose.yaml');

/**
 * The judged CPU limit (RT-31, Q-505): the laptop's limit whose cold start matches live's, since the
 * laptop's CPU is slower than Render's at the same quota. It is checked against live's boot on each
 * measure and changed (with §10's table) when the two are more than CALIBRATION_GAP apart.
 */
export const JUDGED_CPUS = '0.4';
/** The limits of a measure: the judged one, then Render's own (0.15) and 0.1, which only compare. */
export const CPU_LIMITS = [JUDGED_CPUS, '0.15', '0.1'] as const;
/** How far, as a share of live's boot, the judged limit's cold start may be from it. */
export const CALIBRATION_GAP = 0.3;

/** The usual load (§10 rule 2): 5 requests a second. */
export const STEADY_RATE = 5;
/** The worst moment of today (D-525 rule 1): the usual load, and 2 password sign-ins at once every 30 s. */
export const PEAK_PLAN = { rate: STEADY_RATE, burstEveryMs: 30_000, burst: 2 } as const;

export interface MeasureSettings {
  cpus: readonly string[];
  runs: number;
  idleSeconds: number;
  steadyMinutes: number;
  peakMinutes: number;
  /** Requests a second in states 3 and 4; §10 judges at 5, a lower one only looks. */
  rate: number;
}

/** §10's measure: 3 runs at each CPU limit, a minute idle, 10 minutes of load, 2 at the worst. */ export const DEFAULT_SETTINGS: MeasureSettings =
  Object.freeze({
    cpus: CPU_LIMITS,
    runs: 3,
    rate: STEADY_RATE,
    idleSeconds: 60,
    steadyMinutes: 10,
    peakMinutes: 2,
  });

/**
 * The limits a run at the judged CPU fails at (D-525 rule 4): docs/ARCHITECTURE.md §9's alarm (400 MB of
 * usual RSS) and its heavy stop (450 MB), and its p95 targets: a read with no CDN 800 ms, a
 * password sign-in 3 s, a cold start 90 s.
 */
export const LIMITS = Object.freeze({
  rssUsualMb: 400,
  rssPeakMb: 450,
  readP95Ms: 800,
  signInP95Ms: 3_000,
  coldStartMs: 90_000,
});

/** The services' database names, as live has them (render.yaml). */
export const MEASURE_DATABASES = Object.freeze({
  logs: 'bq_logs',
  notify: 'bq_notify',
  audit: 'bq_audit',
  identity: 'bq_identity',
  media: 'bq_media',
  logistics: 'bq_logistics',
  catalog: 'bq_catalog',
});

/** Where the gateway, MongoDB and Valkey are on the measure's network. */
export const MEASURE_HOSTS = Object.freeze({
  gateway: 'http://gateway:10000',
  mongo: 'mongodb://mongo:27017/?replicaSet=rs0',
  valkey: 'redis://valkey:6379',
});

/** The app the runner calls as, its made-up origin, the Master's email and the client's IP. */
export const MEASURE_APP_ORIGIN = 'https://master.memory.invalid';
export const MEASURE_EMAIL = 'memory.check@example.com';
/** TEST-NET-3 (RFC 5737): an address that is no one's. */
export const MEASURE_CLIENT_IP = '203.0.113.7';

/** The run's own fake secrets, new each run. */
export interface FakeSecrets {
  appSecret: string;
  password: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  blindKeys: string;
  fieldKeys: string;
  /** The public key of a pair whose private one nobody keeps (SR-097). */
  holdKey: string;
}

/** A run's secrets: random, and a VAPID pair of P-256, so the boot's checks take them as live. */
export function newFakeSecrets(): FakeSecrets {
  const vapid = generateVapidKeys();
  return {
    appSecret: randomToken(32),
    password: `Memory-${randomToken(18)}`,
    vapidPublicKey: vapid.publicKey,
    vapidPrivateKey: vapid.privateKey,
    blindKeys: newKeyText('m1'),
    fieldKeys: newKeyText('m2'),
    holdKey: generateSealingKeyPair('m3').publicKey,
  };
}

const mongoUri = (): string => MEASURE_HOSTS.mongo;

/**
 * The fake value of each live key that render.yaml keeps on Render (`sync: false`). A key live
 * gains has none here, and the measure stops until it does (the test checks every key).
 */
export const FAKE_VALUES: Readonly<Record<string, (secrets: FakeSecrets) => string>> =
  Object.freeze({
    GATEWAY_APP_ORIGINS: () => `master=${MEASURE_APP_ORIGIN}`,
    GATEWAY_APP_SECRETS: (secrets) => `master=${secrets.appSecret}`,
    LOGS_MONGO_URI: mongoUri,
    NOTIFY_MONGO_URI: mongoUri,
    NOTIFY_RELEASE_MONGO_URI: mongoUri,
    NOTIFY_EMAIL_KEY: () => 'xkeysib-memory-check-fake-key',
    NOTIFY_EMAIL_SENDER: () => 'alerts@example.com',
    NOTIFY_ALERT_EMAIL: () => 'owner@example.com',
    NOTIFY_VAPID_PUBLIC_KEY: (secrets) => secrets.vapidPublicKey,
    NOTIFY_VAPID_PRIVATE_KEY: (secrets) => secrets.vapidPrivateKey,
    NOTIFY_VAPID_SUBJECT: () => MEASURE_APP_ORIGIN,
    NOTIFY_HOLD_PUBLIC_KEY: (secrets) => secrets.holdKey,
    AUDIT_MONGO_URI: mongoUri,
    IDENTITY_MONGO_URI: mongoUri,
    IDENTITY_RELEASE_MONGO_URI: mongoUri,
    IDENTITY_BLIND_KEYS: (secrets) => secrets.blindKeys,
    IDENTITY_FIELD_KEYS: (secrets) => secrets.fieldKeys,
    IDENTITY_HOLD_PUBLIC_KEY: (secrets) => secrets.holdKey,
    MEDIA_MONGO_URI: mongoUri,
    MEDIA_RELEASE_MONGO_URI: mongoUri,
    MEDIA_STORAGE_ENDPOINT: () => 'https://s3.memory.invalid',
    MEDIA_STORAGE_REGION: () => 'eu-central-003',
    MEDIA_STORAGE_BUCKET: () => 'bq-memory-check',
    MEDIA_STORAGE_KEY_ID: () => 'memory-check-key-id',
    MEDIA_STORAGE_SECRET: () => 'memory-check-fake-secret',
    MEDIA_CLOUDINARY_CLOUD_NAME: () => 'bq-memory-check',
    MEDIA_CLOUDINARY_API_KEY: () => '123456789012345',
    MEDIA_CLOUDINARY_API_SECRET: () => 'memoryCheckFakeApiSecret01',
    LOGISTICS_MONGO_URI: mongoUri,
    LOGISTICS_RELEASE_MONGO_URI: mongoUri,
    CATALOG_MONGO_URI: mongoUri,
    CATALOG_RELEASE_MONGO_URI: mongoUri,
    CATALOG_HOLD_PUBLIC_KEY: (secrets) => secrets.holdKey,
  });

export function readBlueprint(root = ROOT): Blueprint {
  return parse(readFileSync(join(root, BLUEPRINT_FILE), 'utf8')) as Blueprint;
}

/**
 * The gateway's env, key by key as render.yaml has it: a plain value as it is, the Key Value's
 * address as the measure's Valkey, and every kept secret a fake of this run.
 */
export function gatewayEnv(
  envVars: readonly EnvVar[],
  secrets: FakeSecrets,
): Record<string, string> {
  const env: Record<string, string> = {};
  const missing: string[] = [];
  for (const variable of envVars) {
    if (typeof variable.value === 'string') env[variable.key] = variable.value;
    else if (variable.fromService !== undefined) env[variable.key] = MEASURE_HOSTS.valkey;
    else {
      const fake = FAKE_VALUES[variable.key];
      if (fake === undefined) missing.push(variable.key);
      else env[variable.key] = fake(secrets);
    }
  }
  if (missing.length > 0) {
    throw new Error(`The measure has no fake value of ${missing.join(', ')} (FAKE_VALUES).`);
  }
  return env;
}

/** The runner's env: where the gateway is, what the app's site sends, and the Master's sign-in. */
export function toolsEnv(secrets: FakeSecrets, appVersion: string): Record<string, string> {
  return {
    MEMORY_GATEWAY: MEASURE_HOSTS.gateway,
    MEMORY_MONGO_URI: MEASURE_HOSTS.mongo,
    MEMORY_APP_ORIGIN: MEASURE_APP_ORIGIN,
    MEMORY_EDGE_SECRET: secrets.appSecret,
    MEMORY_APP_VERSION: appVersion,
    MEMORY_CLIENT_IP: MEASURE_CLIENT_IP,
    MEMORY_EMAIL: MEASURE_EMAIL,
    MEMORY_PASSWORD: secrets.password,
  };
}

/** The states of a run, in the order of the probe's windows after the first (boot and setup). */
export const STATES = ['idle', 'steady', 'peak'] as const;
export type StateName = (typeof STATES)[number];

/** One state's numbers from the probe: memory in MB, the event loop's p99 in ms, CPU in % of a core. */
export interface StateNumbers {
  rssUsualMb: number;
  rssPeakMb: number;
  heapPeakMb: number;
  loopP99Ms: number;
  cpuPercent: number;
  samples: number;
}

const tenths = (value: number): number => Math.round(value * 10) / 10;

/**
 * The numbers of each state from the probe's lines: its window is the time between two window
 * lines (window 1 ends with the setup, then idle, steady and peak), and its memory the samples in
 * it. A state's peak RSS is the highest sample, and at the end of the run the kernel's own peak.
 */
export function stateNumbersOf(lines: readonly ProbeLine[]): Record<StateName, StateNumbers> {
  const windows = lines.filter((line): line is LoopWindow => line.kind === 'window');
  const samples = lines.filter((line): line is MemorySample => line.kind === 'sample');
  if (windows.length < STATES.length + 1) {
    throw new Error(
      `The probe gave ${String(windows.length)} window lines, not ${String(STATES.length + 1)}: did the gateway stop?`,
    );
  }
  const result = {} as Record<StateName, StateNumbers>;
  STATES.forEach((state, position) => {
    const from = Date.parse((windows[position] as LoopWindow).at);
    const window = windows[position + 1] as LoopWindow;
    const to = Date.parse(window.at);
    const inside = samples.filter((sample) => {
      const at = Date.parse(sample.at);
      return at > from && at <= to;
    });
    if (inside.length === 0)
      throw new Error(`The probe gave no memory line in the ${state} state.`);
    let rssSum = 0;
    let rssPeak = 0;
    let heapPeak = 0;
    for (const sample of inside) {
      rssSum += sample.rssMb;
      rssPeak = Math.max(rssPeak, sample.rssMb);
      heapPeak = Math.max(heapPeak, sample.heapUsedMb);
    }
    if (state === 'peak') rssPeak = Math.max(rssPeak, (inside.at(-1) as MemorySample).maxRssMb);
    result[state] = {
      rssUsualMb: tenths(rssSum / inside.length),
      rssPeakMb: tenths(rssPeak),
      heapPeakMb: tenths(heapPeak),
      loopP99Ms: window.loopP99Ms,
      cpuPercent: window.cpuPercent,
      samples: inside.length,
    };
  });
  return result;
}

/** What Docker says of the gateway's container at the end of a run. */
export interface ContainerEnd {
  running: boolean;
  oomKilled: boolean;
  restarts: number;
  /** cgroup's `memory.peak` (file cache too), in MB. */
  peakMb: number;
  /** cgroup's `memory.events`: how often the kernel killed for memory. */
  oomKills: number;
}

/** `oom_kill <n>` of cgroup's memory.events. */
export function oomKillsOf(events: string): number {
  const match = /^oom_kill (\d+)$/m.exec(events);
  return match === null ? 0 : Number(match[1]);
}

export interface RunResult {
  cpus: string;
  run: number;
  /** From the container's start to the first `/health` 200, and to the first `/ready` 200. */
  healthMs: number;
  readyMs: number;
  states: Record<StateName, StateNumbers>;
  steady: LoadStats;
  peak: LoadStats;
  container: ContainerEnd;
}

/** The cold start of a run, from the container's start and the runner's first answers. */
export function coldStartOf(
  startedAt: string,
  boot: { healthAt: string; readyAt: string },
): { healthMs: number; readyMs: number } {
  const start = Date.parse(startedAt);
  return {
    healthMs: Date.parse(boot.healthAt) - start,
    readyMs: Date.parse(boot.readyAt) - start,
  };
}

/** The median and the worst (the highest) of numbers: both are shown, the worst is judged. */
export interface Spread {
  median: number;
  worst: number;
}

export function spreadOf(values: readonly number[]): Spread {
  if (values.length === 0) return { median: 0, worst: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? (sorted[middle] as number)
      : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
  return { median: tenths(median), worst: tenths(sorted.at(-1) as number) };
}

export type Outcome = 'Pass' | 'Fail' | 'Tulna';

/** A row of §10's table: one state at one CPU limit, its numbers over the runs and its verdict. */
export interface Row {
  state: '1' | '2' | '3' | '4';
  title: string;
  cpus: string;
  rssUsual?: Spread;
  rssPeak?: Spread;
  heapPeak?: Spread;
  loopP99?: Spread;
  /** The times the row is judged on: the cold start's, or each class's p95. */
  times: { label: string; spread: Spread; limitMs?: number }[];
  oom: number;
  unavailable: number;
  /** Calls with no answer: timed out, a network error, or dropped past the most in flight. */
  noAnswer: number;
  outcome: Outcome;
  reasons: string[];
}

const p95 = (stats: LoadStats, kind: 'read' | 'signIn'): number => stats.classes[kind]?.p95Ms ?? 0;
const noAnswerOf = (stats: LoadStats): number =>
  stats.timeouts + stats.networkErrors + stats.dropped;

const refusedParts = (refused: Record<string, number>): string[] =>
  Object.entries(refused).map(([status, count]) => `${status} (${String(count)})`);

/** What each class of a phase was refused with, for the run's log: `read 401 (12); open 429 (1)`. */
export function refusedText(stats: LoadStats): string {
  const classes = Object.entries(stats.classes)
    .filter(([, { refused }]) => Object.keys(refused).length > 0)
    .map(([kind, { refused }]) => `${kind} ${refusedParts(refused).join(', ')}`);
  return classes.length > 0 ? classes.join('; ') : 'none';
}

/**
 * A finished run's numbers for the log: its p95 and its OOM kills too, so a stop later in the
 * measure loses none of them.
 */
export function runLine({ states, container, steady, peak }: RunResult): string {
  return [
    `RSS usual ${String(states.steady.rssUsualMb)} MB, peak ${String(states.peak.rssPeakMb)} MB; container peak ${String(container.peakMb)} MB`,
    `p95 usual read ${String(p95(steady, 'read'))} ms, worst read ${String(p95(peak, 'read'))} ms, sign-in ${String(p95(peak, 'signIn'))} ms`,
    `OOM kills ${String(container.oomKills)}, restarts ${String(container.restarts)}`,
    `CPU (% of a core) idle ${String(states.idle.cpuPercent)}, usual ${String(states.steady.cpuPercent)}, worst ${String(states.peak.cpuPercent)}`,
    `statuses steady ${JSON.stringify(steady.byStatus)}, peak ${JSON.stringify(peak.byStatus)}`,
    `refused steady: ${refusedText(steady)}, peak: ${refusedText(peak)}`,
  ].join('; ');
}

/**
 * Why a judged class was no real load: a refusal is quick and light, so it would make the row look
 * better than live. A 503 has its own column and rule (D-525 rule 4). The open routes are not
 * judged: `/ping` and `/wake` may refuse a call of a healthy run, whose load is just their limit
 * of 30 a minute (SR-089).
 */
function unmeasured(
  phases: readonly LoadStats[],
  kind: 'read' | 'signIn',
  label: string,
): string[] {
  if (phases.some((stats) => (stats.classes[kind]?.count ?? 0) === 0)) {
    return [`no ${label} was sent`];
  }
  const total: Record<string, number> = {};
  for (const stats of phases) {
    for (const [status, count] of Object.entries(stats.classes[kind]?.refused ?? {})) {
      if (status !== '503') total[status] = (total[status] ?? 0) + count;
    }
  }
  return refusedParts(total).map((part) => `${label} answered ${part}`);
}

/** A limit's cold start (the median of its runs' first `/health` 200) against live's boot. */
export interface Calibration {
  cpus: string;
  laptopMs: number;
  liveMs: number;
  /** (laptop - live) / live: below 0 the laptop boots faster. */
  gap: number;
}

/**
 * Live's boot (Render's logs: `Running 'sh scripts/render/start.sh'` to "The gateway is listening.")
 * against each limit's cold start on the laptop (Q-505).
 */
export function calibrationOf(
  results: readonly RunResult[],
  cpus: string,
  liveBootMs: number,
): Calibration | undefined {
  const runs = results.filter((result) => result.cpus === cpus);
  if (runs.length === 0) return undefined;
  const laptopMs = spreadOf(runs.map((run) => run.healthMs)).median;
  return { cpus, laptopMs, liveMs: liveBootMs, gap: (laptopMs - liveBootMs) / liveBootMs };
}

const percentOf = (gap: number): string => {
  const percent = Math.round(gap * 100);
  return `${percent > 0 ? '+' : ''}${String(percent)}%`;
};

/** The calibration line under §10's table: each limit's cold start against live's, the nearest named. */
export function calibrationLine(calibrations: readonly Calibration[]): string {
  const [first] = calibrations;
  if (first === undefined) return '';
  const nearest = calibrations.reduce((best, each) =>
    Math.abs(each.gap) < Math.abs(best.gap) ? each : best,
  );
  const parts = calibrations.map(
    (each) =>
      `${each.cpus}: ${String(tenths(each.laptopMs / 1000))} s (${percentOf(each.gap)}${each.cpus === JUDGED_CPUS ? ', judged' : ''})`,
  );
  return `Calibration (Q-505): live's boot ${String(tenths(first.liveMs / 1000))} s; the laptop's cold start (health, median) at ${parts.join('; ')}. Nearest live: ${nearest.cpus}.`;
}

export interface RowOptions {
  /** Requests a second of states 3 and 4 (the title says it). */
  rate?: number;
  /** Live's boot in ms: the judged limit's rows need it, to check the limit still matches live. */
  liveBootMs?: number | undefined;
  /** The runs that were to be measured: with fewer finished, every row says so (and fails, judged). */
  runs?: number;
}

/** The rows of one CPU limit from its runs, judged at the judged limit only (RT-31, Q-505). */
export function rowsOf(
  results: readonly RunResult[],
  cpus: string,
  { rate = STEADY_RATE, liveBootMs, runs: planned = 0 }: RowOptions = {},
): Row[] {
  const runs = results.filter((result) => result.cpus === cpus);
  if (runs.length === 0) return [];
  if (cpus === JUDGED_CPUS && liveBootMs === undefined) {
    throw new Error("The judged limit's rows need live's boot (--live-boot), to check the limit.");
  }
  const of = (pick: (run: RunResult) => number): Spread => spreadOf(runs.map(pick));
  const oom = runs.filter(
    (run) => run.container.oomKilled || run.container.oomKills > 0 || !run.container.running,
  ).length;
  const restarts = runs.reduce((sum, run) => sum + run.container.restarts, 0);
  const memoryRow = (
    state: '1' | '3' | '4',
    title: string,
    name: StateName,
    times: Row['times'],
    unavailable: number,
    noAnswer: number,
    usualJudged: boolean,
  ): Row => {
    const row: Row = {
      state,
      title,
      cpus,
      rssUsual: of((run) => run.states[name].rssUsualMb),
      rssPeak: of((run) => run.states[name].rssPeakMb),
      heapPeak: of((run) => run.states[name].heapPeakMb),
      loopP99: of((run) => run.states[name].loopP99Ms),
      times,
      oom: oom + restarts,
      unavailable,
      noAnswer,
      outcome: 'Pass',
      reasons: [],
    };
    if (usualJudged && (row.rssUsual?.worst ?? 0) > LIMITS.rssUsualMb) {
      row.reasons.push(`usual RSS over ${String(LIMITS.rssUsualMb)} MB`);
    }
    return row;
  };
  const rows: Row[] = [
    memoryRow('1', 'Boot ke baad khaali', 'idle', [], 0, 0, true),
    {
      state: '2',
      title: 'Cold start',
      cpus,
      times: [
        { label: 'health', spread: of((run) => run.healthMs) },
        { label: 'ready', spread: of((run) => run.readyMs), limitMs: LIMITS.coldStartMs },
      ],
      oom: 0,
      unavailable: 0,
      noAnswer: 0,
      outcome: 'Pass',
      reasons: [],
    },
    memoryRow(
      '3',
      `Aam load (${String(rate)} requests/second)`,
      'steady',
      [{ label: 'read', spread: of((run) => p95(run.steady, 'read')), limitMs: LIMITS.readP95Ms }],
      runs.reduce((sum, run) => sum + run.steady.serviceUnavailable, 0),
      runs.reduce((sum, run) => sum + noAnswerOf(run.steady), 0),
      true,
    ),
    memoryRow(
      '4',
      'Sabse bura pal: load aur 2 password sign-ins ek saath',
      'peak',
      [
        { label: 'read', spread: of((run) => p95(run.peak, 'read')), limitMs: LIMITS.readP95Ms },
        {
          label: 'sign-in',
          spread: of((run) => p95(run.peak, 'signIn')),
          limitMs: LIMITS.signInP95Ms,
        },
      ],
      runs.reduce((sum, run) => sum + run.peak.serviceUnavailable, 0),
      runs.reduce((sum, run) => sum + noAnswerOf(run.peak), 0),
      false,
    ),
  ];
  const steady = runs.map((run) => run.steady);
  const peak = runs.map((run) => run.peak);
  for (const row of rows) {
    if (runs.length < planned) {
      row.reasons.push(`only ${String(runs.length)} of ${String(planned)} runs finished`);
    }
    if (row.state === '3') row.reasons.push(...unmeasured(steady, 'read', 'read'));
    if (row.state === '4') {
      row.reasons.push(
        ...unmeasured(peak, 'read', 'read'),
        ...unmeasured(peak, 'signIn', 'sign-in'),
      );
    }
    if ((row.rssPeak?.worst ?? 0) >= LIMITS.rssPeakMb) {
      row.reasons.push(`peak RSS ${String(LIMITS.rssPeakMb)} MB or more`);
    }
    if (row.oom > 0) row.reasons.push('OOM, a stop or a restart');
    if (row.state === '3' && row.unavailable > 0) row.reasons.push('a 503 under the usual load');
    if (row.state === '3' && row.noAnswer > 0) row.reasons.push('no answer under the usual load');
    for (const time of row.times) {
      if (time.limitMs !== undefined && time.spread.worst > time.limitMs) {
        row.reasons.push(`${time.label} over ${String(time.limitMs)} ms`);
      }
    }
    if (row.state === '2' && cpus === JUDGED_CPUS && liveBootMs !== undefined) {
      const calibration = calibrationOf(runs, cpus, liveBootMs);
      if (calibration !== undefined && Math.abs(calibration.gap) > CALIBRATION_GAP) {
        row.reasons.push(
          `cold start ${percentOf(calibration.gap)} from live's boot, over ${String(CALIBRATION_GAP * 100)}%: the judged limit no longer matches live`,
        );
      }
    }
    if (cpus !== JUDGED_CPUS) row.outcome = 'Tulna';
    else row.outcome = row.reasons.length > 0 ? 'Fail' : 'Pass';
  }
  return rows;
}

/** How many rows failed. A judged limit with no finished run has no row, so it counts as one. */
export function failCountOf(rows: readonly Row[], cpus: readonly string[]): number {
  const failed = rows.filter((row) => row.outcome === 'Fail').length;
  const unjudged = cpus.includes(JUDGED_CPUS) && !rows.some((row) => row.cpus === JUDGED_CPUS);
  return failed + (unjudged ? 1 : 0);
}

/** The parts of the worst moment that come with their modules (D-525 rule 1). */
export const LATER_STATES: readonly { title: string; module: string }[] = Object.freeze([
  { title: 'Sabse bura pal: place order ki baadh', module: '`13-commerce`' },
  { title: 'Sabse bura pal: ek PDF', module: '`14-finance`' },
  {
    title: 'Sabse bura pal: 50,000 rows ka export aur import',
    module: 'export aur import ke module',
  },
]);

const cell = (spread: Spread | undefined, unit = ''): string =>
  spread === undefined ? '—' : `${String(spread.median)}${unit} (${String(spread.worst)}${unit})`;

const timesCell = (row: Row): string =>
  row.times.length === 0
    ? '—'
    : row.times
        .map((time) =>
          row.state === '2'
            ? `${time.label} ${cell({ median: tenths(time.spread.median / 1000), worst: tenths(time.spread.worst / 1000) }, ' s')}`
            : `${time.label} ${cell(time.spread)}`,
        )
        .join('; ');

/** The header of §10's table. */
export const TABLE_HEADER = [
  '| Halat | CPU | Tareekh | Commit | RSS aam (MB) | RSS peak (MB) | Heap peak (MB) | Event loop p99 (ms) | Samay (p95 ms; cold start s) | OOM / 503 / bina jawab | Nateeja |',
  '| ----- | --- | ------- | ------ | ------------ | ------------- | -------------- | ------------------- | ---------------------------- | ---------------------- | ------- |',
];

/** The table's own rows: each median (worst) of the runs, the date and the commit. */
export function rowLines(
  rows: readonly Row[],
  { date, commit }: { date: string; commit: string },
): string[] {
  return rows.map((row) => {
    const outcome =
      row.reasons.length === 0 ? row.outcome : `${row.outcome} (${row.reasons.join('; ')})`;
    return `| ${row.state}: ${row.title} | ${row.cpus} | ${date} | \`${commit}\` | ${cell(row.rssUsual)} | ${cell(row.rssPeak)} | ${cell(row.heapPeak)} | ${cell(row.loopP99)} | ${timesCell(row)} | ${String(row.oom)} / ${String(row.unavailable)} / ${String(row.noAnswer)} | ${outcome} |`;
  });
}

/** §10's table: its header, the rows, and the later parts `Baaki`. */
export function tableLines(
  rows: readonly Row[],
  source: { date: string; commit: string },
): string[] {
  const lines = [...TABLE_HEADER, ...rowLines(rows, source)];
  for (const later of LATER_STATES) {
    lines.push(
      `| 4: ${later.title} | — | — | — | — | — | — | — | — | — | Baaki (${later.module} ke saath) |`,
    );
  }
  return lines;
}

/**
 * What the gateway's build reads (scripts/render/build.sh): a change here and not in a commit marks
 * the table's commit with `+`. The measure's own scripts, the apps and the docs are not in it.
 */
export const GATEWAY_PATHS = [
  'backend',
  'packages',
  'configs',
  'scripts/render',
  'package-lock.json',
  'turbo.json',
  'tsconfig.json',
] as const;

/** The root package.json as the build reads it: its `scripts` (root commands) change no build. */
export function buildManifestOf(text: string): string {
  const manifest = JSON.parse(text) as Record<string, unknown>;
  delete manifest['scripts'];
  return JSON.stringify(manifest);
}

/** The version an app's site sends: its own package's. */
export function appVersionOf(app: string, root = ROOT): string {
  const manifest = JSON.parse(
    readFileSync(join(root, 'frontend', app, 'package.json'), 'utf8'),
  ) as {
    version: string;
  };
  return manifest.version;
}

/** The app version the runner sends: Master's own. */
export const masterVersion = (root = ROOT): string => appVersionOf('master', root);

/** The gateway's env keys of render.yaml. */
export function blueprintVars(root = ROOT): EnvVar[] {
  return blueprintEnv(readBlueprint(root));
}
