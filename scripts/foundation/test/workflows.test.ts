import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as prettier from 'prettier';
import { describe, test } from 'vitest';

import { ROOT } from '../src/constants/paths.ts';
import { readJson } from '../src/utils/read-json.ts';
import {
  ALL_SUCCEEDED,
  checkJobProblems,
  localActionProblems,
  readWorkflows,
  type Workflow,
  workflowProblems,
} from '../src/workflows.ts';

const PIN = '3d3c42e5aac5ba805825da76410c181273ba90b1';
const workflows = readWorkflows();
const ci = workflows.find(({ file }) => file === 'ci.yml')?.workflow ?? {};
const runs = (job: string) =>
  (ci.jobs?.[job]?.steps ?? []).map((step) => step.run ?? '').join('\n');
const full = workflows.find(({ file }) => file === 'mutation-full.yml')?.workflow ?? {};
const ping = workflows.find(({ file }) => file === 'ping.yml')?.workflow ?? {};

// GitHub runs a step's script with bash; on Windows the tests take Git's.
const GIT_BASH = 'C:\\Program Files\\Git\\bin\\bash.exe';
const BASH = process.platform === 'win32' ? (existsSync(GIT_BASH) ? GIT_BASH : undefined) : 'bash';

describe('every workflow (SR-082)', () => {
  test('AC-FOUNDATION-7: no rights by default, no pull_request_target, actions pinned to a SHA, a time limit per job', () => {
    assert.ok(workflows.length >= 2, 'ci.yml and ping.yml');
    assert.deepEqual(
      workflows.flatMap(({ file, workflow }) => workflowProblems(file, workflow)),
      [],
    );
  });

  test('AC-FOUNDATION-7: a tag-pinned action, missing default rights, pull_request_target and a job without a limit are caught', () => {
    const bad: Workflow = {
      on: { pull_request_target: {}, push: {} },
      permissions: { contents: 'write' },
      jobs: {
        build: {
          'timeout-minutes': 10,
          steps: [
            { uses: 'actions/checkout@v7' },
            { uses: `actions/setup-node@${PIN}` },
            { uses: './.github/actions/local' },
            { run: 'npm test' },
          ],
        },
        deploy: { steps: [{ uses: `owner/action/sub@${PIN.slice(0, 7)}` }] },
      },
    };
    assert.deepEqual(workflowProblems('bad.yml', bad), [
      'bad.yml: the workflow must start from no rights (permissions: {})',
      'bad.yml: pull_request_target is not allowed',
      'bad.yml: job build uses actions/checkout@v7, which is not pinned to a commit SHA',
      'bad.yml: job deploy needs timeout-minutes',
      `bad.yml: job deploy uses owner/action/sub@${PIN.slice(0, 7)}, which is not pinned to a commit SHA`,
    ]);
    assert.deepEqual(
      workflowProblems('list.yml', { on: ['pull_request_target'], permissions: {} }),
      ['list.yml: pull_request_target is not allowed'],
    );
  });

  test('AC-FOUNDATION-7: a workflow_run trigger and a job with write-all or read-all are caught (QA-Q-7)', () => {
    const bad: Workflow = {
      on: { workflow_run: { workflows: ['CI'] } },
      permissions: {},
      jobs: {
        deploy: { permissions: 'write-all', 'timeout-minutes': 5, steps: [] },
        read: { permissions: 'read-all', 'timeout-minutes': 5, steps: [] },
        fine: { permissions: { contents: 'read' }, 'timeout-minutes': 5, steps: [] },
      },
    };
    assert.deepEqual(workflowProblems('bad.yml', bad), [
      'bad.yml: workflow_run is not allowed',
      'bad.yml: job deploy must name its rights one by one, not permissions: write-all',
      'bad.yml: job read must name its rights one by one, not permissions: read-all',
    ]);
  });

  test('SR-082: an input, an event value or the head branch straight inside a run is caught', () => {
    const bad: Workflow = {
      on: { workflow_dispatch: {} },
      permissions: {},
      jobs: {
        input: { 'timeout-minutes': 5, steps: [{ run: 'npm run x -- ${{ inputs.packages }}' }] },
        title: {
          'timeout-minutes': 5,
          steps: [{ run: 'echo "${{ github.event.pull_request.title }}"' }],
        },
        branch: { 'timeout-minutes': 5, steps: [{ run: 'git switch ${{github.head_ref}}' }] },
        fine: {
          'timeout-minutes': 5,
          steps: [{ run: 'echo "$PACKAGES" "${{ github.event_name }}" "${{ runner.os }}"' }],
        },
      },
    };
    const straight = 'puts an input or event value straight into a run; pass it through env';
    assert.deepEqual(workflowProblems('bad.yml', bad), [
      `bad.yml: job input ${straight}`,
      `bad.yml: job title ${straight}`,
      `bad.yml: job branch ${straight}`,
    ]);
  });

  test("AC-FOUNDATION-7: the repository's own composite actions pin what they use too (QA-Q-7)", () => {
    assert.deepEqual(localActionProblems(), []);
    const dir = mkdtempSync(join(tmpdir(), 'bq-actions-'));
    try {
      mkdirSync(join(dir, 'setup'));
      writeFileSync(
        join(dir, 'setup', 'action.yml'),
        [
          'runs:',
          '  using: composite',
          '  steps:',
          '    - uses: actions/setup-node@v7',
          `    - uses: actions/cache@${PIN}`,
          '    - uses: ./.github/actions/other',
          '    - run: echo hi',
          '      shell: bash',
        ].join('\n'),
      );
      assert.deepEqual(localActionProblems(dir), [
        'actions/setup: uses actions/setup-node@v7, which is not pinned to a commit SHA',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('ci.yml', () => {
  test('AC-FOUNDATION-4: the jobs run side by side and only check joins them, red if any one is not green', () => {
    assert.deepEqual(checkJobProblems(ci), []);
    assert.deepEqual(Object.keys(ci.jobs ?? {}).sort(), [
      'browser',
      'check',
      'e2e',
      'guard',
      'mutation',
      'static',
      'test',
    ]);
  });

  test("D-506: static checks each app's bundle budget right after the build", () => {
    const steps = (ci.jobs?.['static']?.steps ?? []) as { run?: string }[];
    const runs_ = steps.map((step) => step.run);
    const build = runs_.indexOf('npm run build');
    assert.ok(build >= 0, runs('static'));
    assert.equal(runs_[build + 1], 'npm run apps:budget', runs('static'));
  });

  test('D-505: e2e runs each app in its own job, on the containers, its project alone', () => {
    const job = ci.jobs?.['e2e'] as
      | {
          strategy?: { matrix?: { app?: string[] } };
          steps?: { run?: string; env?: Record<string, string> }[];
        }
      | undefined;
    assert.deepEqual(job?.strategy?.matrix?.app, [
      'master',
      'admin',
      'super-admin',
      'support-desk',
      'seller',
      'customer',
    ]);
    const steps = job.steps ?? [];
    assert.ok(
      steps.some((step) => step.run === 'npm run infra:up -- backend media mail'),
      runs('e2e'),
    );
    const flows = steps.find((step) => step.run?.startsWith('npm run test:e2e'));
    assert.equal(flows?.run, 'npm run test:e2e -- --project="$APP"');
    assert.equal(flows.env?.['APP'], '${{ matrix.app }}');
  });

  test('CR-40: test runs two workspaces at a time, so a big-input test keeps its 5 s guard', () => {
    const steps = (ci.jobs?.['test']?.steps ?? []) as { run?: string }[];

    assert.ok(
      steps.some((step) => step.run === 'npm test -- --concurrency=2'),
      runs('test'),
    );
    assert.ok(!steps.some((step) => step.run === 'npm test'), runs('test'));
  });

  test('D-475: browser checks the playgrounds in Playwright own Chromium, cached by its version', () => {
    const steps = (ci.jobs?.['browser']?.steps ?? []) as {
      uses?: string;
      run?: string;
      if?: string;
      with?: { path?: string; key?: string };
    }[];
    const order = [
      'npm ci --ignore-scripts',
      'npx playwright install --only-shell chromium',
      'npx playwright install-deps chromium',
      'npm run test:browser',
    ].map((command) => steps.findIndex((step) => step.run === command));
    assert.ok(
      order.every((at) => at >= 0),
      runs('browser'),
    );
    assert.deepEqual(
      [...order].sort((a, b) => a - b),
      order,
    );
    const cache = steps.find((step) => step.with?.path === '~/.cache/ms-playwright');
    assert.equal(
      cache?.with?.key,
      'playwright-${{ runner.os }}-${{ steps.playwright.outputs.version }}',
    );
    const install = steps.find((step) =>
      step.run?.startsWith('npx playwright install --only-shell'),
    );
    assert.equal(install?.if, "${{ steps.browsers.outputs.cache-hit != 'true' }}");
  });

  test('D-372, D-472: mutation tests the changed lines of a pull request against its base, with the whole history', () => {
    const steps = (ci.jobs?.['mutation']?.steps ?? []) as {
      uses?: string;
      run?: string;
      if?: string;
      with?: { 'fetch-depth'?: number };
    }[];
    const checkout = steps.find((step) => step.uses?.startsWith('actions/checkout@'));
    assert.equal(checkout?.with?.['fetch-depth'], 0, 'the diff needs the base branch');
    const order = [
      'npm ci --ignore-scripts',
      'node scripts/foundation/bin/env-files.ts test',
      'npm run build',
      'npm run mutation:changed -- --base "origin/$BASE_REF"',
    ].map((command) => steps.findIndex((step) => step.run === command));
    assert.ok(
      order.every((at) => at >= 0),
      runs('mutation'),
    );
    assert.deepEqual(
      [...order].sort((a, b) => a - b),
      order,
    );
    // Every step but the note runs on pull requests only: a push has its pull request's result.
    for (const step of steps) {
      const onPullRequests = step.if === "${{ github.event_name == 'pull_request' }}";
      assert.ok(onPullRequests || step.run?.startsWith('echo '), JSON.stringify(step));
    }
  });

  test('AC-FOUNDATION-4: a job that waits, a job check forgets, a renamed check and a check that skips are caught', () => {
    const steps = [{ run: `echo "$NEEDS" | jq -e '${ALL_SUCCEEDED}'` }];
    assert.deepEqual(
      checkJobProblems({
        jobs: {
          guard: {},
          static: { needs: 'guard' },
          test: {},
          check: { name: 'All checks', needs: ['guard', 'static'], steps },
        },
      }),
      [
        'job static waits for another job (needs)',
        'check must need every other job: guard, static, test',
        'check must keep its plain name (no display name)',
        'check must run even when a job failed (if: ${{ !cancelled() }})',
      ],
    );
    assert.deepEqual(
      checkJobProblems({
        jobs: { guard: {}, check: { needs: 'guard', if: '${{ !cancelled() }}' } },
      }),
      [`check must fail unless every job succeeded (${ALL_SUCCEEDED})`],
    );
    assert.deepEqual(checkJobProblems({ jobs: { guard: {} } }), ['there is no check job']);
  });

  test('pushes to the long-lived branches and every pull request run CI (rule 11)', () => {
    assert.deepEqual(ci.on, { push: { branches: ['prerelease', 'release'] }, pull_request: null });
  });

  test('AC-FOUNDATION-5: guard tests the secret scan, scans the whole history with redaction, checks the branch flow and audits', () => {
    const guard = ci.jobs?.guard;
    const checkout = guard?.steps?.[0] as { with?: { 'fetch-depth'?: number } } | undefined;
    assert.equal(checkout?.with?.['fetch-depth'], 0, 'the scan needs the whole history');
    const commands = runs('guard');
    assert.match(commands, /node --test \.github\/scripts\/secret-scan\.test\.mjs/);
    assert.match(
      commands,
      /gitleaks" git --config \.gitleaks\.toml --log-opts="--full-history --diff-merges=remerge HEAD" --redact .*--exit-code 1/,
    );
    assert.match(commands, /node --test \.github\/scripts\/branch-flow\.test\.mjs/);
    assert.match(commands, /node \.github\/scripts\/branch-flow\.mjs/);
    assert.match(commands, /npm audit --audit-level=high --package-lock-only/);
    // The same on a laptop, over every branch: a merge's own changes too.
    const { scripts } = readJson(join(ROOT, 'package.json')) as { scripts: Record<string, string> };
    assert.match(
      scripts['secrets:scan'] ?? '',
      /^gitleaks git --config \.gitleaks\.toml --log-opts="--full-history --diff-merges=remerge --all" --redact \.$/,
    );
    // The tests of a check run before the check itself.
    assert.ok(commands.indexOf('secret-scan.test.mjs') < commands.indexOf('--full-history'));
  });

  test('AC-FOUNDATION-6: static runs Prettier (with the lines of a mistake), ESLint, typecheck, build and the docs links', () => {
    const commands = runs('static');
    for (const command of [
      'npm run format:check',
      'git --no-pager diff',
      'npm run lint',
      'npm run typecheck',
      'npm run build',
      'npm run docs:check',
    ]) {
      assert.ok(commands.includes(command), command);
    }
  });

  test('AC-FOUNDATION-6: the repository Prettier config fails a badly formatted file', async () => {
    const filepath = join(ROOT, 'scripts', 'foundation', 'src', 'example.ts');
    const options = { ...(await prettier.resolveConfig(filepath)), filepath };
    assert.equal(options.printWidth, 100);
    assert.equal(options.endOfLine, 'lf');
    assert.equal(await prettier.check("export const a = 'one';\n", options), true);
    assert.equal(await prettier.check('export const a = "one"\n', options), false);
  });

  test('test makes .env.test from .env.example, starts the containers, then runs every test', () => {
    const commands = runs('test');
    const order = [
      'node scripts/foundation/bin/env-files.ts test',
      'npm run infra:up -- backend mail media',
      'npm test',
    ].map((command) => commands.indexOf(command));
    assert.ok(
      order.every((at) => at >= 0),
      commands,
    );
    assert.deepEqual(
      [...order].sort((a, b) => a - b),
      order,
    );
  });
});

describe('mutation-full.yml (D-472)', () => {
  interface Step {
    id?: string;
    uses?: string;
    run?: string;
    if?: string;
    env?: Record<string, string>;
    with?: Record<string, unknown>;
    'timeout-minutes'?: number;
  }
  interface Job {
    name?: string;
    needs?: string | string[];
    if?: string;
    outputs?: Record<string, string>;
    strategy?: unknown;
    permissions?: unknown;
    'timeout-minutes'?: number;
    steps?: Step[];
  }
  const jobs = (full.jobs ?? {}) as Record<string, Job>;
  const stepsOf = (id: string): Step[] => jobs[id]?.steps ?? [];
  const plan = stepsOf('plan');
  const steps = stepsOf('mutation');
  const gather = stepsOf('reports');
  const planStep = plan.find((step) => step.run === 'node scripts/mutation/bin/plan.ts');
  const mutation = steps.find((step) => step.run?.includes('npm run mutation --'));
  const script = mutation?.run ?? '';
  const checkoutOf = (list: Step[]) =>
    list.find((step) => step.uses?.startsWith('actions/checkout@'));
  const uploadOf = (list: Step[]) =>
    list.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
  const PLAN_SHA = '${{ needs.plan.outputs.sha }}';

  test('once a week at night (Sunday 02:00 IST) on prerelease, and by hand with one optional packages input; the pull request gate keeps the changed lines', () => {
    const on = full.on as {
      schedule?: { cron?: string }[];
      workflow_dispatch?: { inputs?: Record<string, unknown> };
    };
    assert.deepEqual(Object.keys(on).sort(), ['schedule', 'workflow_dispatch']);
    // UTC Saturday 20:30 = IST Sunday 02:00 (+5:30, no daylight saving): one run a week.
    assert.deepEqual(on.schedule, [{ cron: '30 20 * * 6' }]);
    assert.equal(
      checkoutOf(plan)?.with?.['ref'],
      "${{ github.event_name == 'schedule' && 'prerelease' || '' }}",
    );
    assert.deepEqual(Object.keys(on.workflow_dispatch?.inputs ?? {}), ['packages']);
    const input = on.workflow_dispatch?.inputs?.['packages'] as Record<string, unknown>;
    assert.equal(input['required'], false);
    assert.equal(input['default'], '');
    assert.equal(input['type'], 'string');
    assert.ok(runs('mutation').includes('npm run mutation:changed'), runs('mutation'));
    assert.ok(!runs('mutation').includes('--all'), runs('mutation'));
  });

  test('a plan job, then a job per package side by side, then one job for the reports', () => {
    assert.deepEqual(Object.keys(jobs), ['plan', 'mutation', 'reports']);
    // The plan: the packages (the input through env) and the commit, from the whole history so
    // release is there to compare with (scripts/mutation/src/plan.ts).
    assert.ok(planStep, 'a step runs the plan');
    assert.equal(planStep.id, 'plan');
    assert.deepEqual(planStep.env, { PACKAGES: '${{ inputs.packages }}' });
    assert.equal(checkoutOf(plan)?.with?.['fetch-depth'], 0);
    assert.deepEqual(jobs['plan']?.outputs, {
      packages: '${{ steps.plan.outputs.packages }}',
      sha: '${{ steps.plan.outputs.sha }}',
    });
    // A job per package; one that fails leaves the others running.
    assert.equal(jobs['mutation']?.needs, 'plan');
    assert.deepEqual(jobs['mutation'].strategy, {
      'fail-fast': false,
      matrix: { package: '${{ fromJSON(needs.plan.outputs.packages) }}' },
    });
    assert.ok(jobs['mutation'].name?.includes('${{ matrix.package }}'));
    // The reports after every package's job, also when some failed, but not after a failed plan
    // or a cancelled run.
    assert.deepEqual(jobs['reports']?.needs, ['plan', 'mutation']);
    assert.equal(jobs['reports'].if, "${{ !cancelled() && needs.plan.result == 'success' }}");
  });

  test('every job tests the commit the plan chose, even when the branch moves during the run', () => {
    for (const list of [steps, gather]) {
      assert.equal(checkoutOf(list)?.with?.['ref'], PLAN_SHA);
    }
    for (const list of [plan, steps, gather]) {
      assert.equal(checkoutOf(list)?.with?.['persist-credentials'], false);
    }
  });

  test("each package's job under a hosted runner's 360 minutes, its run stops before the job does, and the short jobs stay short", () => {
    assert.equal(jobs['mutation']?.['timeout-minutes'], 300);
    const limit = mutation?.['timeout-minutes'];
    assert.ok(typeof limit === 'number' && limit < 300, String(limit));
    for (const id of ['plan', 'reports']) {
      const short = jobs[id]?.['timeout-minutes'];
      assert.ok(typeof short === 'number' && short <= 15, `${id}: ${String(short)}`);
    }
  });

  test('no rights by default, read only for each job, and a concurrency group of its own that never cancels a run', () => {
    assert.deepEqual(workflowProblems('mutation-full.yml', full), []);
    assert.deepEqual(full.permissions, {});
    for (const id of Object.keys(jobs)) {
      assert.deepEqual(jobs[id]?.permissions, { contents: 'read' }, id);
    }
    assert.deepEqual((full as { concurrency?: unknown }).concurrency, {
      group: 'mutation-full',
      'cancel-in-progress': false,
    });
  });

  test("each package's job is set up as CI's mutation job, then runs the whole src of its one package", () => {
    const ciSteps = (ci.jobs?.['mutation']?.steps ?? []) as Step[];
    const actions = (list: Step[]) =>
      list.flatMap((step) => (step.uses === undefined ? [] : [step.uses]));
    assert.deepEqual(
      actions(steps).filter((uses) => !uses.startsWith('actions/upload-artifact@')),
      actions(ciSteps),
    );
    const setup = ciSteps
      .map((step) => step.run ?? '')
      .filter((command) => command !== '' && !command.startsWith('echo '))
      .filter((command) => !command.includes('mutation:changed'));
    assert.deepEqual(
      steps
        .map((step) => step.run ?? '')
        .filter(Boolean)
        .slice(0, setup.length),
      setup,
    );
    assert.equal(
      steps.indexOf(mutation ?? {}),
      steps.findIndex((step) => step.run === 'npm run build') + 1,
    );
    // The matrix value comes in through env; the plan already checked it is a kernel package.
    assert.deepEqual(mutation?.env, { PACKAGE: '${{ matrix.package }}' });
    assert.equal(script, 'npm run mutation -- "$PACKAGE"');
  });

  test("each package's report goes up, also after a failure or a timeout, and a re-run replaces it", () => {
    const upload = uploadOf(steps);
    assert.ok(upload, 'a step uploads the report');
    assert.equal(upload.if, 'always()');
    assert.deepEqual(upload.with, {
      name: 'mutation-report-${{ matrix.package }}',
      path: 'reports/mutation',
      'if-no-files-found': 'warn',
      'retention-days': 14,
      overwrite: true,
    });
    assert.ok(steps.indexOf(upload) > steps.indexOf(mutation ?? {}));
  });

  test("the reports job gathers every package's report, lists the timed-out mutants and uploads them together", () => {
    const download = gather.find((step) => step.uses?.startsWith('actions/download-artifact@'));
    assert.ok(download, 'a step downloads the reports');
    assert.deepEqual(download.with, {
      pattern: 'mutation-report-*',
      path: 'reports/mutation',
      'merge-multiple': true,
    });
    // The pattern takes every package's report and never the gathered one of an earlier attempt.
    const pattern = new RegExp(`^${download.with.pattern.replace('*', '.*')}$`);
    assert.ok(pattern.test('mutation-report-backend-mongo'));
    assert.ok(!pattern.test('mutation-reports-1'));

    const timeouts = gather.find((step) => step.run === 'node scripts/mutation/bin/timeouts.ts');
    assert.ok(timeouts, 'a step lists the timeouts');
    const upload = uploadOf(gather);
    assert.ok(upload, 'a step uploads the reports');
    assert.deepEqual(upload.with, {
      name: 'mutation-reports-${{ github.run_attempt }}',
      path: 'reports/mutation',
      'if-no-files-found': 'warn',
      'retention-days': 14,
    });
    assert.ok(gather.indexOf(download) < gather.indexOf(timeouts));
    assert.ok(gather.indexOf(timeouts) < gather.indexOf(upload));
  });
});

describe('the ping workflow, the backup pinger (AC-OPERATIONS-3, docs/OPERATIONS.md §5 rules 2, 3 and 6)', () => {
  const steps = ping.jobs?.['ping']?.steps ?? [];
  const script = steps.map((step) => step.run ?? '').join('\n');

  /** The step's script at a moment (UTC), with `date +%s` and curl faked; what it printed. */
  function runAt(utc: string, event: string): string {
    const fakes = [
      'date() { if [ "$*" = "-u +%s" ]; then echo "$FAKE_NOW"; else command date "$@"; fi; }',
      'curl() { echo "CURL ${@: -1}"; }',
    ].join('\n');
    const run = spawnSync(BASH ?? 'bash', ['-c', `${fakes}\n${script}`], {
      encoding: 'utf8',
      env: {
        ...process.env,
        FAKE_NOW: String(Date.parse(utc) / 1000),
        RENDER_URL: 'https://bq-live.onrender.com/',
        EVENT: event,
      },
    });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  }

  test('runs every hour from 09:00 to 22:00 IST and by hand, with no rights, and calls only /ping', () => {
    assert.deepEqual(ping.on, { schedule: [{ cron: '30 3-16 * * *' }], workflow_dispatch: null });
    assert.deepEqual(ping.permissions, {});
    assert.equal(steps.length, 1);
    assert.match(script, /"\$\{RENDER_URL%\/\}\/ping"$/m);
    assert.doesNotMatch(script, /\/ready|\/api|\/wake\b|\/health/);
  });

  test.runIf(BASH !== undefined)(
    'a scheduled run late past the window wakes nothing; inside it, or by hand, it calls /ping',
    () => {
      const cases: [string, string, boolean][] = [
        ['2026-12-19T03:30:00Z', 'schedule', true], // 09:00 IST
        ['2026-12-19T17:29:00Z', 'schedule', true], // 22:59 IST
        ['2026-12-19T03:29:00Z', 'schedule', false], // 08:59 IST
        ['2026-12-19T17:30:00Z', 'schedule', false], // 23:00 IST
        ['2026-12-18T20:44:49Z', 'schedule', false], // 02:14 IST, a run GitHub started late
        ['2026-12-18T20:44:49Z', 'workflow_dispatch', true],
      ];
      for (const [utc, event, wakes] of cases) {
        const printed = runAt(utc, event);
        assert.equal(
          printed.includes('CURL https://bq-live.onrender.com/ping'),
          wakes,
          `${utc} ${event}: ${printed}`,
        );
        if (!wakes) assert.match(printed, /outside 09:00-22:59: not waking the server/);
      }
    },
  );
});
