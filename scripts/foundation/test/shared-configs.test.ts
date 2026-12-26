import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ESLint, Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { afterAll, describe, test } from 'vitest';

import { COVERAGE_LIMITS, coverageThresholds } from '../../../configs/vitest/coverage.ts';
import { unmatchedCriticalGlobs, workspaceTestConfig } from '../../../configs/vitest/workspace.ts';
import { ROOT } from '../src/constants/paths.ts';
import { cleanEnv } from './utils/env.ts';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const TSC = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
const VITEST = join(ROOT, 'node_modules', 'vitest', 'vitest.mjs');

function run(args: string[], cwd: string) {
  const result = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env: cleanEnv() });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('ESLint (configs/eslint/base.js)', () => {
  test('AC-FOUNDATION-6: an `any` and a floating promise fail lint with file, line and rule', async () => {
    // Fixtures are ignored by the repository's lint; `ignore: false` lints the wrong example anyway.
    const eslint = new ESLint({ cwd: ROOT, ignore: false });
    const [result] = await eslint.lintFiles([join(FIXTURES, 'lint', 'bad.ts')]);
    assert.ok(result, 'ESLint returned no result for the fixture');
    assert.match(result.filePath, /bad\.ts$/);

    const found = result.messages.map((m) => `${String(m.line)}:${m.ruleId ?? 'parse error'}`);
    assert.ok(found.includes('2:@typescript-eslint/no-explicit-any'), found.join(', '));
    // Only a type-aware rule sees this one: the config really reads the types.
    assert.ok(found.includes('11:@typescript-eslint/no-floating-promises'), found.join(', '));
    // Type-aware lint builds a TypeScript program first: seconds, not a unit test's 5 s budget.
  }, 60_000);

  test("a skill's kit/ knows the browser, its scripts/ do not", async () => {
    const eslint = new ESLint({ cwd: ROOT });
    const rulesFor = async (file: string) => {
      const filePath = join(ROOT, '.claude/skills/linkedin-video', file);
      const results = await eslint.lintText('new OffscreenCanvas(1, 1);\n', { filePath });
      return results.flatMap(({ messages }) => messages.map(({ ruleId }) => ruleId));
    };
    assert.deepEqual(await rulesFor('kit/colours.js'), []);
    assert.deepEqual(await rulesFor('scripts/film.mjs'), ['no-undef']);
  });
});

describe('the injected clock lint (RULES RT-13, D-470)', () => {
  const CLOCK_RULES = ['no-restricted-properties', 'no-restricted-syntax'];

  async function clockRules(path: string): Promise<Linter.RulesRecord> {
    const eslint = new ESLint({ cwd: ROOT });
    const config = (await eslint.calculateConfigForFile(join(ROOT, path))) as
      Linter.Config | undefined;
    const rules = config?.rules ?? {};
    const found: Linter.RulesRecord = {};
    for (const rule of CLOCK_RULES) {
      const entry = rules[rule];
      if (entry !== undefined) found[rule] = entry;
    }
    return found;
  }

  test('RT-13: package, service and app source gets it; the clock package, tests and scripts do not', async () => {
    const covered = [
      'packages/shared/money/src/money.ts',
      'packages/backend/events/src/utils/ist.ts',
      'backend/identity/src/main.ts',
      'frontend/customer/src/app.tsx',
    ];
    const free = [
      'packages/shared/clock/src/clock.ts',
      'packages/backend/events/test/outbox.test.ts',
      'packages/backend/mongo/test/utils/mongo.ts',
      'frontend/customer/src/cart.test.tsx',
      'scripts/foundation/src/dev-data.ts',
      'scripts/packages/bin/packages.ts',
    ];
    for (const path of covered) {
      assert.deepEqual(Object.keys(await clockRules(path)), CLOCK_RULES, path);
    }
    for (const path of free) {
      assert.deepEqual(await clockRules(path), {}, path);
    }
    // Loading the config imports typescript-eslint once: about a second, more on a slow CI runner.
  }, 30_000);

  test('RT-13: reading the real clock fails lint, a given time does not', async () => {
    // The rules exactly as the config sets them, on plain JavaScript: no TypeScript program needed.
    const linter = new Linter();
    const config: Linter.Config[] = [
      { rules: await clockRules('packages/shared/money/src/money.ts') },
    ];
    const flagged = (code: string) => linter.verify(code, config, 'source.js').map((m) => m.ruleId);

    for (const code of [
      'Date.now();',
      'const t = Date.now;',
      'const { now } = Date;',
      'new Date();',
      'new Date;',
      'Date();',
    ]) {
      const found = flagged(code);
      assert.equal(found.length, 1, `${code} -> ${found.join(', ')}`);
    }
    for (const code of [
      'new Date(0);',
      "new Date('2026-11-27T00:00:00.000Z');",
      'clock.now();',
      "Date.parse('2026-11-27');",
      'Date.UTC(2026, 10, 27);',
    ]) {
      assert.deepEqual(flagged(code), [], code);
    }
  }, 30_000);
});

