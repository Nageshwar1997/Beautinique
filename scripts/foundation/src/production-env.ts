// The live settings and env keys checked against each other (docs/OPERATIONS.md §3 rule 2 and §4,
// docs/tasks/27-operations/TASK.md §3.1, D-480, D-485): Render's Blueprint (`render.yaml`) and
// the names of the live service and Key Value, every deployable's `.env.example` and the table of
// live env keys.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse } from 'yaml';

import { deployablesWithEnvExample, keyValues, parseEnvExample } from './env-files.ts';
import { vercelEnvKeys } from './vercel-config.ts';

export const BLUEPRINT_FILE = 'render.yaml';
export const OPERATIONS_FILE = join('docs', 'OPERATIONS.md');

/** Render's build and start are files of the repository (D-509), and the Blueprint names them. */
export const RENDER_BUILD_FILE = 'scripts/render/build.sh';
export const RENDER_START_FILE = 'scripts/render/start.sh';
export const BUILD_COMMAND = `sh ${RENDER_BUILD_FILE}`;
export const START_COMMAND = `sh ${RENDER_START_FILE}`;
/** What the start file runs: `node` itself with its flags, never npm (docs/OPERATIONS.md §3 rule 2). */
export const NODE_START = 'node --max-old-space-size=256 backend/gateway/dist/main.mjs';
/** Render waits this long after SIGTERM; the gateway is done in 25 s (docs/OPERATIONS.md §3 rule 4). */
export const SHUTDOWN_DELAY_SECONDS = 30;

/** The labels in docs/OPERATIONS.md §4 that come right before each table. */
export const LIVE_TABLE_LABEL = '**Live env keys';
export const LAPTOP_TABLE_LABEL = '**Laptop ke live credentials';

export interface EnvVar {
  key: string;
  value?: unknown;
  sync?: unknown;
  fromService?: { type?: unknown; name?: unknown; property?: unknown };
}

export interface BlueprintService {
  type?: unknown;
  name?: unknown;
  runtime?: unknown;
  plan?: unknown;
  region?: unknown;
  branch?: unknown;
  autoDeployTrigger?: unknown;
  buildCommand?: unknown;
  startCommand?: unknown;
  healthCheckPath?: unknown;
  maxShutdownDelaySeconds?: unknown;
  buildFilter?: { paths?: unknown; ignoredPaths?: unknown };
  envVars?: EnvVar[];
  maxmemoryPolicy?: unknown;
  ipAllowList?: unknown;
}

export interface Blueprint {
  services?: BlueprintService[];
  databases?: unknown;
}

export interface TableRow {
  name: string;
  secret: boolean;
}

function expectValue(problems: string[], what: string, actual: unknown, wanted: unknown): void {
  if (actual !== wanted) {
    problems.push(`${what} is ${JSON.stringify(actual)}, not ${JSON.stringify(wanted)}`);
  }
}

/**
 * What is wrong with the Blueprint, against docs/OPERATIONS.md §3 rule 2: one free web service and
 * one free Key Value in Singapore and nothing else (D-056), the web service deployed from `release`
 * after the CI's checks, its health check, its build and its start command, and a Key Value that
 * evicts nothing and is reached only over Render's private network.
 */
