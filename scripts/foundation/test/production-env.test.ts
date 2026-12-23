import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse } from 'yaml';
import { describe, expect, test } from 'vitest';

import { clusterNamesOf, PUBLIC_KEY, uriKeyOf } from '../src/backup/clusters.ts';
import { ROOT } from '../src/constants/paths.ts';
import {
  BLUEPRINT_FILE,
  BUILD_COMMAND,
  blueprintEnv,
  blueprintNameProblems,
  blueprintProblems,
  envTableProblems,
  LAPTOP_TABLE_LABEL,
  LIVE_TABLE_LABEL,
  liveServiceNames,
  NODE_START,
  productionEnvProblems,
  productionKeysOf,
  RENDER_BUILD_FILE,
  RENDER_START_FILE,
  renderScriptProblems,
  START_COMMAND,
  tableRows,
  type Blueprint,
  type EnvKeySources,
} from '../src/production-env.ts';

const blueprint = () =>
  parse(readFileSync(join(ROOT, BLUEPRINT_FILE), 'utf8')) as Required<Blueprint> & {
    services: Record<string, unknown>[];
  };

describe('the live settings of this repository (docs/OPERATIONS.md §3 and §4, D-480)', () => {
  test("render.yaml, every deployable's .env.example and the table of live env keys agree", () => {
    expect(productionEnvProblems(ROOT)).toEqual([]);
  });

  test('D-495 rule 1: media is live, every one of its keys in render.yaml', () => {
    const keys = productionKeysOf(ROOT).get('backend/media') ?? [];
    expect(keys.length).toBeGreaterThan(0);
    const blueprintKeys = new Set(blueprintEnv(blueprint()).map((envVar) => envVar.key));
    expect(keys.filter((key) => !blueprintKeys.has(key))).toEqual([]);
  });

  test('the table has every key of the gateway and the logs service', () => {
    const operations = readFileSync(join(ROOT, 'docs', 'OPERATIONS.md'), 'utf8');
    const names = tableRows(operations, LIVE_TABLE_LABEL).map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining(['GATEWAY_APP_SECRETS', 'LOGS_MONGO_URI', 'GATEWAY_PROXY_HOPS']),
    );
    // The backup reads every live database, so each has its read-only user here (D-543).
    const backups = clusterNamesOf(blueprintEnv(blueprint())).map(({ service }) => service);
    expect(tableRows(operations, LAPTOP_TABLE_LABEL)).toEqual([
      { name: 'LOGS_RELEASE_MONGO_URI', secret: true },
      { name: 'AUDIT_RELEASE_MONGO_URI', secret: true },
      ...backups.map((service) => ({ name: uriKeyOf(service), secret: true })),
      { name: PUBLIC_KEY, secret: false },
    ]);
  });
});

