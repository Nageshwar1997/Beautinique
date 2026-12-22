import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ConfigError, envExampleProblems, parseConfig } from '@beautinique/backend-config';
import { describe, expect, test } from 'vitest';

import {
  appOriginsOf,
  appPairsOf,
  appSecretsOf,
  GATEWAY_DIR,
  gatewayConfig,
  liveOriginProblems,
  loadGatewayConfig,
  PROXY_HOPS_MAX,
} from '../src/config.ts';

// The apps in the order of their laptop ports, 3001 to 3011 (docs/OPERATIONS.md §1 rule 17).
const APPS_BY_PORT = [
  'customer',
  'seller',
  'admin',
  'super-admin',
  'master',
  'support-desk',
  'finance',
  'logistics-ops',
  'delivery',
  'growth-studio',
  'creator',
] as const;

const VALUES = {
  GATEWAY_MODE: 'bundle',
  GATEWAY_PORT: '10000',
  GATEWAY_APP_SECRETS: `master=${'v'.repeat(40)}`,
  GATEWAY_REDIS_URL: 'rediss://red-abc:6379',
  GATEWAY_PROXY_HOPS: '1',
  GATEWAY_APP_ORIGINS:
    'master=https://beautinique-master.vercel.app,super-admin=https://beautinique-super-admin.vercel.app',
};

const withOrigins = (value: string) =>
  parseConfig(gatewayConfig, { ...VALUES, GATEWAY_APP_ORIGINS: value }, 'platform');

describe('the config of the gateway', () => {
  test('RT-57: .env.example has every key in each part, and a placeholder in PRODUCTION', () => {
    const text = readFileSync(join(GATEWAY_DIR, '.env.example'), 'utf8');
    expect(envExampleProblems(gatewayConfig, text)).toEqual([]);
  });

  test(".env.example's TEST part boots (the CI makes .env.test of it); DEVELOPMENT's port and origins are right", () => {
    const lines = readFileSync(join(GATEWAY_DIR, '.env.example'), 'utf8').split(/\r?\n/);
    const part = (from: string, to: string) =>
      Object.fromEntries(
        lines.slice(lines.indexOf(from) + 1, lines.indexOf(to)).flatMap((line) => {
          const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
          return match?.[1] === undefined ? [] : [[match[1], match[2] ?? '']];
        }),
      );
    const tests = part('# [TEST]', '# [PRODUCTION]');
    expect(() => parseConfig(gatewayConfig, tests, 'platform')).not.toThrow();
    // Each of the 11 apps has its own secret in the tests, as live (D-480).
    expect(appSecretsOf(tests['GATEWAY_APP_SECRETS'] ?? '').map(([app]) => app)).toEqual([
      ...APPS_BY_PORT,
    ]);
    const development = part('# [DEVELOPMENT]', '# [TEST]');
    expect(development['GATEWAY_PORT']).toBe('8000');
    // A secret is never in git: DEVELOPMENT has its placeholder (docs/OPERATIONS.md §1 rule 9).
    expect(development['GATEWAY_APP_SECRETS']).toMatch(/^<[^>]*>$/);
    expect([...appOriginsOf(development['GATEWAY_APP_ORIGINS'] ?? '').keys()]).toEqual([
      ...APPS_BY_PORT,
    ]);
    expect(
      gatewayConfig.keys.GATEWAY_APP_ORIGINS.safeParse(development['GATEWAY_APP_ORIGINS']).success,
    ).toBe(true);
    // The tests run the apps where the laptop does, so each app with a secret has its origin.
    expect(tests['GATEWAY_APP_ORIGINS']).toBe(development['GATEWAY_APP_ORIGINS']);
  });

  test('the platform env gives a typed config', () => {
    expect(parseConfig(gatewayConfig, VALUES, 'platform')).toEqual({
      ...VALUES,
      GATEWAY_PORT: 10_000,
      GATEWAY_PROXY_HOPS: 1,
    });
  });

  test('a mode, a port, a Redis URL or a hop count that is not right stops the process, by its key', () => {
    for (const [key, value] of [
      ['GATEWAY_MODE', 'cluster'],
      ['GATEWAY_PORT', '0'],
      ['GATEWAY_PORT', '70000'],
      ['GATEWAY_REDIS_URL', 'http://red-abc:6379'],
      ['GATEWAY_PROXY_HOPS', '-1'],
      ['GATEWAY_PROXY_HOPS', '4'],
      ['GATEWAY_PROXY_HOPS', '1.5'],
    ] as const) {
      expect(() => parseConfig(gatewayConfig, { ...VALUES, [key]: value }, 'platform')).toThrow(
        key,
      );
    }
  });

  test('GATEWAY_PROXY_HOPS is 0 to 3', () => {
    expect(PROXY_HOPS_MAX).toBe(3);
    for (const hops of ['0', '3']) {
      expect(
        parseConfig(gatewayConfig, { ...VALUES, GATEWAY_PROXY_HOPS: hops }, 'platform'),
      ).toMatchObject({ GATEWAY_PROXY_HOPS: Number(hops) });
    }
  });
});