export function blueprintProblems(blueprint: Blueprint): string[] {
  const problems: string[] = [];
  const services = blueprint.services ?? [];
  if (blueprint.databases !== undefined) problems.push('the Blueprint has a database');
  const webs = services.filter((service) => service.type === 'web');
  const stores = services.filter((service) => service.type === 'keyvalue');
  if (webs.length !== 1 || stores.length !== 1 || services.length !== 2) {
    problems.push('the Blueprint is one web service and one Key Value, nothing more (D-056)');
  }
  const [web] = webs;
  const [store] = stores;
  if (web !== undefined) {
    expectValue(problems, 'web.runtime', web.runtime, 'node');
    expectValue(problems, 'web.plan', web.plan, 'free');
    expectValue(problems, 'web.region', web.region, 'singapore');
    expectValue(problems, 'web.branch', web.branch, 'release');
    expectValue(problems, 'web.autoDeployTrigger', web.autoDeployTrigger, 'checksPass');
    expectValue(problems, 'web.healthCheckPath', web.healthCheckPath, '/health');
    expectValue(problems, 'web.buildCommand', web.buildCommand, BUILD_COMMAND);
    expectValue(problems, 'web.startCommand', web.startCommand, START_COMMAND);
    expectValue(
      problems,
      'web.maxShutdownDelaySeconds',
      web.maxShutdownDelaySeconds,
      SHUTDOWN_DELAY_SECONDS,
    );
    const paths = Array.isArray(web.buildFilter?.paths) ? (web.buildFilter.paths as unknown[]) : [];
    for (const path of [
      'backend/**',
      'packages/backend/**',
      'packages/shared/**',
      'package-lock.json',
      'scripts/render/**',
    ]) {
      if (!paths.includes(path)) problems.push(`web.buildFilter.paths does not have ${path}`);
    }
    const env = new Map((web.envVars ?? []).map((envVar) => [envVar.key, envVar]));
    expectValue(problems, 'NODE_ENV', env.get('NODE_ENV')?.value, 'production');
    expectValue(problems, 'UV_THREADPOOL_SIZE', env.get('UV_THREADPOOL_SIZE')?.value, '2');
    expectValue(problems, 'GATEWAY_MODE', env.get('GATEWAY_MODE')?.value, 'bundle');
    const redis = env.get('GATEWAY_REDIS_URL')?.fromService;
    if (
      redis?.type !== 'keyvalue' ||
      redis.name !== store?.name ||
      redis.property !== 'connectionString'
    ) {
      problems.push("GATEWAY_REDIS_URL does not come from the Key Value's connectionString");
    }
  }
  if (store !== undefined) {
    expectValue(problems, 'keyvalue.plan', store.plan, 'free');
    expectValue(problems, 'keyvalue.region', store.region, 'singapore');
    expectValue(problems, 'keyvalue.maxmemoryPolicy', store.maxmemoryPolicy, 'noeviction');
    if (!Array.isArray(store.ipAllowList) || store.ipAllowList.length !== 0) {
      problems.push('keyvalue.ipAllowList must be empty: only the private network reaches it');
    }
  }
  return problems;
}

export interface LiveServiceNames {
  web?: string | undefined;
  store?: string | undefined;
}

/**
 * The live web service and Key Value that docs/OPERATIONS.md §3 rule 2 names (D-481): the first
 * name in backticks after "web service" and after "Key Value" in that rule.
 */