describe('the design token lint (DESIGN DS-4.10, AC-FRONTEND-KIT-2, D-474)', () => {
  async function syntaxRule(path: string): Promise<Linter.RuleEntry | undefined> {
    const eslint = new ESLint({ cwd: ROOT });
    const config = (await eslint.calculateConfigForFile(join(ROOT, path))) as
      Linter.Config | undefined;
    return config?.rules?.['no-restricted-syntax'];
  }

  function selectors(entry: Linter.RuleEntry | undefined): string[] {
    if (!Array.isArray(entry)) return [];
    return entry
      .slice(1)
      .map((option: unknown) => (option as { selector?: string }).selector ?? '');
  }

  test('frontend source gets it together with the clock rules; other code does not', async () => {
    for (const path of [
      'packages/frontend/styles/src/tokens/palette.ts',
      'frontend/customer/src/app.tsx',
    ]) {
      const found = selectors(await syntaxRule(path));
      assert.ok(
        found.some((selector) => selector.includes("callee.name='Date'")),
        path,
      );
      assert.ok(
        found.some((selector) => selector.includes('zIndex')),
        path,
      );
    }
    for (const path of [
      'packages/backend/events/src/outbox.ts',
      'frontend/customer/src/cart.test.tsx',
      'packages/frontend/styles/playground/main.tsx',
      'scripts/foundation/src/dev-data.ts',
    ]) {
      const found = selectors(await syntaxRule(path));
      assert.ok(!found.some((selector) => selector.includes('zIndex')), path);
    }
    // Loading the config imports typescript-eslint once: about a second, more on a slow CI runner.
  }, 30_000);

  test('a raw color or z-index fails lint, a design token does not', async () => {
    const rule = await syntaxRule('frontend/customer/src/app.tsx');
    assert.ok(rule !== undefined);
    const linter = new Linter();
    const config: Linter.Config[] = [
      {
        languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
        rules: { 'no-restricted-syntax': rule },
      },
    ];
    const flagged = (code: string) => linter.verify(code, config, 'source.js').map((m) => m.ruleId);

    for (const code of [
      "const a = 'bg-[#ff0000] p-4';",
      "const a = 'p-4 hover:text-[rgb(0_0_0)]';",
      'const a = `md:border-t-[oklch(0.5_0.1_20)] ${b}`;',
      "const a = 'z-50';",
      "const a = 'relative -z-10';",
      "const a = 'md:z-[5]';",
      "const a = <div style={{ color: '#fff' }} />;",
      "const a = <div style={{ backgroundColor: 'red' }} />;",
      'const a = <div style={{ zIndex: 10 }} />;',
    ]) {
      const found = flagged(code);
      assert.equal(found.length, 1, `${code} -> ${found.join(', ')}`);
    }
    for (const code of [
      "const a = 'bg-brand text-foreground z-modal';",
      "const a = 'bg-brand/12 border-border-strong';",
      "const a = 'w-[320px] grid-cols-[1fr_2fr] size-10';",
      "const a = <div style={{ color: 'currentColor', width: 10 }} />;",
      'const a = <div style={{ backgroundColor: `rgb(var(--brand-rgb))` }} />;',
    ]) {
      assert.deepEqual(flagged(code), [], code);
    }
  }, 30_000);
});