describe('blueprintProblems (27-operations ST-1)', () => {
  test('the Blueprint as it is has none', () => {
    expect(blueprintProblems(blueprint())).toEqual([]);
  });

  test('a second web service, a database, or a missing Key Value is one problem each', () => {
    const base = blueprint();
    const [web, store] = base.services;
    expect(blueprintProblems({ services: [web ?? {}, web ?? {}, store ?? {}] })).toContain(
      'the Blueprint is one web service and one Key Value, nothing more (D-056)',
    );
    expect(blueprintProblems({ ...base, databases: [{ name: 'db' }] })).toEqual([
      'the Blueprint has a database',
    ]);
    expect(blueprintProblems({ services: [web ?? {}] })).toContain(
      'the Blueprint is one web service and one Key Value, nothing more (D-056)',
    );
  });

  test('each setting of OPERATIONS §3 rule 2 is checked', () => {
    const base = blueprint();
    const web = base.services[0] ?? {};
    const store = base.services[1] ?? {};
    const changed = (
      webChange: Record<string, unknown>,
      storeChange: Record<string, unknown> = {},
    ) =>
      blueprintProblems({
        services: [
          { ...web, ...webChange },
          { ...store, ...storeChange },
        ],
      });

    expect(changed({ plan: 'starter' })).toEqual(['web.plan is "starter", not "free"']);
    expect(changed({ region: 'oregon' })).toEqual(['web.region is "oregon", not "singapore"']);
    expect(changed({ runtime: 'docker' })).toEqual(['web.runtime is "docker", not "node"']);
    expect(changed({ branch: 'prerelease' })).toEqual([
      'web.branch is "prerelease", not "release"',
    ]);
    expect(changed({ autoDeployTrigger: 'commit' })).toEqual([
      'web.autoDeployTrigger is "commit", not "checksPass"',
    ]);
    expect(changed({ healthCheckPath: '/ready' })).toEqual([
      'web.healthCheckPath is "/ready", not "/health"',
    ]);
    expect(changed({ startCommand: 'npm start' })).toEqual([
      `web.startCommand is "npm start", not ${JSON.stringify(START_COMMAND)}`,
    ]);
    expect(changed({ maxShutdownDelaySeconds: 20 })).toEqual([
      'web.maxShutdownDelaySeconds is 20, not 30',
    ]);
    expect(changed({ buildCommand: 'npm ci' })).toEqual([
      `web.buildCommand is "npm ci", not ${JSON.stringify(BUILD_COMMAND)}`,
    ]);
    expect(changed({ buildCommand: undefined, buildFilter: undefined })).toHaveLength(6);
    expect(changed({ buildFilter: { paths: ['backend/**'] } })).toEqual([
      'web.buildFilter.paths does not have packages/backend/**',
      'web.buildFilter.paths does not have packages/shared/**',
      'web.buildFilter.paths does not have package-lock.json',
      'web.buildFilter.paths does not have scripts/render/**',
    ]);
    expect(
      changed({}, { plan: 'starter', region: 'oregon', maxmemoryPolicy: 'allkeys-lru' }),
    ).toEqual([
      'keyvalue.plan is "starter", not "free"',
      'keyvalue.region is "oregon", not "singapore"',
      'keyvalue.maxmemoryPolicy is "allkeys-lru", not "noeviction"',
    ]);
    for (const ipAllowList of [[{ source: '0.0.0.0/0' }], undefined]) {
      expect(changed({}, { ipAllowList })).toEqual([
        'keyvalue.ipAllowList must be empty: only the private network reaches it',
      ]);
    }
  });

  test('NODE_ENV, the thread pool, the mode and the Redis URL of the Key Value', () => {
    const base = blueprint();
    const web = base.services[0] as { envVars: { key: string }[] };
    const store = base.services[1] ?? {};
    const without = (key: string, replacement?: Record<string, unknown>) =>
      blueprintProblems({
        services: [
          {
            ...web,
            envVars: [
              ...web.envVars.filter((envVar) => envVar.key !== key),
              ...(replacement === undefined ? [] : [{ key, ...replacement }]),
            ],
          },
          store,
        ],
      });
    expect(without('NODE_ENV', { value: 'development' })).toEqual([
      'NODE_ENV is "development", not "production"',
    ]);
    expect(without('UV_THREADPOOL_SIZE')).toEqual(['UV_THREADPOOL_SIZE is undefined, not "2"']);
    expect(without('GATEWAY_MODE', { value: 'split' })).toEqual([
      'GATEWAY_MODE is "split", not "bundle"',
    ]);
    const redisProblem = "GATEWAY_REDIS_URL does not come from the Key Value's connectionString";
    expect(without('GATEWAY_REDIS_URL', { value: 'redis://x' })).toEqual([redisProblem]);
    for (const fromService of [
      { type: 'pserv', name: 'bq-live-kv', property: 'connectionString' },
      { type: 'keyvalue', name: 'another', property: 'connectionString' },
      { type: 'keyvalue', name: 'bq-live-kv', property: 'host' },
    ]) {
      expect(without('GATEWAY_REDIS_URL', { fromService })).toEqual([redisProblem]);
    }
  });
});

