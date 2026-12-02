import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse } from 'yaml';
import { describe, expect, test } from 'vitest';

import { ROOT } from '../src/constants/paths.ts';
import {
  BLUEPRINT_FILE,
  blueprintEnv,
  blueprintProblems,
  envTableProblems,
  LAPTOP_TABLE_LABEL,
  LIVE_TABLE_LABEL,
  productionEnvProblems,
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

  test('the table has every key of the gateway and the logs service', () => {
    const operations = readFileSync(join(ROOT, 'docs', 'OPERATIONS.md'), 'utf8');
    const names = tableRows(operations, LIVE_TABLE_LABEL).map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining(['GATEWAY_APP_SECRETS', 'LOGS_MONGO_URI', 'GATEWAY_PROXY_HOPS']),
    );
    expect(tableRows(operations, LAPTOP_TABLE_LABEL)).toEqual([
      { name: 'LOGS_RELEASE_MONGO_URI', secret: true },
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
      'web.buildCommand does not have devEngines.packageManager.version',
      'web.buildCommand does not have npm ci --include=dev',
      'web.buildCommand does not have --filter=@beautinique/service-gateway...',
    ]);
    expect(changed({ buildCommand: undefined, buildFilter: undefined })).toHaveLength(7);
    expect(changed({ buildFilter: { paths: ['backend/**'] } })).toEqual([
      'web.buildFilter.paths does not have packages/backend/**',
      'web.buildFilter.paths does not have packages/shared/**',
      'web.buildFilter.paths does not have package-lock.json',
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
      { type: 'pserv', name: 'beautinique-kv', property: 'connectionString' },
      { type: 'keyvalue', name: 'another', property: 'connectionString' },
      { type: 'keyvalue', name: 'beautinique-kv', property: 'host' },
    ]) {
      expect(without('GATEWAY_REDIS_URL', { fromService })).toEqual([redisProblem]);
    }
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
    ).toEqual(['OLD_KEY is in the table, but no .env.example or render.yaml has it']);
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
