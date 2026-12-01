import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { envExampleProblems, parseConfig } from '@beautinique/backend-config';
import { describe, expect, test } from 'vitest';

import { GATEWAY_DIR, gatewayConfig } from '../src/config.ts';

const VALUES = {
  GATEWAY_MODE: 'bundle',
  GATEWAY_PORT: '10000',
  GATEWAY_APP_SECRETS: 'v'.repeat(40),
  GATEWAY_REDIS_URL: 'rediss://red-abc:6379',
};

describe('the config of the gateway', () => {
  test('RT-57: .env.example has every key in each part, and a placeholder in PRODUCTION', () => {
    const text = readFileSync(join(GATEWAY_DIR, '.env.example'), 'utf8');
    expect(envExampleProblems(gatewayConfig, text)).toEqual([]);
  });

  test('the platform env gives a typed config', () => {
    expect(parseConfig(gatewayConfig, VALUES, 'platform')).toEqual({
      ...VALUES,
      GATEWAY_PORT: 10_000,
    });
  });

  test('a mode, a port or a Redis URL that is not right stops the process, by its key', () => {
    for (const [key, value] of [
      ['GATEWAY_MODE', 'cluster'],
      ['GATEWAY_PORT', '0'],
      ['GATEWAY_PORT', '70000'],
      ['GATEWAY_REDIS_URL', 'http://red-abc:6379'],
    ] as const) {
      expect(() => parseConfig(gatewayConfig, { ...VALUES, [key]: value }, 'platform')).toThrow(
        key,
      );
    }
  });
});