describe('the "popLayout" lint (DESIGN DS-4.11, D-505)', () => {
  test("a list whose leaving row needs an inline style fails lint, motion's other modes do not", async () => {
    const eslint = new ESLint({ cwd: ROOT });
    const linter = new Linter();
    for (const path of [
      'frontend/master/src/app.tsx',
      'packages/frontend/auth-ui/src/list.tsx',
      'packages/frontend/icons/src/icon.tsx',
    ]) {
      const own = (await eslint.calculateConfigForFile(join(ROOT, path))) as
        Linter.Config | undefined;
      const rule = own?.rules?.['no-restricted-syntax'];
      assert.ok(rule !== undefined, path);
      const config: Linter.Config[] = [
        {
          languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
          rules: { 'no-restricted-syntax': rule },
        },
      ];
      const flagged = (code: string) =>
        linter.verify(code, config, 'source.js').map((m) => m.message);
      for (const code of [
        'const a = <AnimatePresence mode="popLayout">{rows}</AnimatePresence>;',
        "const a = <AnimatePresence initial={false} mode={'popLayout'} />;",
        "const a = <AnimatePresence mode={still ? 'sync' : 'popLayout'} />;",
      ]) {
        const found = flagged(code);
        assert.equal(found.length, 1, `${path}: ${code} -> ${found.join(', ')}`);
        assert.match(found[0] ?? '', /CSP/);
      }
      for (const code of [
        'const a = <AnimatePresence>{rows}</AnimatePresence>;',
        'const a = <AnimatePresence mode="wait" initial={false}>{rows}</AnimatePresence>;',
      ]) {
        assert.deepEqual(flagged(code), [], code);
      }
    }
  }, 30_000);
});

