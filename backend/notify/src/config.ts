import { fileURLToPath } from 'node:url';

import {
  defineConfig,
  environmentOf,
  keyModeRule,
  loadConfig,
  type RawValues,
} from '@beautinique/backend-config';
import { email, enum as enumOf, string } from 'zod';

/** The folder of the service, where its `.env.development` and `.env.test` are. */
export const SERVICE_DIR = fileURLToPath(new URL('..', import.meta.url));

const MONGO_URI = /^mongodb(\+srv)?:\/\//;
const DB_NAME = /^[a-z][a-z0-9_]{0,37}$/;

/** How emails leave: Brevo's API live (D-287), the laptop's Mailpit inbox otherwise (D-482). */
export const EMAIL_TRANSPORTS = ['brevo', 'inbox'] as const;
export type EmailTransportName = (typeof EMAIL_TRANSPORTS)[number];

const mongoUri = (key: string) =>
  string(`${key} is required.`).regex(MONGO_URI, `${key} must be a MongoDB connection string.`);

/**
 * The keys of the notify service (docs/OPERATIONS.md §4): its own cluster (D-011), with the app
 * user for its data and the release user for its schema (docs/ARCHITECTURE.md §10.4 rule 5), and
 * the email provider. The key matches the transport: a Brevo key (`xkeysib-`) while it is `brevo`,
 * the laptop's stand-in (`inbox-`) while it is `inbox` (OPERATIONS §4 rule 4).
 */
export const notifyConfig = defineConfig({
  service: 'notify',
  keys: {
    NOTIFY_MONGO_URI: mongoUri('NOTIFY_MONGO_URI'),
    NOTIFY_RELEASE_MONGO_URI: mongoUri('NOTIFY_RELEASE_MONGO_URI'),
    NOTIFY_MONGO_DB: string('NOTIFY_MONGO_DB is required.').regex(
      DB_NAME,
      'NOTIFY_MONGO_DB must be a database name: small letters, digits and _, starting with a letter.',
    ),
    NOTIFY_EMAIL_TRANSPORT: enumOf(EMAIL_TRANSPORTS, 'NOTIFY_EMAIL_TRANSPORT is brevo or inbox.'),
    NOTIFY_EMAIL_KEY: string('NOTIFY_EMAIL_KEY is required.').min(
      8,
      'NOTIFY_EMAIL_KEY is too short.',
    ),
    NOTIFY_EMAIL_SENDER: email('NOTIFY_EMAIL_SENDER must be an email address.'),
  },
  rules: [
    keyModeRule({
      mode: 'NOTIFY_EMAIL_TRANSPORT',
      key: 'NOTIFY_EMAIL_KEY',
      prefixes: { brevo: 'xkeysib-', inbox: 'inbox-' },
    }),
  ],
});

export type NotifyKeys = ReturnType<typeof loadNotifyConfig>;

/**
 * The service's config for this process (`NODE_ENV` says where it comes from). Live sends only
 * through Brevo: a laptop transport in production stops the boot here, before the gateway's own
 * check of the modules' fakes (SR-102, D-482).
 */
export function loadNotifyConfig(env: RawValues) {
  const config = loadConfig(notifyConfig, { env, directory: SERVICE_DIR });
  if (environmentOf(env) === 'production' && config.NOTIFY_EMAIL_TRANSPORT !== 'brevo') {
    throw new Error(
      'NOTIFY_EMAIL_TRANSPORT is brevo in production; the inbox is for the laptop (SR-102).',
    );
  }
  return config;
}
