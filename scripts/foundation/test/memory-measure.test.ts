import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, test } from 'vitest';
import { parse } from 'yaml';

import { loadAuditConfig } from '../../../backend/audit/src/config.ts';
import { loadCatalogConfig } from '../../../backend/catalog/src/config.ts';
import { loadGatewayConfig } from '../../../backend/gateway/src/config.ts';
import { loadIdentityConfig } from '../../../backend/identity/src/config.ts';
import { loadLogisticsConfig } from '../../../backend/logistics/src/config.ts';
import { loadLogsConfig } from '../../../backend/logs/src/config.ts';
import { loadMediaConfig } from '../../../backend/media/src/config.ts';
import { loadNotifyConfig } from '../../../backend/notify/src/config.ts';
import { ROOT } from '../src/constants/paths.ts';
import type { LoadStats } from '../src/memory-load.ts';
import {
  blueprintVars,
  buildManifestOf,
  CALIBRATION_GAP,
  calibrationLine,
  calibrationOf,
  coldStartOf,
  CPU_LIMITS,
  failCountOf,
  FAKE_VALUES,
  gatewayEnv,
  GATEWAY_PATHS,
  JUDGED_CPUS,
  LIMITS,
  MEASURE_COMPOSE_FILE,
  MEASURE_DATABASES,
  MEASURE_HOSTS,
  MEASURE_PROJECT,
  newFakeSecrets,
  oomKillsOf,
  refusedText,
  rowLines,
  rowsOf,
  runLine,
  spreadOf,
  stateNumbersOf,
  TABLE_HEADER,
  tableLines,
  toolsEnv,
  type RunResult,
  type StateNumbers,
} from '../src/memory-measure.ts';
import { PROBE_TAG, type ProbeLine } from '../src/memory-probe.ts';
import { START_COMMAND } from '../src/production-env.ts';

interface ComposeService {
  image?: string;
  build?: { context?: string; dockerfile?: string };
  command?: string[];
  environment?: string[];
  ports?: unknown;
  volumes?: unknown;
  mem_limit?: string;
  memswap_limit?: string;
  cpus?: string;
  restart?: string;
  networks?: string[];
  profiles?: string[];
}
interface ComposeFile {
  name?: string;
  services: Record<string, ComposeService>;
  networks?: Record<string, { internal?: boolean }>;
}

const compose = parse(readFileSync(MEASURE_COMPOSE_FILE, 'utf8')) as ComposeFile;
const vars = blueprintVars();
const service = (name: string): ComposeService => {
  const found = compose.services[name];
  assert.ok(found, `compose has ${name}`);
  return found;
};

