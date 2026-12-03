import { fileURLToPath } from 'node:url';

import {
  ConfigError,
  defineConfig,
  environmentOf,
  loadConfig,
  type ConfigProblem,
  type Environment,
  type RawValues,
} from '@beautinique/backend-config';
import { APPS, type App } from '@beautinique/shared-contracts';
import { coerce, enum as enumOf, string } from 'zod';

/** The folder of the gateway, where its `.env.development` and `.env.test` are. */
export const GATEWAY_DIR = fileURLToPath(new URL('..', import.meta.url));

/** `bundle`: every service in this process (live, D-049). `split`: each in its own (the laptop). */
export const GATEWAY_MODES = ['bundle', 'split'] as const;
export type GatewayMode = (typeof GATEWAY_MODES)[number];

/** A secret header value is at least this long (SR-002). */
export const APP_SECRET_MIN_LENGTH = 32;

/** An app may have two secrets at once: its new one and its old one while it changes (SR-002). */
export const APP_SECRETS_PER_APP_MAX = 2;

/** The most proxies that may stand in front of the process (Render has one). */
export const PROXY_HOPS_MAX = 3;

const KNOWN_APPS: ReadonlySet<string> = new Set(APPS);

/** Each app with its own secret header value, an app twice while its value changes (D-480). */
export type AppSecrets = readonly (readonly [App, string])[];

/**
 * The `<app>=<value>` pairs of `GATEWAY_APP_ORIGINS` and `GATEWAY_APP_SECRETS`, with a comma
 * (D-480): the app as the contracts name it (`X-Beautinique-App`, a token's `aud`), the value after
 * the first `=`.
 */
export function appPairsOf(text: string): [string, string][] {
  return text.split(',').map((pair) => {
    const at = pair.indexOf('=');
    return at < 0 ? [pair.trim(), ''] : [pair.slice(0, at).trim(), pair.slice(at + 1).trim()];
  });
}

/** The apps' exact origins, by app, from a `GATEWAY_APP_ORIGINS` that the config has checked. */
export function appOriginsOf(text: string): ReadonlyMap<App, string> {
  return new Map(appPairsOf(text) as [App, string][]);
}

/** Each app's secret header values, from a `GATEWAY_APP_SECRETS` that the config has checked. */
export function appSecretsOf(text: string): AppSecrets {
  return appPairsOf(text) as [App, string][];
}

const isKnownApp = (text: string): boolean =>
  appPairsOf(text).every(([app]) => KNOWN_APPS.has(app));

// An exact origin: `http` or `https`, a host and maybe a port; no path, no slash at the end, no
// user, and written as the browser sends it. Production takes `https` only (`liveOriginProblems`).
function isOrigin(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === value;
}

const isEachOnce = (values: readonly string[]): boolean => new Set(values).size === values.length;

export const gatewayConfig = defineConfig({
  service: 'gateway',
  keys: {
    GATEWAY_MODE: enumOf(GATEWAY_MODES, 'GATEWAY_MODE must be bundle or split.'),
    GATEWAY_PORT: coerce
      .number('GATEWAY_PORT must be a number.')
      .int('GATEWAY_PORT must be a whole number.')
      .min(1, 'GATEWAY_PORT must be at least 1.')
      .max(65_535, 'GATEWAY_PORT must be at most 65535.'),
    GATEWAY_APP_SECRETS: string('GATEWAY_APP_SECRETS is required.')
      .refine(
        isKnownApp,
        `GATEWAY_APP_SECRETS must be <app>=<value> pairs with a comma, each app one of ${APPS.join(', ')}.`,
      )
      .refine(
        (text) => appPairsOf(text).every(([, secret]) => secret.length >= APP_SECRET_MIN_LENGTH),
        `GATEWAY_APP_SECRETS must give each app a value of ${String(APP_SECRET_MIN_LENGTH)} characters or more.`,
      )
      .refine((text) => {
        const counts = new Map<string, number>();
        for (const [app] of appPairsOf(text)) counts.set(app, (counts.get(app) ?? 0) + 1);
        return [...counts.values()].every((count) => count <= APP_SECRETS_PER_APP_MAX);
      }, 'GATEWAY_APP_SECRETS names an app more than twice: only its new value and its old one.')
      .refine(
        (text) => isEachOnce(appPairsOf(text).map(([, secret]) => secret)),
        'GATEWAY_APP_SECRETS gives one value twice: each app has its own.',
      ),
    GATEWAY_REDIS_URL: string('GATEWAY_REDIS_URL is required.').regex(
      /^rediss?:\/\//,
      'GATEWAY_REDIS_URL must be a redis:// or rediss:// connection string.',
    ),
    GATEWAY_PROXY_HOPS: coerce
      .number('GATEWAY_PROXY_HOPS must be a number.')
      .int('GATEWAY_PROXY_HOPS must be a whole number.')
      .min(0, 'GATEWAY_PROXY_HOPS must be 0 or more.')
      .max(PROXY_HOPS_MAX, `GATEWAY_PROXY_HOPS must be at most ${String(PROXY_HOPS_MAX)}.`),
    GATEWAY_APP_ORIGINS: string('GATEWAY_APP_ORIGINS is required.')
      .refine(
        isKnownApp,
        `GATEWAY_APP_ORIGINS must be <app>=<origin> pairs with a comma, each app one of ${APPS.join(', ')}.`,
      )
      .refine(
        (text) => isEachOnce(appPairsOf(text).map(([app]) => app)),
        'GATEWAY_APP_ORIGINS names an app twice.',
      )
      .refine(
        (text) => appPairsOf(text).every(([, origin]) => isOrigin(origin)),
        'GATEWAY_APP_ORIGINS must give each app an exact origin (https://host or http://host:port).',
      )
      .refine(
        (text) => isEachOnce(appPairsOf(text).map(([, origin]) => origin)),
        'GATEWAY_APP_ORIGINS gives one origin twice.',
      ),
  },
});

export type GatewayConfig = ReturnType<typeof loadGatewayConfig>;

/**
 * What is wrong with the apps' origins for the environment (D-485): live apps are served over
 * https only (docs/OPERATIONS.md §3 rule 3), so in production every origin is `https:`, and
 * `http://` is for the laptop's apps. Takes a `GATEWAY_APP_ORIGINS` that the config has checked;
 * the problem names the key and never a value.
 */
export function liveOriginProblems(
  environment: Environment | undefined,
  origins: string,
): ConfigProblem[] {
  if (environment !== 'production') return [];
  const httpsOnly = appPairsOf(origins).every(
    ([, origin]) => new URL(origin).protocol === 'https:',
  );
  if (httpsOnly) return [];
  return [
    {
      key: 'GATEWAY_APP_ORIGINS',
      kind: 'rule',
      message:
        'GATEWAY_APP_ORIGINS must give each app an https:// origin in production; http:// is for the laptop.',
    },
  ];
}

/**
 * The gateway's config for this process (`NODE_ENV` says where it comes from). An `http://` app
 * origin in production stops the boot here, with a `ConfigError` by key name (D-485).
 */
export function loadGatewayConfig(env: RawValues) {
  const config = loadConfig(gatewayConfig, { env, directory: GATEWAY_DIR });
  const problems = liveOriginProblems(environmentOf(env), config.GATEWAY_APP_ORIGINS);
  if (problems.length > 0) throw new ConfigError(gatewayConfig.service, problems);
  return config;
}