describe('the names of the live web service and Key Value (QA-OPS-001, D-481, D-485)', () => {
  const operations = () => readFileSync(join(ROOT, 'docs', 'OPERATIONS.md'), 'utf8');

  test('OPERATIONS §3 rule 2 names the adopted bq-live and bq-live-kv, and render.yaml has them', () => {
    const names = liveServiceNames(operations());
    expect(names).toEqual({ web: 'bq-live', store: 'bq-live-kv' });
    expect(blueprintNameProblems(blueprint(), names)).toEqual([]);
  });

  test('a Blueprint with other names would make a second web service and Key Value', () => {
    const [web, store] = blueprint().services;
    const renamed = {
      services: [
        { ...web, name: 'beautinique-api' },
        { ...store, name: 'beautinique-kv' },
      ],
    };
    expect(blueprintNameProblems(renamed, liveServiceNames(operations()))).toEqual([
      'web.name is "beautinique-api", not "bq-live"',
      'keyvalue.name is "beautinique-kv", not "bq-live-kv"',
    ]);
    expect(blueprintNameProblems({}, { web: 'bq-live', store: 'bq-live-kv' })).toEqual([
      'web.name is undefined, not "bq-live"',
      'keyvalue.name is undefined, not "bq-live-kv"',
    ]);
  });

  test('the names come from rule 2 of §3 only', () => {
    const rule2 =
      '2. Render ki web service `web-one` (`https://web-one.onrender.com`) aur Key Value `kv-one`; aage.';
    expect(liveServiceNames(['## 3. Release', '', '1. Pehla.', rule2].join('\n'))).toEqual({
      web: 'web-one',
      store: 'kv-one',
    });
    expect(liveServiceNames(['## 2. CI', rule2, '## 3. Release', '1. Pehla.'].join('\n'))).toEqual(
      {},
    );
    expect(
      liveServiceNames(['## 3. Release', '1. Pehla.', '## 4. Secrets', rule2].join('\n')),
    ).toEqual({});
    expect(liveServiceNames(rule2)).toEqual({});
    expect(liveServiceNames(['## 3. Release', '2. Render, bina naam.'].join('\n'))).toEqual({
      web: undefined,
      store: undefined,
    });
  });

  test('a rule 2 without both names is a problem itself', () => {
    const problem = 'docs/OPERATIONS.md §3 rule 2 does not name the web service and the Key Value';
    expect(blueprintNameProblems(blueprint(), {})).toEqual([problem]);
    expect(blueprintNameProblems(blueprint(), { web: 'bq-live' })).toEqual([problem]);
    expect(blueprintNameProblems(blueprint(), { store: 'bq-live-kv' })).toEqual([problem]);
  });
});

describe('envTableProblems (27-operations ST-4)', () => {
  const sources = (change: Partial<EnvKeySources> = {}): EnvKeySources => ({
    productionKeys: new Map([
      ['backend/gateway', ['GATEWAY_APP_SECRETS', 'GATEWAY_PORT']],
      ['frontend/master', ['MASTER_PUBLIC_KEY']],
    ]),
    blueprintEnv: [
      { key: 'NODE_ENV', value: 'production' },
      { key: 'GATEWAY_APP_SECRETS', sync: false },
      { key: 'GATEWAY_PORT', value: '10000' },
    ],
    liveRows: [
      { name: 'NODE_ENV', secret: false },
      { name: 'GATEWAY_APP_SECRETS', secret: true },
      { name: 'GATEWAY_PORT', secret: false },
      { name: 'MASTER_PUBLIC_KEY', secret: false },
    ],
    laptopRows: [{ name: 'LOGS_RELEASE_MONGO_URI', secret: true }],
    ...change,
  });

  test('keys, Blueprint and table that agree have none; an app key need not be in the Blueprint', () => {
    expect(envTableProblems(sources())).toEqual([]);
  });

  test('a key with no row, a row with no key, and a row twice', () => {
    const { liveRows } = sources();
    expect(envTableProblems(sources({ liveRows: liveRows.slice(1) }))).toEqual([
      'NODE_ENV has no row in the table of live env keys',
    ]);
    expect(
      envTableProblems(sources({ liveRows: [...liveRows, { name: 'OLD_KEY', secret: false }] })),
    ).toEqual(['OLD_KEY is in the table, but no .env.example, render.yaml or vercel.json has it']);
    expect(
      envTableProblems(sources({ liveRows: [...liveRows, { name: 'NODE_ENV', secret: false }] })),
    ).toEqual(['NODE_ENV has two rows']);
  });

  test('a backend key that is not in render.yaml', () => {
    expect(
      envTableProblems(
        sources({ blueprintEnv: sources().blueprintEnv.filter((v) => v.key !== 'GATEWAY_PORT') }),
      ),
    ).toEqual(['GATEWAY_PORT (backend/gateway) is not in render.yaml']);
  });

  test('a secret whose value render.yaml writes', () => {
    expect(
      envTableProblems(
        sources({
          blueprintEnv: [
            { key: 'NODE_ENV', value: 'production' },
            { key: 'GATEWAY_APP_SECRETS', value: 'leaked' },
            { key: 'GATEWAY_PORT', value: '10000' },
          ],
        }),
      ),
    ).toEqual(['GATEWAY_APP_SECRETS is a secret, and render.yaml writes its value']);
  });

  test('a laptop credential that Render or an app reads', () => {
    expect(
      envTableProblems(
        sources({
          laptopRows: [
            { name: 'LOGS_RELEASE_MONGO_URI', secret: true },
            { name: 'GATEWAY_PORT', secret: false },
          ],
          liveRows: sources().liveRows.filter((row) => row.name !== 'GATEWAY_PORT'),
        }),
      ),
    ).toEqual(['GATEWAY_PORT is a laptop credential, but Render or an app reads it']);
  });
});