describe('the measure env (D-525 rule 2)', () => {
  test('every render.yaml key has a value: plain ones as live, Valkey, the rest fakes', () => {
    const secrets = newFakeSecrets();
    const env = gatewayEnv(vars, secrets);
    assert.deepEqual(Object.keys(env).sort(), vars.map((variable) => variable.key).sort());
    for (const variable of vars) {
      if (typeof variable.value === 'string') assert.equal(env[variable.key], variable.value);
    }
    assert.equal(env['NODE_ENV'], 'production');
    assert.equal(env['GATEWAY_MODE'], 'bundle');
    assert.equal(env['GATEWAY_REDIS_URL'], MEASURE_HOSTS.valkey);
    assert.equal(env['GATEWAY_APP_SECRETS'], `master=${secrets.appSecret}`);
    // No fake is left over from a key live no longer has.
    const kept = new Set(vars.filter((variable) => variable.sync === false).map((v) => v.key));
    assert.deepEqual(Object.keys(FAKE_VALUES).sort(), [...kept].sort());
  });

  test('a key with no fake stops the measure, by its name', () => {
    assert.throws(
      () => gatewayEnv([...vars, { key: 'NEW_LIVE_KEY', sync: false }], newFakeSecrets()),
      /NEW_LIVE_KEY/,
    );
  });

  test("each service's production config takes the fake env, as the boot does", () => {
    const env = gatewayEnv(vars, newFakeSecrets());
    for (const load of [
      loadGatewayConfig,
      loadLogsConfig,
      loadAuditConfig,
      loadIdentityConfig,
      loadNotifyConfig,
      loadMediaConfig,
      loadLogisticsConfig,
      loadCatalogConfig,
    ]) {
      assert.doesNotThrow(() => load(env), load.name);
    }
  });

  test('fake secrets are new on each run', () => {
    const one = newFakeSecrets();
    const two = newFakeSecrets();
    assert.notEqual(one.appSecret, two.appSecret);
    assert.notEqual(one.password, two.password);
    assert.notEqual(one.vapidPrivateKey, two.vapidPrivateKey);
    assert.ok(one.appSecret.length >= 32);
  });

  // Node leaves the zero bytes at a private key's start out: about 1 key in 256 comes shorter, and
  // the boot refuses it unless it is filled up again.
  test('every fake VAPID private key is 43 characters, one that starts with zeros too', () => {
    const lengths = new Set<number>();
    for (let made = 0; made < 2000; made += 1) lengths.add(newFakeSecrets().vapidPrivateKey.length);
    assert.deepEqual([...lengths], [43]);
  });

  test("the services' databases are live's names", () => {
    const env = gatewayEnv(vars, newFakeSecrets());
    assert.equal(env['LOGS_MONGO_DB'], MEASURE_DATABASES.logs);
    assert.equal(env['NOTIFY_MONGO_DB'], MEASURE_DATABASES.notify);
    assert.equal(env['AUDIT_MONGO_DB'], MEASURE_DATABASES.audit);
    assert.equal(env['IDENTITY_MONGO_DB'], MEASURE_DATABASES.identity);
    assert.equal(env['MEDIA_MONGO_DB'], MEASURE_DATABASES.media);
    assert.equal(env['LOGISTICS_MONGO_DB'], MEASURE_DATABASES.logistics);
    assert.equal(env['CATALOG_MONGO_DB'], MEASURE_DATABASES.catalog);
  });
});

