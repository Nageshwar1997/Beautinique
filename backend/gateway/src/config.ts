import { fileURLToPath } from 'node:url';

import { defineConfig, loadConfig, type RawValues } from '@beautinique/backend-config';
import { coerce, enum as enumOf, string } from 'zod';

/** The folder of the gateway, where its `.env.development` and `.env.test` are. */
export const GATEWAY_DIR = fileURLToPath(new URL('..', import.meta.url));

/** `bundle`: every service in this process (live, D-049). `split`: each in its own (the laptop). */
export const GATEWAY_MODES = ['bundle', 'split'] as const;
export type GatewayMode = (typeof GATEWAY_MODES)[number];

/** A secret header value is at least this long (SR-002). */
export const APP_SECRET_MIN_LENGTH = 32;

/** The values of `GATEWAY_APP_SECRETS`: one, or the new and the old one while it changes. */
export function appSecretsOf(text: string): string[] {
  return text.split(',').map((value) => value.trim());
}

export const gatewayConfig = defineConfig({
  service: 'gateway',
  keys: {
    GATEWAY_MODE: enumOf(GATEWAY_MODES, 'GATEWAY_MODE must be bundle or split.'),
    GATEWAY_PORT: coerce
      .number('GATEWAY_PORT must be a number.')
      .int('GATEWAY_PORT must be a whole number.')
      .min(1, 'GATEWAY_PORT must be at least 1.')
      .max(65_535, 'GATEWAY_PORT must be at most 65535.'),
    GATEWAY_APP_SECRETS: string('GATEWAY_APP_SECRETS is required.').refine(
      (text) => {
        const values = appSecretsOf(text);
        return values.length <= 2 && values.every((value) => value.length >= APP_SECRET_MIN_LENGTH);
      },
      `GATEWAY_APP_SECRETS must be one value of ${String(APP_SECRET_MIN_LENGTH)} characters or more, or two with a comma.`,
    ),
    GATEWAY_REDIS_URL: string('GATEWAY_REDIS_URL is required.').regex(
      /^rediss?:\/\//,
      'GATEWAY_REDIS_URL must be a redis:// or rediss:// connection string.',
    ),
  },
});

export type GatewayConfig = ReturnType<typeof loadGatewayConfig>;

/** The gateway's config for this process (`NODE_ENV` says where it comes from). */
export function loadGatewayConfig(env: RawValues) {
  return loadConfig(gatewayConfig, { env, directory: GATEWAY_DIR });
}