export function liveServiceNames(operations: string): LiveServiceNames {
  const lines = operations.split(/\r?\n/);
  const section = lines.findIndex((line) => line.startsWith('## 3.'));
  const rule = lines.slice(section + 1).find((line) => /^(## |2\. )/.test(line));
  if (section < 0 || rule?.startsWith('2. ') !== true) return {};
  return {
    web: /web service[^`]*`([^`]+)`/.exec(rule)?.[1],
    store: /Key Value[^`]*`([^`]+)`/.exec(rule)?.[1],
  };
}

/**
 * The Blueprint's web service and Key Value carry the live names (D-485): Render matches a
 * Blueprint's resources by name and type, so another name would make a second web service (D-056).
 */
export function blueprintNameProblems(blueprint: Blueprint, names: LiveServiceNames): string[] {
  if (names.web === undefined || names.store === undefined) {
    return ['docs/OPERATIONS.md §3 rule 2 does not name the web service and the Key Value'];
  }
  const problems: string[] = [];
  const services = blueprint.services ?? [];
  const web = services.find((service) => service.type === 'web');
  const store = services.find((service) => service.type === 'keyvalue');
  expectValue(problems, 'web.name', web?.name, names.web);
  expectValue(problems, 'keyvalue.name', store?.name, names.store);
  return problems;
}

/** The env vars of the Blueprint's web service. */
export function blueprintEnv(blueprint: Blueprint): EnvVar[] {
  return blueprint.services?.find((service) => service.type === 'web')?.envVars ?? [];
}

/** The rows of the table that comes right after `label`: its name (in backticks) and its secret cell. */
export function tableRows(markdown: string, label: string): TableRow[] {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(label));
  if (start < 0) return [];
  const rows: TableRow[] = [];
  let inTable = false;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('|')) {
      inTable = true;
      const cells = line.split('|').map((cell) => cell.trim());
      const name = /^`([A-Z][A-Z0-9_]*)`$/.exec(cells[1] ?? '')?.[1];
      if (name !== undefined) rows.push({ name, secret: cells[2] === 'Haan' });
    } else if (inTable) {
      break;
    }
  }
  return rows;
}

export interface EnvKeySources {
  /** The PRODUCTION keys of each deployable's `.env.example`, by its folder (`backend/logs`). */
  productionKeys: ReadonlyMap<string, readonly string[]>;
  blueprintEnv: readonly EnvVar[];
  /** The env keys the apps' Vercel projects read (their template, D-505). */
  vercelKeys?: readonly string[];
  liveRows: readonly TableRow[];
  laptopRows: readonly TableRow[];
}

/**
 * What is wrong between the env keys and their table (docs/OPERATIONS.md §4 rule 1, D-480): every
 * live key has one row and the table has no other; every backend key is in the Blueprint, since
 * all services run in its one process; a secret never has its value in the Blueprint; and a key of
 * the laptop's live credentials is never in Render's env.
 */
export function envTableProblems({
  productionKeys,
  blueprintEnv: env,
  vercelKeys = [],
  liveRows,
  laptopRows,
}: EnvKeySources): string[] {
  const problems: string[] = [];
  const inBlueprint = new Map(env.map((envVar) => [envVar.key, envVar]));
  const live = new Map<string, TableRow>();
  for (const row of [...liveRows, ...laptopRows]) {
    if (live.has(row.name)) problems.push(`${row.name} has two rows`);
    live.set(row.name, row);
  }
  const laptop = new Set(laptopRows.map((row) => row.name));
  const wanted = new Set([...inBlueprint.keys(), ...vercelKeys]);
  for (const [deployable, keys] of productionKeys) {
    for (const key of keys) {
      wanted.add(key);
      if (deployable.startsWith('backend/') && !inBlueprint.has(key)) {
        problems.push(`${key} (${deployable}) is not in render.yaml`);
      }
    }
  }
  for (const key of wanted) {
    if (laptop.has(key))
      problems.push(`${key} is a laptop credential, but Render or an app reads it`);
    else if (!live.has(key)) problems.push(`${key} has no row in the table of live env keys`);
  }
  for (const row of liveRows) {
    if (!wanted.has(row.name)) {
      problems.push(
        `${row.name} is in the table, but no .env.example, render.yaml or vercel.json has it`,
      );
    }
    const envVar = inBlueprint.get(row.name);
    if (row.secret && envVar?.value !== undefined) {
      problems.push(`${row.name} is a secret, and render.yaml writes its value`);
    }
  }
  return problems;
}

/** The PRODUCTION keys of every deployable's `.env.example` under `root`. */
export function productionKeysOf(root: string): Map<string, string[]> {
  return new Map(
    deployablesWithEnvExample(root).map((deployable) => {
      const text = readFileSync(join(root, deployable, '.env.example'), 'utf8');
      const keys = keyValues(parseEnvExample(text).sections.PRODUCTION).map(([key]) => key);
      return [deployable, keys];
    }),
  );
}

const STORE_DIR_UNSET = 'unset npm_config_store_dir NPM_CONFIG_STORE_DIR';
const NPM_TO_PREFIX = 'npm install --global --prefix "$NPM_PREFIX"';
const PREFIX_IN_PATH = 'PATH="$NPM_PREFIX/bin:$PATH"';
const TURBO_BINARY = 'TURBO=$(ls node_modules/@turbo/*/bin/turbo)';

/**
 * What is wrong with Render's build and start files (D-509). The build: the store-dir variable
 * Render's machine sets goes before npm first runs, then the npm of devEngines into a folder of the
 * build's own (Render's own Node keeps its global modules on a read-only disk) that comes first in
 * PATH before `npm ci` with the dev dependencies, and turbo's own binary from node_modules for the
 * gateway and its dependencies: never npx, which hands npm's config files to every turbo task as
 * variables, and never turbo's node launcher, since Render's node puts Node's older npm first in
 * PATH for what it runs and turbo looks npm up in PATH.
 * The start: `exec` of node, so Render's SIGTERM reaches the gateway. Both stop at the first
 * failing line.
 */
export function renderScriptProblems(build: string, start: string): string[] {
  const problems: string[] = [];
  const buildLines = commandLines(build);
  const has = (lines: string[], part: string) => lines.some((line) => line.includes(part));
  for (const part of [
    'set -eu',
    STORE_DIR_UNSET,
    'devEngines.packageManager.version',
    NPM_TO_PREFIX,
    PREFIX_IN_PATH,
    'npm ci --include=dev',
    TURBO_BINARY,
    '"$TURBO" run build --filter=@beautinique/service-gateway...',
  ]) {
    if (!has(buildLines, part)) problems.push(`${RENDER_BUILD_FILE} does not have ${part}`);
  }
  const unsetAt = buildLines.findIndex((line) => line.includes(STORE_DIR_UNSET));
  const npmAt = buildLines.findIndex((line) => line.startsWith('npm '));
  if (unsetAt !== -1 && npmAt !== -1 && unsetAt > npmAt) {
    problems.push(`${RENDER_BUILD_FILE} runs npm before the store-dir variable goes`);
  }
  if (
    buildLines.some((line) => /\bnpm install --global\b/.test(line) && !line.includes('--prefix'))
  ) {
    problems.push(`${RENDER_BUILD_FILE} installs npm into Node's read-only global folder`);
  }
  const pathAt = buildLines.findIndex((line) => line.includes(PREFIX_IN_PATH));
  const ciAt = buildLines.findIndex((line) => line.includes('npm ci'));
  if (pathAt !== -1 && ciAt !== -1 && pathAt > ciAt) {
    problems.push(`${RENDER_BUILD_FILE} runs npm ci before its npm comes first in PATH`);
  }
  if (buildLines.some((line) => line.includes('node_modules/.bin/turbo'))) {
    problems.push(`${RENDER_BUILD_FILE} runs turbo through its node launcher`);
  }
  if (buildLines.some((line) => /\bnpx\b/.test(line))) {
    problems.push(`${RENDER_BUILD_FILE} runs npx`);
  }
  const startLines = commandLines(start);
  if (!has(startLines, 'set -eu')) problems.push(`${RENDER_START_FILE} does not have set -eu`);
  if (!startLines.includes(`exec ${NODE_START}`)) {
    problems.push(`${RENDER_START_FILE} does not have exec ${NODE_START}`);
  }
  return problems;
}

/** The lines of a shell script that run something: no blank line, no comment. */
function commandLines(script: string): string[] {
  return script
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

/** Every problem of the live settings and env keys of the repository at `root`. */
export function productionEnvProblems(root: string): string[] {
  const blueprint = parse(readFileSync(join(root, BLUEPRINT_FILE), 'utf8')) as Blueprint;
  const operations = readFileSync(join(root, OPERATIONS_FILE), 'utf8');
  return [
    ...blueprintProblems(blueprint),
    ...renderScriptProblems(
      readFileSync(join(root, RENDER_BUILD_FILE), 'utf8'),
      readFileSync(join(root, RENDER_START_FILE), 'utf8'),
    ),
    ...blueprintNameProblems(blueprint, liveServiceNames(operations)),
    ...envTableProblems({
      productionKeys: productionKeysOf(root),
      blueprintEnv: blueprintEnv(blueprint),
      vercelKeys: vercelEnvKeys(root),
      liveRows: tableRows(operations, LIVE_TABLE_LABEL),
      laptopRows: tableRows(operations, LAPTOP_TABLE_LABEL),
    }),
  ];
}