describe('the compose project (D-525 rule 2)', () => {
  test('its own project, with no published port and an internal network', () => {
    assert.equal(compose.name, MEASURE_PROJECT);
    assert.notEqual(compose.name, 'beautinique');
    for (const [name, each] of Object.entries(compose.services)) {
      assert.equal(each.ports, undefined, `${name} publishes no port`);
      assert.equal(each.volumes, undefined, `${name} keeps no volume`);
      assert.deepEqual(each.networks, ['measure'], `${name} is on the measure's network`);
    }
    assert.equal(compose.networks?.['measure']?.internal, true);
  });

  test("the gateway as Render runs it: 512 MB, no swap, the run's CPU, the probe", () => {
    const gateway = service('gateway');
    assert.equal(gateway.mem_limit, '512m');
    assert.equal(gateway.memswap_limit, '512m');
    assert.match(gateway.cpus ?? '', /^\$\{BQ_MEMORY_CPUS:\?/);
    assert.equal(gateway.restart, 'no');
    assert.equal(gateway.command?.join(' '), START_COMMAND);
    assert.equal(gateway.build?.dockerfile, 'infra/memory.Dockerfile');
    assert.ok(
      gateway.environment?.includes(
        'NODE_OPTIONS=--import=/app/scripts/foundation/bin/memory-probe.ts',
      ),
    );
  });

  test('the gateway takes every render.yaml key, and only those, from the command', () => {
    const names = (service('gateway').environment ?? []).filter((entry) => !entry.includes('='));
    assert.deepEqual([...names].sort(), vars.map((variable) => variable.key).sort());
  });

  test("the runner's env is the command's, and it starts only when asked", () => {
    const tools = service('tools');
    assert.deepEqual(tools.profiles, ['tools']);
    assert.deepEqual(
      [...(tools.environment ?? [])].sort(),
      Object.keys(toolsEnv(newFakeSecrets(), '1.0.0')).sort(),
    );
    assert.equal(tools.image, service('gateway').image);
  });

  test("MongoDB and Valkey take infra/compose.yaml's images from the command", () => {
    assert.match(service('mongo').image ?? '', /^\$\{BQ_MEMORY_MONGO_IMAGE:\?/);
    assert.match(service('valkey').image ?? '', /^\$\{BQ_MEMORY_VALKEY_IMAGE:\?/);
  });
});

describe("the image's build context (infra/memory.Dockerfile.dockerignore)", () => {
  const lines = readFileSync(join(ROOT, 'infra', 'memory.Dockerfile.dockerignore'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));

  test('everything is out first, then a short list in', () => {
    assert.equal(lines[0], '*');
    const kept = lines.filter((line) => line.startsWith('!'));
    assert.deepEqual(kept, [
      '!package.json',
      '!package-lock.json',
      '!turbo.json',
      '!tsconfig.json',
      '!configs/',
      '!packages/',
      '!backend/',
      '!frontend/',
      '!scripts/',
      '!e2e/',
    ]);
  });

  test('every env file, the live env folder, backups and keys stay out, after the list', () => {
    const lastKept = lines.findLastIndex((line) => line.startsWith('!'));
    for (const rule of [
      '**/.env',
      '**/.env.*',
      '**/.[Ee][Nn][Vv]',
      '**/.[Ee][Nn][Vv].*',
      '**/.envrc',
      '**/*.pem',
      '**/*.key',
      '**/PRODUCTION-ENVs',
      '**/backups',
      '**/node_modules',
      '**/dist',
    ]) {
      assert.ok(lines.indexOf(rule) > lastKept, `${rule} comes after the list`);
    }
  });
});

const at = (second: number): string => new Date(Date.UTC(2026, 11, 20, 9, 0, second)).toISOString();
const sample = (second: number, rssMb: number, maxRssMb = rssMb): ProbeLine => ({
  tag: PROBE_TAG,
  kind: 'sample',
  at: at(second),
  rssMb,
  heapUsedMb: rssMb / 2,
  heapTotalMb: rssMb / 2 + 10,
  externalMb: 5,
  maxRssMb,
});
const windowAt = (second: number, index: number, loopP99Ms: number): ProbeLine => ({
  tag: PROBE_TAG,
  kind: 'window',
  at: at(second),
  index,
  loopP99Ms,
  loopMaxMs: loopP99Ms * 2,
  loopMeanMs: 1,
  cpuPercent: index * 2,
});

describe("a run's numbers from the probe", () => {
  test('each state is the time between two windows; the peak takes the kernel peak', () => {
    const lines = [
      sample(1, 90),
      windowAt(2, 1, 50),
      sample(3, 100),
      sample(4, 110),
      windowAt(5, 2, 12),
      sample(6, 150),
      sample(7, 170),
      windowAt(8, 3, 40),
      sample(9, 200, 230),
      windowAt(10, 4, 90),
    ];
    const states = stateNumbersOf(lines);
    assert.deepEqual(states.idle, {
      rssUsualMb: 105,
      rssPeakMb: 110,
      heapPeakMb: 55,
      loopP99Ms: 12,
      cpuPercent: 4,
      samples: 2,
    });
    assert.equal(states.steady.rssUsualMb, 160);
    assert.equal(states.steady.loopP99Ms, 40);
    assert.equal(states.peak.cpuPercent, 8);
    assert.equal(states.peak.rssPeakMb, 230);
    assert.equal(states.peak.loopP99Ms, 90);
  });

  test('a gateway that stopped before the last window is an error', () => {
    assert.throws(() => stateNumbersOf([windowAt(1, 1, 1), sample(2, 1)]), /window lines/);
  });

  test("cgroup's oom_kill count, and the cold start from the container's start", () => {
    assert.equal(oomKillsOf('low 0\nhigh 0\nmax 3\noom 1\noom_kill 1\noom_group_kill 0'), 1);
    assert.equal(oomKillsOf(''), 0);
    assert.deepEqual(
      coldStartOf('2026-12-20T09:00:00.000000000Z', {
        healthAt: '2026-12-20T09:00:12.500Z',
        readyAt: '2026-12-20T09:00:14.000Z',
      }),
      { healthMs: 12_500, readyMs: 14_000 },
    );
  });

  test('the median and the worst of the runs', () => {
    assert.deepEqual(spreadOf([3, 1, 2]), { median: 2, worst: 3 });
    assert.deepEqual(spreadOf([4, 1, 2, 3]), { median: 2.5, worst: 4 });
    assert.deepEqual(spreadOf([]), { median: 0, worst: 0 });
  });
});

const state = (rssUsualMb: number, rssPeakMb = rssUsualMb + 10): StateNumbers => ({
  rssUsualMb,
  rssPeakMb,
  heapPeakMb: 60,
  loopP99Ms: 20,
  cpuPercent: 5,
  samples: 60,
});
const stats = (readP95: number, signInP95 = 0, unavailable = 0): LoadStats => ({
  requests: 300,
  byStatus: { '200': 300 - unavailable, ...(unavailable > 0 ? { '503': unavailable } : {}) },
  classes: {
    read: {
      count: 210,
      p50Ms: 50,
      p95Ms: readP95,
      maxMs: readP95 + 10,
      refused: unavailable > 0 ? { '503': unavailable } : {},
    },
    ...(signInP95 > 0
      ? { signIn: { count: 10, p50Ms: 500, p95Ms: signInP95, maxMs: signInP95, refused: {} } }
      : {}),
  },
  serviceUnavailable: unavailable,
  timeouts: 0,
  networkErrors: 0,
  dropped: 0,
});
const result = (overrides: Partial<RunResult> = {}): RunResult => ({
  cpus: JUDGED_CPUS,
  run: 1,
  healthMs: 20_000,
  readyMs: 25_000,
  states: { idle: state(150), steady: state(180), peak: state(200, 260) },
  steady: stats(300),
  peak: stats(400, 1_500),
  container: { running: true, oomKilled: false, restarts: 0, peakMb: 300, oomKills: 0 },
  ...overrides,
});

/** Live's boot as the runs' cold start: the judged limit still matches live. */
const judged = { liveBootMs: 20_000 };

describe("§10's rows and their verdict (D-525 rule 4, Q-505)", () => {
  test('within every limit at the judged CPU: Pass, 4 rows', () => {
    const rows = rowsOf([result(), result({ run: 2 }), result({ run: 3 })], JUDGED_CPUS, judged);
    assert.deepEqual(
      rows.map((row) => [row.state, row.outcome]),
      [
        ['1', 'Pass'],
        ['2', 'Pass'],
        ['3', 'Pass'],
        ['4', 'Pass'],
      ],
    );
  });

  test('the worst run is judged, by each limit', () => {
    const bad = result({
      run: 2,
      readyMs: LIMITS.coldStartMs + 1,
      states: {
        idle: state(150),
        steady: state(LIMITS.rssUsualMb + 1),
        peak: state(200, LIMITS.rssPeakMb),
      },
      steady: stats(LIMITS.readP95Ms + 1, 0, 1),
      peak: stats(300, LIMITS.signInP95Ms + 1),
    });
    const rows = rowsOf([result(), bad, result({ run: 3 })], JUDGED_CPUS, judged);
    const reasons = Object.fromEntries(rows.map((row) => [row.state, row.reasons]));
    assert.deepEqual(reasons['2'], [`ready over ${String(LIMITS.coldStartMs)} ms`]);
    assert.ok(reasons['3']?.includes(`usual RSS over ${String(LIMITS.rssUsualMb)} MB`));
    assert.ok(reasons['3']?.includes('a 503 under the usual load'));
    assert.ok(reasons['3']?.includes(`read over ${String(LIMITS.readP95Ms)} ms`));
    assert.ok(reasons['4']?.includes(`peak RSS ${String(LIMITS.rssPeakMb)} MB or more`));
    assert.ok(reasons['4']?.includes(`sign-in over ${String(LIMITS.signInP95Ms)} ms`));
    assert.ok(rows.filter((row) => row.state !== '1').every((row) => row.outcome === 'Fail'));
  });

  test('an OOM kill fails every memory row', () => {
    const killed = result({
      container: { running: false, oomKilled: true, restarts: 0, peakMb: 512, oomKills: 1 },
    });
    const rows = rowsOf([killed], JUDGED_CPUS, judged);
    for (const row of rows.filter((each) => each.state !== '2')) {
      assert.equal(row.outcome, 'Fail');
      assert.ok(row.reasons.includes('OOM, a stop or a restart'));
    }
  });

  test('a call with no answer under the usual load fails it, and is counted at the worst moment', () => {
    const slow = result({
      steady: { ...stats(300), timeouts: 2, networkErrors: 1, dropped: 1 },
      peak: { ...stats(400, 1_500), timeouts: 3 },
    });
    const rows = rowsOf([slow, result({ run: 2 })], JUDGED_CPUS, judged);
    const usual = rows.find((row) => row.state === '3');
    const worst = rows.find((row) => row.state === '4');
    assert.equal(usual?.noAnswer, 4);
    assert.equal(usual.outcome, 'Fail');
    assert.deepEqual(usual.reasons, ['no answer under the usual load']);
    assert.equal(worst?.noAnswer, 3);
    assert.equal(worst.outcome, 'Pass');
    const lines = tableLines(rows, { date: '2026-12-20', commit: 'abc1234' });
    assert.match(lines[4] ?? '', /\| 0 \/ 0 \/ 4 \| Fail \(no answer under the usual load\) \|$/);
  });

  // A refusal is quick and light: a load that was refused is no measure of the real one.
  describe('a judged class that was refused, or never sent, fails its row', () => {
    type Classes = LoadStats['classes'];
    const refusing = (
      base: LoadStats,
      kind: keyof Classes,
      refused: Record<string, number>,
    ): LoadStats => ({
      ...base,
      classes: {
        ...base.classes,
        [kind]: { count: 210, p50Ms: 5, p95Ms: 9, maxMs: 12, ...base.classes[kind], refused },
      },
    });
    const verdicts = (...runs: Partial<RunResult>[]) =>
      Object.fromEntries(
        rowsOf(
          runs.map((run) => result(run)),
          JUDGED_CPUS,
          judged,
        ).map((row) => [row.state, { outcome: row.outcome, reasons: row.reasons }]),
      );
    const pass = { outcome: 'Pass', reasons: [] };

    test('every status but 2xx and 503, summed over the runs', () => {
      const steady = refusing(stats(20), 'read', { '401': 2_100, '404': 3 });
      const rows = verdicts({ steady }, { run: 2, steady }, { run: 3 });
      assert.deepEqual(rows['3'], {
        outcome: 'Fail',
        reasons: ['read answered 401 (4200)', 'read answered 404 (6)'],
      });
      assert.deepEqual(rows['4'], pass);
    });

    test("the worst moment's reads and password sign-ins", () => {
      const reads = verdicts({ peak: refusing(stats(20, 900), 'read', { '500': 7 }) });
      assert.deepEqual(reads['4'], { outcome: 'Fail', reasons: ['read answered 500 (7)'] });
      const signIns = verdicts({ peak: refusing(stats(300, 90), 'signIn', { '429': 8 }) });
      assert.deepEqual(signIns['3'], pass);
      assert.deepEqual(signIns['4'], { outcome: 'Fail', reasons: ['sign-in answered 429 (8)'] });
    });

    test('a class that was never sent, in one run too', () => {
      const none: LoadStats = { ...stats(0), requests: 0, byStatus: {}, classes: {} };
      const rows = verdicts({}, { run: 2, steady: none, peak: none });
      assert.deepEqual(rows['3'], { outcome: 'Fail', reasons: ['no read was sent'] });
      assert.deepEqual(rows['4'], {
        outcome: 'Fail',
        reasons: ['no read was sent', 'no sign-in was sent'],
      });
    });

    test('what a healthy run may get does not: a 429 of an open route or the refresh, a 503 at the worst moment', () => {
      const steady = refusing(refusing(stats(300), 'open', { '429': 1 }), 'session', { '409': 1 });
      const peak = stats(400, 1_500, 1);
      const rows = verdicts({ steady, peak });
      assert.deepEqual(rows['3'], pass);
      assert.deepEqual(rows['4'], pass);
    });

    test('a limit that only compares shows the reason and stays Tulna', () => {
      const refused = refusing(stats(20), 'read', { '401': 5 });
      const row = rowsOf([result({ cpus: '0.15', steady: refused })], '0.15')[2];
      assert.deepEqual([row?.outcome, row?.reasons], ['Tulna', ['read answered 401 (5)']]);
    });

    test("the run's log names what each class was refused with", () => {
      assert.equal(refusedText(stats(300, 900)), 'none');
      const refused = refusing(stats(300, 900, 2), 'open', { '429': 1, '500': 3 });
      assert.equal(refusedText(refused), 'read 503 (2); open 429 (1), 500 (3)');
    });
  });

  test("Render's own 0.15 and 0.1 only compare: never Fail, their reasons still shown", () => {
    for (const cpus of ['0.15', '0.1']) {
      const rows = rowsOf([result({ cpus, steady: stats(LIMITS.readP95Ms + 1) })], cpus);
      assert.ok(rows.every((row) => row.outcome === 'Tulna'));
      assert.ok(rows.find((row) => row.state === '3')?.reasons.length === 1);
    }
    assert.deepEqual(CPU_LIMITS, [JUDGED_CPUS, '0.15', '0.1']);
  });

  // A run that stopped must not take the finished runs' numbers with it, nor pass for a whole measure.
  describe('a run that stopped', () => {
    test('at the judged limit fails every row, and the finished runs keep their numbers', () => {
      const finished = [result(), result({ run: 3, readyMs: 30_000 })];
      const rows = rowsOf(finished, JUDGED_CPUS, { ...judged, runs: 3 });
      assert.equal(rows.length, 4);
      for (const row of rows) {
        assert.deepEqual([row.outcome, row.reasons], ['Fail', ['only 2 of 3 runs finished']]);
      }
      assert.deepEqual(rows[1]?.times[1]?.spread, { median: 27_500, worst: 30_000 });
      assert.equal(failCountOf(rows, CPU_LIMITS), 4);
    });

    test('at a limit that only compares shows it and fails nothing', () => {
      const passing = rowsOf([result()], JUDGED_CPUS, { ...judged, runs: 1 });
      const rows = rowsOf([result({ cpus: '0.1' })], '0.1', { runs: 3 });
      for (const row of rows) {
        assert.deepEqual([row.outcome, row.reasons], ['Tulna', ['only 1 of 3 runs finished']]);
      }
      assert.equal(failCountOf([...passing, ...rows], CPU_LIMITS), 0);
    });

    test('every run of a limit: no row, which fails the measure at the judged limit only', () => {
      assert.deepEqual(rowsOf([], '0.1', { runs: 3 }), []);
      const others = rowsOf([result({ cpus: '0.15' })], '0.15', { runs: 1 });
      assert.equal(failCountOf(others, CPU_LIMITS), 1);
      assert.equal(failCountOf(others, ['0.15', '0.1']), 0);
    });

    test('every planned run finished: no reason', () => {
      const rows = rowsOf([result(), result({ run: 2 })], JUDGED_CPUS, { ...judged, runs: 2 });
      assert.ok(rows.every((row) => row.outcome === 'Pass' && row.reasons.length === 0));
    });
  });

  test("a finished run's log line has all that the rows judge: RSS, each p95, OOM and statuses", () => {
    const line = runLine(
      result({
        container: { running: true, oomKilled: false, restarts: 1, peakMb: 300, oomKills: 2 },
      }),
    );
    assert.equal(
      line,
      'RSS usual 180 MB, peak 260 MB; container peak 300 MB; p95 usual read 300 ms, worst read 400 ms, sign-in 1500 ms; OOM kills 2, restarts 1; CPU (% of a core) idle 5, usual 5, worst 5; statuses steady {"200":300}, peak {"200":300}; refused steady: none, peak: none',
    );
  });

  test("the judged limit needs live's boot, and fails its cold start when over 30% from it", () => {
    assert.throws(() => rowsOf([result()], JUDGED_CPUS), /live's boot/);
    const near = rowsOf([result()], JUDGED_CPUS, { liveBootMs: 20_000 * (1 + CALIBRATION_GAP) });
    assert.equal(near.find((row) => row.state === '2')?.outcome, 'Pass');
    const far = rowsOf([result()], JUDGED_CPUS, { liveBootMs: 10_000 });
    const coldStart = far.find((row) => row.state === '2');
    assert.equal(coldStart?.outcome, 'Fail');
    assert.deepEqual(coldStart.reasons, [
      "cold start +100% from live's boot, over 30%: the judged limit no longer matches live",
    ]);
    const tooFast = rowsOf([result()], JUDGED_CPUS, { liveBootMs: 40_000 });
    assert.match(tooFast.find((row) => row.state === '2')?.reasons[0] ?? '', /^cold start -50% /);
  });

  test("the calibration line: each limit's cold start against live's, and the nearest", () => {
    const results = [
      result(),
      result({ run: 2, healthMs: 22_000 }),
      result({ cpus: '0.15', healthMs: 60_000 }),
      result({ cpus: '0.1', healthMs: 90_000 }),
    ];
    const calibrations = CPU_LIMITS.flatMap((cpus) => calibrationOf(results, cpus, 25_000) ?? []);
    assert.deepEqual(
      calibrations.map((each) => [each.cpus, each.laptopMs]),
      [
        [JUDGED_CPUS, 21_000],
        ['0.15', 60_000],
        ['0.1', 90_000],
      ],
    );
    assert.equal(calibrationOf(results, '0.5', 25_000), undefined);
    assert.equal(
      calibrationLine(calibrations),
      `Calibration (Q-505): live's boot 25 s; the laptop's cold start (health, median) at ${JUDGED_CPUS}: 21 s (-16%, judged); 0.15: 60 s (+140%); 0.1: 90 s (+260%). Nearest live: ${JUDGED_CPUS}.`,
    );
    assert.equal(calibrationLine([]), '');
  });

  test('the table: its header, each row median (worst), and the later parts Baaki', () => {
    const rows = rowsOf([result(), result({ run: 2, readyMs: 30_000 })], JUDGED_CPUS, judged);
    const lines = tableLines(rows, { date: '2026-12-20', commit: 'abc1234' });
    assert.deepEqual(lines.slice(0, 2), TABLE_HEADER);
    // A limit's rows, printed right after its runs, are the table's own.
    assert.deepEqual(
      rowLines(rows, { date: '2026-12-20', commit: 'abc1234' }),
      lines.slice(2, 2 + rows.length),
    );
    assert.equal(
      lines[3],
      `| 2: Cold start | ${JUDGED_CPUS} | 2026-12-20 | \`abc1234\` | — | — | — | — | health 20 s (20 s); ready 27.5 s (30 s) | 0 / 0 / 0 | Pass |`,
    );
    assert.match(
      lines[4] ?? '',
      /^\| 3: Aam load .* \| 180 \(180\) \| 190 \(190\) \| .* read 300 \(300\) \| 0 \/ 0 \/ 0 \| Pass \|$/,
    );
    assert.equal(lines.filter((line) => line.includes('Baaki')).length, 3);
  });
});

describe("the table's commit", () => {
  test("a root command is no change to the gateway's build; anything else in package.json is", () => {
    const head = JSON.stringify({
      name: 'beautinique',
      scripts: { a: 'x' },
      devEngines: { npm: '12' },
    });
    const newCommand = JSON.stringify({
      name: 'beautinique',
      scripts: { a: 'x', b: 'y' },
      devEngines: { npm: '12' },
    });
    const newNpm = JSON.stringify({
      name: 'beautinique',
      scripts: { a: 'x' },
      devEngines: { npm: '13' },
    });
    assert.equal(buildManifestOf(newCommand), buildManifestOf(head));
    assert.notEqual(buildManifestOf(newNpm), buildManifestOf(head));
  });

  test("what the build reads is in the image's context, and the start command's folder is in it", () => {
    const kept = readFileSync(join(ROOT, 'infra', 'memory.Dockerfile.dockerignore'), 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.startsWith('!'))
      .map((line) => line.slice(1).replace(/\/$/, ''));
    for (const path of GATEWAY_PATHS) {
      assert.ok(kept.includes(path.split('/')[0] ?? path), `${path} is in the image`);
    }
    assert.ok(START_COMMAND.includes('scripts/render/'));
    assert.ok(GATEWAY_PATHS.includes('scripts/render'));
  });
});
