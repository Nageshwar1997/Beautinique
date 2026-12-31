import { fileURLToPath } from 'node:url';

import { defineConfig, loadConfig, type RawValues } from '@beautinique/backend-config';
import { noPrivateKeysRule, sealingKeySchema } from '@beautinique/backend-crypto';
import { string } from 'zod';

/** The folder of the service, where its `.env.development` and `.env.test` are. */
export const SERVICE_DIR = fileURLToPath(new URL('..', import.meta.url));

const MONGO_URI = /^mongodb(\+srv)?:\/\//;
const DB_NAME = /^[a-z][a-z0-9_]{0,37}$/;

const mongoUri = (key: string) =>
  string(`${key} is required.`).regex(MONGO_URI, `${key} must be a MongoDB connection string.`);

/**
 * The keys of the catalog service (docs/OPERATIONS.md §4): its own cluster (D-011), with the app
 * user for its data and the release user for its schema at start (docs/ARCHITECTURE.md §10.4 rule 5),
 * and the public key of the legal hold (D-554 rule 15), whose private key is with the owner alone.
 */
export const catalogConfig = defineConfig({
  service: 'catalog',
  keys: {
    CATALOG_MONGO_URI: mongoUri('CATALOG_MONGO_URI'),
    CATALOG_RELEASE_MONGO_URI: mongoUri('CATALOG_RELEASE_MONGO_URI'),
    CATALOG_MONGO_DB: string('CATALOG_MONGO_DB is required.').regex(
      DB_NAME,
      'CATALOG_MONGO_DB must be a database name: small letters, digits and _, starting with a letter.',
    ),
    CATALOG_HOLD_PUBLIC_KEY: sealingKeySchema('CATALOG_HOLD_PUBLIC_KEY'),
  },
  rules: [noPrivateKeysRule()],
});

export type CatalogKeys = ReturnType<typeof loadCatalogConfig>;

/** The service's config for this process (`NODE_ENV` says where it comes from). */
export function loadCatalogConfig(env: RawValues) {
  return loadConfig(catalogConfig, { env, directory: SERVICE_DIR });
}