describe('tableRows', () => {
  const markdown = [
    'Some text.',
    '',
    '**Live env keys** (Render):',
    '',
    '| Naam | Secret | Kaam |',
    '| ---- | ------ | ---- |',
    '| `A_KEY` | Haan | one |',
    '| `B_KEY` | Nahi | two |',
    '| not a key | Haan | three |',
    '',
    '| `C_KEY` | Haan | another table |',
  ].join('\n');

  test('the rows of the table right after the label, and no further', () => {
    expect(tableRows(markdown, '**Live env keys')).toEqual([
      { name: 'A_KEY', secret: true },
      { name: 'B_KEY', secret: false },
    ]);
  });

  test('a label that is not there has no rows', () => {
    expect(tableRows(markdown, '**Nothing')).toEqual([]);
  });

  test("the Blueprint's env is its web service's", () => {
    expect(blueprintEnv({ services: [{ type: 'keyvalue' }] })).toEqual([]);
    expect(blueprintEnv({})).toEqual([]);
  });
});

describe("renderScriptProblems: Render's build and start files (D-509)", () => {
  const build = readFileSync(join(ROOT, RENDER_BUILD_FILE), 'utf8');
  const start = readFileSync(join(ROOT, RENDER_START_FILE), 'utf8');

  test('the files as they are have none', () => {
    expect(renderScriptProblems(build, start)).toEqual([]);
  });

  test('npx, a store-dir variable that stays, or a start that is not exec of node is caught', () => {
    const turbo = '"$TURBO" run';
    expect(renderScriptProblems(build.replace(turbo, 'npx turbo run'), start)).toEqual([
      `${RENDER_BUILD_FILE} does not have "$TURBO" run build --filter=@beautinique/service-gateway...`,
      `${RENDER_BUILD_FILE} runs npx`,
    ]);
    expect(
      renderScriptProblems(build.replace(turbo, 'node_modules/.bin/turbo run'), start),
    ).toEqual([
      `${RENDER_BUILD_FILE} does not have "$TURBO" run build --filter=@beautinique/service-gateway...`,
      `${RENDER_BUILD_FILE} runs turbo through its node launcher`,
    ]);
    const unset = 'unset npm_config_store_dir NPM_CONFIG_STORE_DIR\n';
    expect(renderScriptProblems(build.replace(unset, ''), start)).toEqual([
      `${RENDER_BUILD_FILE} does not have unset npm_config_store_dir NPM_CONFIG_STORE_DIR`,
    ]);
    expect(
      renderScriptProblems(build.replace(unset, '').replace('npm ci', `${unset}npm ci`), start),
    ).toEqual([`${RENDER_BUILD_FILE} runs npm before the store-dir variable goes`]);
    expect(renderScriptProblems(build, start.replace('exec node', 'node'))).toEqual([
      `${RENDER_START_FILE} does not have exec ${NODE_START}`,
    ]);
    expect(renderScriptProblems('', '')).toHaveLength(10);
  });

  test("npm into Node's read-only global folder, or npm ci before its npm is in PATH, is caught", () => {
    const prefix = ' --prefix "$NPM_PREFIX"';
    expect(renderScriptProblems(build.replace(prefix, ''), start)).toEqual([
      `${RENDER_BUILD_FILE} does not have npm install --global --prefix "$NPM_PREFIX"`,
      `${RENDER_BUILD_FILE} installs npm into Node's read-only global folder`,
    ]);
    const path = 'PATH="$NPM_PREFIX/bin:$PATH"\n';
    expect(
      renderScriptProblems(build.replace(path, '').replace('npm ci', `${path}npm ci`), start),
    ).toEqual([]);
    expect(
      renderScriptProblems(
        build.replace(path, '').replace('TURBO_TELEMETRY', `${path}TURBO_TELEMETRY`),
        start,
      ),
    ).toEqual([`${RENDER_BUILD_FILE} runs npm ci before its npm comes first in PATH`]);
  });

  test('a word in a comment is not a command', () => {
    const commented = build.replace('npm ci --include=dev', '# npm ci --include=dev');
    expect(renderScriptProblems(`${commented}\n# npx turbo`, start)).toEqual([
      `${RENDER_BUILD_FILE} does not have npm ci --include=dev`,
    ]);
  });
});