describe('GATEWAY_APP_ORIGINS (SR-089, D-480)', () => {
  test('<app>=<origin> pairs with a comma, by the names of the contracts; http on the laptop', () => {
    const laptop =
      'customer=http://127.0.0.1:3001, super-admin=http://127.0.0.1:3004,growth-studio=http://127.0.0.1:3010';
    expect(withOrigins(laptop)).toMatchObject({ GATEWAY_APP_ORIGINS: laptop });
    expect(appOriginsOf(laptop)).toEqual(
      new Map([
        ['customer', 'http://127.0.0.1:3001'],
        ['super-admin', 'http://127.0.0.1:3004'],
        ['growth-studio', 'http://127.0.0.1:3010'],
      ]),
    );
    expect(appPairsOf('master')).toEqual([['master', '']]);
  });

  test('an app that is not one of the contracts, or one named twice, stops the process', () => {
    for (const value of [
      'superadmin=https://beautinique-super-admin.vercel.app',
      'https://beautinique-master.vercel.app',
      '=https://beautinique-master.vercel.app',
      'master=https://a.example,',
    ]) {
      expect(() => withOrigins(value), value).toThrow('each app one of admin, creator, customer');
    }
    expect(() => withOrigins('master=https://a.example,master=https://b.example')).toThrow(
      'GATEWAY_APP_ORIGINS names an app twice.',
    );
  });

  test('an origin that is not exact, or one given twice, stops the process', () => {
    for (const origin of [
      'https://a.example/',
      'https://a.example/path',
      'https://A.example',
      'ftp://a.example',
      'a.example',
      'https://user@a.example',
      '',
    ]) {
      expect(() => withOrigins(`master=${origin}`), origin).toThrow(
        'GATEWAY_APP_ORIGINS must give each app an exact origin',
      );
    }
    expect(() => withOrigins('master=https://a.example,seller=https://a.example')).toThrow(
      'GATEWAY_APP_ORIGINS gives one origin twice.',
    );
  });
});

describe('live origins are https only (QA-Q-13, D-485)', () => {
  const HTTP_PROBLEM = {
    key: 'GATEWAY_APP_ORIGINS',
    kind: 'rule',
    message:
      'GATEWAY_APP_ORIGINS must give each app an https:// origin in production; http:// is for the laptop.',
  };
  const LAPTOP = 'customer=http://127.0.0.1:3001,master=http://127.0.0.1:3005';
  const MIXED =
    'master=https://beautinique-master.vercel.app,seller=http://beautinique-seller.vercel.app';

  test('production: every origin https passes; one http origin is a problem', () => {
    expect(liveOriginProblems('production', VALUES.GATEWAY_APP_ORIGINS)).toEqual([]);
    for (const origins of [LAPTOP, MIXED, 'master=http://beautinique-master.vercel.app']) {
      expect(liveOriginProblems('production', origins), origins).toEqual([HTTP_PROBLEM]);
    }
  });

  test('the laptop keeps its http origins: development, test, and no environment', () => {
    for (const environment of ['development', 'test', undefined] as const) {
      expect(liveOriginProblems(environment, LAPTOP)).toEqual([]);
    }
  });

  test('the live boot stops at an http origin, by the key and without any value', () => {
    const live = { NODE_ENV: 'production', ...VALUES };
    expect(loadGatewayConfig(live)).toMatchObject({
      GATEWAY_APP_ORIGINS: VALUES.GATEWAY_APP_ORIGINS,
    });
    let thrown: unknown;
    try {
      loadGatewayConfig({ ...live, GATEWAY_APP_ORIGINS: MIXED });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ConfigError);
    const error = thrown as ConfigError;
    expect(error.service).toBe('gateway');
    expect(error.problems).toEqual([HTTP_PROBLEM]);
    for (const value of ['beautinique-seller', 'beautinique-master', 'seller=', 'master=']) {
      expect(error.message).not.toContain(value);
    }
  });
});
