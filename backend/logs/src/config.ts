import { fileURLToPath } from 'node:url';

import { defineConfig, loadConfig, type RawValues } from '@beautinique/backend-config';
import { string } from 'zod';

/** The folder of the service, where its `.env.development` and `.env.test` are. */
export const SERVICE_DIR = fileURLToPath(new URL('..', import.meta.url));

const MONGO_URI = /^mongodb(\+srv)?:\/\//;
const DB_NAME = /^[a-z][a-z0-9_]{0,37}$/;

const dbName = string('LOGS_MONGO_DB is required.').regex(
  DB_NAME,
  'LOGS_MONGO_DB must be a database name: small letters, digits and _, starting with a letter.',
);

/** The keys of the logs service (docs/OPERATIONS.md §1 rule 9): its own cluster (D-285). */
export const logsConfig = defineConfig({
  service: 'logs',
  keys: {
    LOGS_MONGO_URI: string('LOGS_MONGO_URI is required.').regex(
      MONGO_URI,
      'LOGS_MONGO_URI must be a MongoDB connection string.',
    ),
    LOGS_MONGO_DB: dbName,
  },
});

/**
 * The keys of the laptop's release command for live (D-400): the release user, who alone may make
 * the collections, validators and the TTL. They are never in the platform's env, only in the
 * owner's private env folder.
 */
export const logsReleaseConfig = defineConfig({
  service: 'logs',
  keys: {
    LOGS_RELEASE_MONGO_URI: string('LOGS_RELEASE_MONGO_URI is required.').regex(
      MONGO_URI,
      'LOGS_RELEASE_MONGO_URI must be a MongoDB connection string.',
    ),
    LOGS_MONGO_DB: dbName,
  },
});

/** The service's config for this process (`NODE_ENV` says where it comes from). */
export function loadLogsConfig(env: RawValues) {
  return loadConfig(logsConfig, { env, directory: SERVICE_DIR });
}
