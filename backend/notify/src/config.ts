import { fileURLToPath } from 'node:url';

import {
  defineConfig,
  environmentOf,
  keyModeRule,
  loadConfig,
  type ConfigRuleProblem,
  type RawValues,
} from '@beautinique/backend-config';
import { noPrivateKeysRule, sealingKeySchema } from '@beautinique/backend-crypto';
import { email, enum as enumOf, string } from 'zod';

import { PUSH_TRANSPORTS } from './push/transport.ts';
import { vapidKeysProblem } from './push/webpush.ts';

/** The folder of the service, where its `.env.development` and `.env.test` are. */
export const SERVICE_DIR = fileURLToPath(new URL('..', import.meta.url));

const MONGO_URI = /^mongodb(\+srv)?:\/\//;
const DB_NAME = /^[a-z][a-z0-9_]{0,37}$/;
const VAPID_SUBJECT = /^https:\/\/[^\s/]+(\/[^\s]*)?$/;
/** What the VAPID keys start with while the push transport is the fake. */
export const FAKE_KEY = 'fake-';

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
    /** The owner's address of the grave alerts (D-483): a secret, never in the database. */
    NOTIFY_ALERT_EMAIL: email('NOTIFY_ALERT_EMAIL must be an email address.'),
    NOTIFY_PUSH_TRANSPORT: enumOf(PUSH_TRANSPORTS, 'NOTIFY_PUSH_TRANSPORT is webpush or fake.'),
    NOTIFY_VAPID_PUBLIC_KEY: string('NOTIFY_VAPID_PUBLIC_KEY is required.'),
    NOTIFY_VAPID_PRIVATE_KEY: string('NOTIFY_VAPID_PRIVATE_KEY is required.'),
    /** The VAPID contact (RFC 8292 §2.1): the Master app's address (D-482). */
    NOTIFY_VAPID_SUBJECT: string('NOTIFY_VAPID_SUBJECT is required.').regex(
      VAPID_SUBJECT,
      'NOTIFY_VAPID_SUBJECT is the https address of the Master app.',
    ),
    /** The public key of the legal hold (D-554 rule 15): its private key is with the owner alone. */
    NOTIFY_HOLD_PUBLIC_KEY: sealingKeySchema('NOTIFY_HOLD_PUBLIC_KEY'),
  },
  rules: [
    keyModeRule({
      mode: 'NOTIFY_EMAIL_TRANSPORT',
      key: 'NOTIFY_EMAIL_KEY',
      prefixes: { brevo: 'xkeysib-', inbox: 'inbox-' },
    }),
    vapidKeysRule,
    noPrivateKeysRule(),
  ],
});

/**
 * The VAPID pair matches the push transport (OPERATIONS §4 rule 4): with `webpush` a real pair, the
 * private key the public key's own; with `fake` both say `fake-`, since the fake makes its own pair
 * at boot. A real key is never quietly left unused, and a laptop value never signs live. No message
 * names a value.
 */
function vapidKeysRule(config: {
  NOTIFY_PUSH_TRANSPORT: string;
  NOTIFY_VAPID_PUBLIC_KEY: string;
  NOTIFY_VAPID_PRIVATE_KEY: string;
}): ConfigRuleProblem[] {
  if (config.NOTIFY_PUSH_TRANSPORT === 'fake') {
    return (['NOTIFY_VAPID_PUBLIC_KEY', 'NOTIFY_VAPID_PRIVATE_KEY'] as const)
      .filter((key) => !config[key].startsWith(FAKE_KEY))
      .map((key) => ({
        key,
        message: `${key} starts with ${FAKE_KEY} while NOTIFY_PUSH_TRANSPORT is fake`,
      }));
  }
  const problem = vapidKeysProblem({
    publicKey: config.NOTIFY_VAPID_PUBLIC_KEY,
    privateKey: config.NOTIFY_VAPID_PRIVATE_KEY,
  });
  if (problem === undefined) return [];
  const key =
    problem.includes('public') && !problem.includes('pair')
      ? 'NOTIFY_VAPID_PUBLIC_KEY'
      : 'NOTIFY_VAPID_PRIVATE_KEY';
  return [{ key, message: `${key} ${problem}` }];
}

export type NotifyKeys = ReturnType<typeof loadNotifyConfig>;

/**
 * The service's config for this process (`NODE_ENV` says where it comes from). Live sends only
 * through Brevo and the push services: a laptop transport in production stops the boot here, before
 * the gateway's own check of the modules' fakes (SR-102, D-482).
 */
export function loadNotifyConfig(env: RawValues) {
  const config = loadConfig(notifyConfig, { env, directory: SERVICE_DIR });
  if (environmentOf(env) === 'production') {
    if (config.NOTIFY_EMAIL_TRANSPORT !== 'brevo') {
      throw new Error(
        'NOTIFY_EMAIL_TRANSPORT is brevo in production; the inbox is for the laptop (SR-102).',
      );
    }
    if (config.NOTIFY_PUSH_TRANSPORT !== 'webpush') {
      throw new Error(
        'NOTIFY_PUSH_TRANSPORT is webpush in production; the fake is for the laptop (SR-102).',
      );
    }
  }
  return config;
}
