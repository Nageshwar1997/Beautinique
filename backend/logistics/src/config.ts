import { fileURLToPath } from 'node:url';

import { defineConfig, loadConfig, type RawValues } from '@beautinique/backend-config';
import { string } from 'zod';

/** The folder of the service, where its `.env.development` and `.env.test` are. */
export const SERVICE_DIR = fileURLToPath(new URL('..', import.meta.url));

const MONGO_URI = /^mongodb(\+srv)?:\/\//;
const DB_NAME = /^[a-z][a-z0-9_]{0,37}$/;

const mongoUri = (key: string) =>
  string(`${key} is required.`).regex(MONGO_URI, `${key} must be a MongoDB connection string.`);

/**
 * The keys of the logistics service (docs/OPERATIONS.md §4): its own cluster (D-011), with the app
 * user for its data and the release user for its schema at start (docs/ARCHITECTURE.md §10.4 rule 5).
 */
export const logisticsConfig = defineConfig({
  service: 'logistics',
  keys: {
    LOGISTICS_MONGO_URI: mongoUri('LOGISTICS_MONGO_URI'),
    LOGISTICS_RELEASE_MONGO_URI: mongoUri('LOGISTICS_RELEASE_MONGO_URI'),
    LOGISTICS_MONGO_DB: string('LOGISTICS_MONGO_DB is required.').regex(
      DB_NAME,
      'LOGISTICS_MONGO_DB must be a database name: small letters, digits and _, starting with a letter.',
    ),
  },
});

export type LogisticsKeys = ReturnType<typeof loadLogisticsConfig>;

/** The service's config for this process (`NODE_ENV` says where it comes from). */
export function loadLogisticsConfig(env: RawValues) {
  return loadConfig(logisticsConfig, { env, directory: SERVICE_DIR });
}
