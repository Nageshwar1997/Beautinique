// What every E2E run shares (docs/tasks/01-foundation/TASK.md §2, D-505): where the apps and the
// gateway are on the laptop and in CI, and the TEST values they use. Nothing here is a secret: the
// TEST section of an `.env.example` is fake by rule (docs/OPERATIONS.md §1 rule 9).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import { keyValues, parseEnvExample } from '../../scripts/foundation/src/env-files.ts';

/** The repository's root. */
export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** The gateway of the TEST env (`GATEWAY_PORT`), in bundle mode on its compiled JS (RT-4). */
export const GATEWAY_ORIGIN = 'http://127.0.0.1:8000';

/**
 * Each app's port, as the TEST env's `GATEWAY_APP_ORIGINS` names it. Master comes first: its
 * projects run before the others', so its "End all sessions" never ends another app's session of
 * the same account (playwright.config.ts).
 */
export const APP_PORTS: Readonly<Record<string, number>> = Object.freeze({
  master: 3005,
  admin: 3003,
  'super-admin': 3004,
  'support-desk': 3006,
  seller: 3002,
  customer: 3001,
});

/** Where the E2E puts each app's build (never the app's own `dist`, which Vercel builds). */
export const buildOf = (app: string): string => join(ROOT, 'e2e', 'dist', app);

/** A key's value in the TEST section of a deployable's `.env.example`. */
export function testValueOf(deployable: string, key: string): string {
  const text = readFileSync(join(ROOT, deployable, '.env.example'), 'utf8');
  const value = keyValues(parseEnvExample(text).sections.TEST).find(([name]) => name === key)?.[1];
  if (value === undefined) throw new Error(`${deployable}/.env.example has no TEST ${key}`);
  return value;
}

/** The bucket of the private files on this computer (Garage): where the pages upload. */
export const STORAGE_URL = `${testValueOf('backend/media', 'MEDIA_STORAGE_ENDPOINT')}/${testValueOf('backend/media', 'MEDIA_STORAGE_BUCKET')}/`;

/** The app's value of the TEST `GATEWAY_APP_SECRETS`: what Vercel's `BQ_EDGE_SECRET` is live. */
export function edgeSecretOf(app: string): string {
  const pairs = testValueOf('backend/gateway', 'GATEWAY_APP_SECRETS').split(',');
  const value = pairs.find((pair) => pair.startsWith(`${app}=`))?.slice(app.length + 1);
  if (value === undefined) throw new Error(`The TEST GATEWAY_APP_SECRETS has no ${app}`);
  return value;
}

/** The TEST database of a service, on the containers' port (`npm run infra:up`). */
export function testDatabaseOf(service: string, prefix: string) {
  const port = process.env['BQ_MONGO_PORT'] ?? '27017';
  const deployable = `backend/${service}`;
  const uri = testValueOf(deployable, `${prefix}_MONGO_URI`).replace(':27017', `:${port}`);
  const dbName = testValueOf(deployable, `${prefix}_MONGO_DB`);
  if (!dbName.startsWith('bq_test_')) throw new Error(`${dbName} is not a test database`);
  return { where: 'development' as const, uri, dbName };
}