describe('the own icons lint (RULES CR-26, DESIGN DS-7.1, D-476)', () => {
  async function iconRules(path: string): Promise<Linter.RulesRecord> {
    const eslint = new ESLint({ cwd: ROOT });
    const config = (await eslint.calculateConfigForFile(join(ROOT, path))) as
      Linter.Config | undefined;
    const rules = config?.rules ?? {};
    const found: Linter.RulesRecord = {};
    for (const rule of ['no-restricted-syntax', 'no-restricted-imports']) {
      const entry = rules[rule];
      if (entry !== undefined) found[rule] = entry;
    }
    return found;
  }

  const drawsSvg = (rules: Linter.RulesRecord) =>
    JSON.stringify(rules['no-restricted-syntax'] ?? []).includes("name.name='svg'");
  const importsRestricted = (rules: Linter.RulesRecord) => {
    const entry = rules['no-restricted-imports'];
    // ESLint gives the computed severity as a number: 2 is "error".
    return Array.isArray(entry) && (entry[0] === 2 || entry[0] === 'error');
  };

  test('frontend source gets it with the clock and token rules; the icons package, tests and playgrounds do not', async () => {
    for (const path of [
      'frontend/customer/src/app.tsx',
      'packages/frontend/test-utils/src/playground/shell.tsx',
    ]) {
      const rules = await iconRules(path);
      assert.ok(drawsSvg(rules), path);
      assert.ok(importsRestricted(rules), path);
      const syntax = JSON.stringify(rules['no-restricted-syntax']);
      assert.ok(syntax.includes("callee.name='Date'") && syntax.includes('zIndex'), path);
    }
    for (const path of [
      'packages/frontend/icons/src/icon.tsx',
      'packages/frontend/icons/src/copy/sources.ts',
      'frontend/customer/src/cart.test.tsx',
      'packages/frontend/styles/playground/main.tsx',
    ]) {
      const rules = await iconRules(path);
      assert.ok(!drawsSvg(rules), path);
      assert.ok(!importsRestricted(rules), path);
    }
    // The icons package still gets the clock and token rules.
    const icons = JSON.stringify(
      (await iconRules('packages/frontend/icons/src/icon.tsx'))['no-restricted-syntax'],
    );
    assert.ok(icons.includes("callee.name='Date'") && icons.includes('zIndex'));
    // Loading the config imports typescript-eslint once: about a second, more on a slow CI runner.
  }, 30_000);

  test('an SVG drawn in a component or an icon library fails lint, the icons package does not', async () => {
    const rules = await iconRules('frontend/customer/src/app.tsx');
    const linter = new Linter();
    const config: Linter.Config[] = [
      {
        languageOptions: {
          sourceType: 'module',
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        rules,
      },
    ];
    const flagged = (code: string) => linter.verify(code, config, 'source.js').map((m) => m.ruleId);

    for (const code of [
      'const a = <svg viewBox="0 0 24 24"><path d="M0 0" /></svg>;',
      "import { X } from 'lucide-react';",
      "import { FaHeart } from 'react-icons/fa';",
      "import { Icon } from '@iconify/react';",
      "import icons from '@iconify-json/solar';",
      "import { HeartIcon } from '@heroicons/react/24/outline';",
      "import { IconHeart } from '@tabler/icons-react';",
    ]) {
      const found = flagged(code);
      assert.equal(found.length, 1, `${code} -> ${found.join(', ')}`);
    }
    for (const code of [
      "import { CloseIcon } from '@beautinique/frontend-icons';",
      "import { IconCredits } from '@beautinique/frontend-icons/credits';",
      'const a = <CloseIcon label="Close" />;',
      'const a = <img src="/logo.png" alt="Beautinique" />;',
    ]) {
      assert.deepEqual(flagged(code), [], code);
    }
  }, 30_000);
});

describe('the own API client lint (RULES CR-27, D-477)', () => {
  const API_RULES = [
    'no-restricted-globals',
    'no-restricted-properties',
    '@typescript-eslint/no-restricted-imports',
  ];

  async function apiRules(path: string): Promise<Linter.RulesRecord> {
    const eslint = new ESLint({ cwd: ROOT });
    const config = (await eslint.calculateConfigForFile(join(ROOT, path))) as
      Linter.Config | undefined;
    const rules = config?.rules ?? {};
    const found: Linter.RulesRecord = {};
    for (const rule of API_RULES) {
      const entry = rules[rule];
      if (entry !== undefined) found[rule] = entry;
    }
    return found;
  }

  const restricted = (rules: Linter.RulesRecord, rule: string, text: string) => {
    const entry = rules[rule];
    return (
      Array.isArray(entry) &&
      (entry[0] === 2 || entry[0] === 'error') &&
      JSON.stringify(entry).includes(text)
    );
  };

  test('frontend source gets it, the icons package too; the API client, tests and playgrounds do not', async () => {
    for (const path of [
      'frontend/customer/src/app.tsx',
      'packages/frontend/test-utils/src/playground/shell.tsx',
      'packages/frontend/icons/src/icon.tsx',
    ]) {
      const rules = await apiRules(path);
      assert.ok(restricted(rules, 'no-restricted-globals', '"fetch"'), path);
      assert.ok(restricted(rules, 'no-restricted-properties', '"sendBeacon"'), path);
      // The clock's `Date.now` is carried, since this block replaces that list.
      assert.ok(restricted(rules, 'no-restricted-properties', '"now"'), path);
      assert.ok(restricted(rules, '@typescript-eslint/no-restricted-imports', '"axios"'), path);
    }
    for (const path of [
      'packages/frontend/api-client/src/transport.ts',
      'frontend/customer/src/cart.test.tsx',
      'packages/frontend/api-client/playground/main.tsx',
    ]) {
      const rules = await apiRules(path);
      assert.ok(!restricted(rules, 'no-restricted-globals', '"fetch"'), path);
      assert.ok(!restricted(rules, '@typescript-eslint/no-restricted-imports', '"axios"'), path);
    }
    // The API client keeps the clock's rule, and the icons package still has no core import rule.
    const client = await apiRules('packages/frontend/api-client/src/transport.ts');
    assert.ok(restricted(client, 'no-restricted-properties', '"now"'));
    const eslint = new ESLint({ cwd: ROOT });
    const icons = (await eslint.calculateConfigForFile(
      join(ROOT, 'packages/frontend/icons/src/icon.tsx'),
    )) as Linter.Config | undefined;
    assert.equal(icons?.rules?.['no-restricted-imports'], undefined);
  }, 30_000);

  test('an HTTP client, fetch, XMLHttpRequest, a beacon or an open connection fails lint; the client does not', async () => {
    const rules = await apiRules('frontend/customer/src/app.tsx');
    const linter = new Linter();
    const config: Linter.Config[] = [
      {
        files: ['**/*.ts'],
        languageOptions: { parser: tseslint.parser, sourceType: 'module' },
        plugins: { '@typescript-eslint': tseslint.plugin },
        rules,
      },
    ];
    const lint = (code: string) =>
      Promise.resolve(linter.verify(code, config, 'probe.ts').map((message) => message.ruleId));

    for (const code of [
      "import axios from 'axios';",
      "import ky from 'ky';",
      "import { ofetch } from 'ofetch';",
      "export const a = fetch('/api/v1/catalog/home');",
      "export const a = window.fetch('/api/v1/catalog/home');",
      "export const a = globalThis.fetch('/api/v1/catalog/home');",
      'export const a = new XMLHttpRequest();',
      "export const a = new WebSocket('wss://example.com');",
      "export const a = new EventSource('/api/v1/notify/stream');",
      "export const a = navigator.sendBeacon('/api/v1/logs');",
    ]) {
      const found = await lint(code);
      assert.equal(found.length, 1, `${code} -> ${found.join(', ')}`);
    }
    for (const code of [
      "import { createApiClient } from '@beautinique/frontend-api-client';\nexport const a = createApiClient;",
      "import { useQuery } from '@tanstack/react-query';\nexport const a = useQuery;",
    ]) {
      assert.deepEqual(await lint(code), [], code);
    }
  }, 60_000);
});

describe('the service wall lint (RULES CR-13, D-479)', () => {
  const WALL_RULES = ['no-restricted-imports', 'no-restricted-syntax'];
  async function wallRules(path: string): Promise<Linter.RulesRecord> {
    const eslint = new ESLint({ cwd: ROOT });
    const config = (await eslint.calculateConfigForFile(join(ROOT, path))) as
      Linter.Config | undefined;
    const rules = config?.rules ?? {};
    const found: Linter.RulesRecord = {};
    for (const rule of WALL_RULES) {
      const entry = rules[rule];
      if (entry !== undefined) found[rule] = entry;
    }
    return found;
  }

  test('the source of a service gets it; the gateway, a service test and a package do not', async () => {
    const wall = await wallRules('backend/identity/src/sessions.ts');
    for (const name of WALL_RULES) {
      assert.ok(JSON.stringify(wall[name]).includes('CR-13'), name);
    }
    for (const path of [
      'backend/gateway/src/main.ts',
      'backend/identity/test/sessions.test.ts',
      'packages/backend/server-kit/src/service.ts',
    ]) {
      const rules = await wallRules(path);
      assert.equal(rules['no-restricted-imports'], undefined, path);
      assert.ok(!JSON.stringify(rules).includes('CR-13'), path);
    }
  }, 30_000);

  test("another service's package or folder fails lint, static or dynamic; its facade and the service's own files do not", async () => {
    const linter = new Linter();
    const config: Linter.Config[] = [
      {
        files: ['**/*.ts'],
        languageOptions: { parser: tseslint.parser, sourceType: 'module' },
        rules: await wallRules('backend/identity/src/sessions.ts'),
      },
    ];
    const lint = (code: string) =>
      linter.verify(code, config, 'probe.ts').map((message) => message.ruleId);

    for (const code of [
      "import { createLogsService } from '@beautinique/service-logs';",
      "import { logsCollections } from '@beautinique/service-logs/dist/index.mjs';",
      "import { x } from '@beautinique/service-logs/facades';",
      "import type { LogsService } from '@beautinique/service-logs';",
      // The same code by its path, as an editor's auto-import writes it, also from a nested folder.
      "import { grants } from '../../logs/src/grants.ts';",
      "import type { Grant } from '../../logs/src/grants.ts';",
      "import '../../logs/src/main.ts';",
      "export * from '../../logs/src/grants.ts';",
      "export { grants } from '../../../logs/src/access/grants.ts';",
      "import { logs } from '../../logs/dist/index.mjs';",
      "import { release } from '../../logs/bin/release.ts';",
      "import { grants } from '../../../backend/logs/src/grants.ts';",
    ]) {
      assert.deepEqual(lint(code), ['no-restricted-imports'], code);
    }
    for (const code of [
      "const logs = await import('@beautinique/service-logs');",
      "const logs = await import('@beautinique/service-logs/dist/index.mjs');",
      "const { grants } = await import('../../logs/src/grants.ts');",
      "const load = () => import('../../../backend/logs/dist/index.mjs');",
    ]) {
      assert.deepEqual(lint(code), ['no-restricted-syntax'], code);
    }
    for (const code of [
      "import { logsFacade } from '@beautinique/service-logs/facade';",
      "import type { RequestLine } from '@beautinique/service-logs/facade';",
      "const facade = await import('@beautinique/service-logs/facade');",
      "import { createServerKit } from '@beautinique/backend-server-kit';",
      "import { config } from '../config.ts';",
      "import { release } from '../../bin/release.ts';",
      "const storage = await import('./storage/index.ts');",
    ]) {
      assert.deepEqual(lint(code), [], code);
    }
    // The wall's syntax list replaces the clock's, so it carries it (RT-13).
    for (const code of ['const now = new Date();', 'const text = Date();']) {
      assert.deepEqual(lint(code), ['no-restricted-syntax'], code);
    }
  }, 30_000);
});

// Each test runs tsc: seconds when the whole suite runs, not a unit test's 5 s budget.
describe('TypeScript (configs/typescript)', { timeout: 60_000 }, () => {
  test('AC-FOUNDATION-6: a type error fails typecheck with file, line and column', () => {
    const { status, output } = run(
      [TSC, '-p', join(FIXTURES, 'typecheck'), '--pretty', 'false'],
      ROOT,
    );
    assert.notEqual(status, 0, output);
    assert.match(output, /bad\.ts\(1,14\): error TS2322/);
    // noUncheckedIndexedAccess: an array element may be missing.
    assert.match(output, /bad\.ts\(4,14\): error TS2322/);
  });

  test('the root typecheck covers the root files, the CI guard scripts too (QA-FND-001)', () => {
    const { status, output } = run(
      [TSC, '-p', join(ROOT, 'tsconfig.json'), '--listFilesOnly'],
      ROOT,
    );
    assert.equal(status, 0, output);
    const listed = output.replaceAll('\\', '/');
    for (const file of [
      'eslint.config.js',
      'configs/vitest/workspace.ts',
      '.github/scripts/branch-flow.mjs',
      '.github/scripts/secret-scan.test.mjs',
    ]) {
      assert.ok(listed.includes(`/${file}`), `${file} is not typechecked`);
    }
  });

  test('the React base knows the browser, the Node base does not', () => {
    const react = run([TSC, '-p', join(FIXTURES, 'dom', 'tsconfig.react.json')], ROOT);
    assert.equal(react.status, 0, react.output);

    const node = run(
      [TSC, '-p', join(FIXTURES, 'dom', 'tsconfig.node.json'), '--pretty', 'false'],
      ROOT,
    );
    assert.notEqual(node.status, 0, node.output);
    assert.match(node.output, /page\.ts\(1,30\): error TS2584/);
  });
});

describe('coverage limits by area (configs/vitest)', () => {
  const gate = join(FIXTURES, 'coverage-gate');
  afterAll(() => {
    rmSync(join(gate, 'coverage'), { recursive: true, force: true });
  });

  test('RT-23: the limits are the ones RULES names', () => {
    assert.deepEqual(COVERAGE_LIMITS, {
      kernel: { branches: 90 },
      critical: { branches: 85 },
      standard: { lines: 70 },
    });
    assert.deepEqual(coverageThresholds({ area: 'kernel' }), { branches: 90 });
    assert.deepEqual(coverageThresholds({ critical: ['src/money/**'] }), {
      'src/money/**': { branches: 85 },
    });
    assert.deepEqual(coverageThresholds({}), {});
  });

  // The fixture's test covers one branch of three.
  const coverageRun = (area: string) =>
    run([VITEST, 'run', '--config', `vitest.${area}.config.ts`, '--coverage'], gate);

  test('RT-23: a kernel package below 90% branch coverage fails the run', () => {
    const { status, output } = coverageRun('kernel');
    assert.equal(status, 1, output);
    assert.match(output, /Coverage for branches \(\d+%\) does not meet global threshold \(90%\)/);
  }, 60_000);

  test('RT-23: money, stock and permissions code below 85% fails the run', () => {
    const { status, output } = coverageRun('critical');
    assert.equal(status, 1, output);
    assert.match(output, /does not meet "src\/sign\.ts" threshold \(85%\)/);
  }, 60_000);

  test('RT-23: a critical glob that matches no file stops the config instead of switching its limit off (QA-FND-002)', () => {
    assert.deepEqual(unmatchedCriticalGlobs(['src/sign.ts', 'src/**/*.ts'], gate), []);
    assert.deepEqual(unmatchedCriticalGlobs(['src/sign.ts', 'src/mony/**'], gate), ['src/mony/**']);
    assert.throws(
      () => workspaceTestConfig({ critical: ['src/mony/**'], root: gate }),
      /src\/mony\/\*\* match no file/,
    );
  });

  test('RT-23: the rest only reports its coverage', () => {
    const { status, output } = coverageRun('standard');
    assert.equal(status, 0, output);
    assert.match(output, /Coverage summary/);
  }, 60_000);
});

describe('the test files of a workspace (configs/vitest)', () => {
  test("D-472: a mutation run's backup of the package (.stryker-tmp) is never run as its tests (2026-12-04)", () => {
    const projects = (workspaceTestConfig().test?.projects ?? []) as {
      test?: { name?: string; exclude?: string[] };
    }[];
    assert.deepEqual(
      projects.map((project) => project.test?.name),
      ['unit', 'integration'],
    );
    for (const project of projects) {
      assert.ok(project.test?.exclude?.includes('**/.stryker-tmp/**'), project.test?.name);
      assert.ok(project.test?.exclude?.includes('**/backups/**'), project.test?.name);
    }
  });
});
