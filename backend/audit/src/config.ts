import { fileURLToPath } from 'node:url';

import { defineConfig, loadConfig, type RawValues } from '@beautinique/backend-config';
import { string } from 'zod';

/** The folder of the service, where its `.env.development` and `.env.test` are. */
export const SERVICE_DIR = fileURLToPath(new URL('..', import.meta.url));

const MONGO_URI = /^mongodb(\+srv)?:\/\//;
const DB_NAME = /^[a-z][a-z0-9_]{0,37}$/;

const dbName = string('AUDIT_MONGO_DB is required.').regex(
  DB_NAME,
  'AUDIT_MONGO_DB must be a database name: small letters, digits and _, starting with a letter.',
);

/** The keys of the audit service: its own cluster (docs/tasks/05-audit/TASK.md, D-486). */
export const auditConfig = defineConfig({
  service: 'audit',
  keys: {
    AUDIT_MONGO_URI: string('AUDIT_MONGO_URI is required.').regex(
      MONGO_URI,
      'AUDIT_MONGO_URI must be a MongoDB connection string.',
    ),
    AUDIT_MONGO_DB: dbName,
  },
});

/**
 * The keys of the laptop's release command for live (D-400, D-486): the release user, who alone may
 * make the collections, validators and indexes. They are never in the platform's env, only in the
 * owner's private env folder.
 */
export const auditReleaseConfig = defineConfig({
  service: 'audit',
  keys: {
    AUDIT_RELEASE_MONGO_URI: string('AUDIT_RELEASE_MONGO_URI is required.').regex(
      MONGO_URI,
      'AUDIT_RELEASE_MONGO_URI must be a MongoDB connection string.',
    ),
    AUDIT_MONGO_DB: dbName,
  },
});

/** The service's config for this process (`NODE_ENV` says where it comes from). */
export function loadAuditConfig(env: RawValues) {
  return loadConfig(auditConfig, { env, directory: SERVICE_DIR });
}
