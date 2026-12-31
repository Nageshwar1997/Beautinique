import { fileURLToPath } from 'node:url';

import {
  defineConfig,
  environmentOf,
  loadConfig,
  type RawValues,
} from '@beautinique/backend-config';
import { keyringSchema, noPrivateKeysRule, sealingKeySchema } from '@beautinique/backend-crypto';
import { enum as enumOf, string } from 'zod';

import { LEAK_CHECKS } from './leak-check.ts';

/** The folder of the service, where its `.env.development` and `.env.test` are. */
export const SERVICE_DIR = fileURLToPath(new URL('..', import.meta.url));

const MONGO_URI = /^mongodb(\+srv)?:\/\//;
const DB_NAME = /^[a-z][a-z0-9_]{0,37}$/;

const mongoUri = (key: string) =>
  string(`${key} is required.`).regex(MONGO_URI, `${key} must be a MongoDB connection string.`);

/**
 * The keys of the identity service (docs/tasks/08-identity/TASK.md §3.9, D-488): its own cluster
 * (D-011), with the app user for its data and the release user for its schema (docs/ARCHITECTURE.md
 * §10.4 rule 5); the `blind` keyring of the codes' hashes; the `field` keyring of the
 * authenticators' secrets (D-491); the public key that seals the copies of the legal hold (D-399:
 * the private one is on no server); and the leak check of new passwords.
 */
export const identityConfig = defineConfig({
  service: 'identity',
  keys: {
    IDENTITY_MONGO_URI: mongoUri('IDENTITY_MONGO_URI'),
    IDENTITY_RELEASE_MONGO_URI: mongoUri('IDENTITY_RELEASE_MONGO_URI'),
    IDENTITY_MONGO_DB: string('IDENTITY_MONGO_DB is required.').regex(
      DB_NAME,
      'IDENTITY_MONGO_DB must be a database name: small letters, digits and _, starting with a letter.',
    ),
    IDENTITY_BLIND_KEYS: keyringSchema('IDENTITY_BLIND_KEYS'),
    IDENTITY_FIELD_KEYS: keyringSchema('IDENTITY_FIELD_KEYS'),
    IDENTITY_HOLD_PUBLIC_KEY: sealingKeySchema('IDENTITY_HOLD_PUBLIC_KEY'),
    IDENTITY_LEAK_CHECK: enumOf(LEAK_CHECKS, 'IDENTITY_LEAK_CHECK is hibp or fake.'),
  },
  rules: [noPrivateKeysRule()],
});

/**
 * The keys of the laptop's Master command (D-488): the release user and the database, from the
 * service's `.env.development` or, for live, from the release user's file (`--from`).
 */
export const identityReleaseConfig = defineConfig({
  service: 'identity',
  keys: {
    IDENTITY_RELEASE_MONGO_URI: identityConfig.keys.IDENTITY_RELEASE_MONGO_URI,
    IDENTITY_MONGO_DB: identityConfig.keys.IDENTITY_MONGO_DB,
  },
});

/** The keys of the laptop's command that closes an account (D-554 rule 12): it seals the copies too. */
export const identityCloseConfig = defineConfig({
  service: 'identity',
  keys: {
    ...identityReleaseConfig.keys,
    IDENTITY_HOLD_PUBLIC_KEY: identityConfig.keys.IDENTITY_HOLD_PUBLIC_KEY,
  },
  rules: [noPrivateKeysRule()],
});

export type IdentityKeys = ReturnType<typeof loadIdentityConfig>;

/**
 * The service's config for this process (`NODE_ENV` says where it comes from). Live checks new
 * passwords with HIBP only: the fake list in production stops the boot here, before the gateway's
 * own check of the modules' fakes (SR-102).
 */
export function loadIdentityConfig(env: RawValues) {
  const config = loadConfig(identityConfig, { env, directory: SERVICE_DIR });
  if (environmentOf(env) === 'production' && config.IDENTITY_LEAK_CHECK !== 'hibp') {
    throw new Error(
      'IDENTITY_LEAK_CHECK is hibp in production; the fake list is for the laptop (SR-102).',
    );
  }
  return config;
}
