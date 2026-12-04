import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as prettier from 'prettier';
import { describe, test } from 'vitest';

import { ROOT } from '../src/constants/paths.ts';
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

describe('every workflow (SR-082)', () => {
  test('AC-FOUNDATION-7: no rights by default, no pull_request_target, actions pinned to a SHA, a time limit per job', () => {
    assert.ok(workflows.length >= 2, 'ci.yml and wake.yml');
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
      'guard',
      'mutation',
      'static',
      'test',
    ]);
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
      /gitleaks" git --config \.gitleaks\.toml --log-opts="--full-history HEAD" --redact .*--exit-code 1/,
    );
    assert.match(commands, /node --test \.github\/scripts\/branch-flow\.test\.mjs/);
    assert.match(commands, /node \.github\/scripts\/branch-flow\.mjs/);
    assert.match(commands, /npm audit --audit-level=high --package-lock-only/);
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
      'npm run infra:up -- backend mail',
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
