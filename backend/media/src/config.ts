import { fileURLToPath } from 'node:url';

import {
  defineConfig,
  environmentOf,
  loadConfig,
  type ConfigRuleProblem,
  type RawValues,
} from '@beautinique/backend-config';
import { enum as enumOf, string } from 'zod';

/** The folder of the service, where its `.env.development` and `.env.test` are. */
export const SERVICE_DIR = fileURLToPath(new URL('..', import.meta.url));

const MONGO_URI = /^mongodb(\+srv)?:\/\//;
const DB_NAME = /^[a-z][a-z0-9_]{0,37}$/;
// An S3 bucket's name (B2's rules are the same or narrower): small letters, digits and -.
const BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const REGION = /^[a-z]{2}(-[a-z]+)+-\d{1,3}$|^garage$/;

const CLOUD_NAME = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const API_KEY = /^\d{10,20}$/;
const API_SECRET = /^[A-Za-z0-9_-]{20,64}$/;

/**
 * Where the files go (D-495 rule 3): `local` on the laptop, the local S3 container for both kinds
 * of file; `live`, Cloudinary for the public images and B2 for the private files.
 */
export const MEDIA_PROVIDERS = ['local', 'live'] as const;
export type MediaProviderName = (typeof MEDIA_PROVIDERS)[number];

/** What the Cloudinary keys start with while the provider is `local`, which uses none. */
export const LOCAL_KEY = 'local-';

const CLOUDINARY_KEYS = [
  'MEDIA_CLOUDINARY_CLOUD_NAME',
  'MEDIA_CLOUDINARY_API_KEY',
  'MEDIA_CLOUDINARY_API_SECRET',
] as const;

const mongoUri = (key: string) =>
  string(`${key} is required.`).regex(MONGO_URI, `${key} must be a MongoDB connection string.`);

/**
 * The keys of the media service (docs/OPERATIONS.md §4): its own cluster (D-011), with the app user
 * for its data and the release user for its schema (docs/ARCHITECTURE.md §10.4 rule 5), and the
 * private files' S3 storage (the local container on the laptop, B2 live, D-456), and Cloudinary's
 * keys for the public images (D-420). The keys of both are a secret of this namespace alone
 * (SR-071, AC-MEDIA-7).
 */
export const mediaConfig = defineConfig({
  service: 'media',
  keys: {
    MEDIA_MONGO_URI: mongoUri('MEDIA_MONGO_URI'),
    MEDIA_RELEASE_MONGO_URI: mongoUri('MEDIA_RELEASE_MONGO_URI'),
    MEDIA_MONGO_DB: string('MEDIA_MONGO_DB is required.').regex(
      DB_NAME,
      'MEDIA_MONGO_DB must be a database name: small letters, digits and _, starting with a letter.',
    ),
    MEDIA_PROVIDER: enumOf(MEDIA_PROVIDERS, 'MEDIA_PROVIDER is local or live.'),
    MEDIA_STORAGE_ENDPOINT: string('MEDIA_STORAGE_ENDPOINT is required.').regex(
      /^https?:\/\/[^\s/]+$/,
      'MEDIA_STORAGE_ENDPOINT is the S3 address, like http://127.0.0.1:3900, with no path.',
    ),
    MEDIA_STORAGE_REGION: string('MEDIA_STORAGE_REGION is required.').regex(
      REGION,
      'MEDIA_STORAGE_REGION is a region name, like eu-central-003.',
    ),
    MEDIA_STORAGE_BUCKET: string('MEDIA_STORAGE_BUCKET is required.').regex(
      BUCKET,
      'MEDIA_STORAGE_BUCKET is a bucket name: small letters, digits and -.',
    ),
    MEDIA_STORAGE_KEY_ID: string('MEDIA_STORAGE_KEY_ID is required.').min(
      8,
      'MEDIA_STORAGE_KEY_ID is too short.',
    ),
    MEDIA_STORAGE_SECRET: string('MEDIA_STORAGE_SECRET is required.').min(
      16,
      'MEDIA_STORAGE_SECRET is too short.',
    ),
    MEDIA_CLOUDINARY_CLOUD_NAME: string('MEDIA_CLOUDINARY_CLOUD_NAME is required.'),
    MEDIA_CLOUDINARY_API_KEY: string('MEDIA_CLOUDINARY_API_KEY is required.'),
    MEDIA_CLOUDINARY_API_SECRET: string('MEDIA_CLOUDINARY_API_SECRET is required.'),
  },
  rules: [providerKeysRule],
});

/**
 * The keys match the provider: with `local` the Cloudinary keys say `local-`, since the laptop
 * uses none, so a real key is never left unused on the laptop; with `live` they have Cloudinary's
 * form, and the storage is reached over HTTPS, the only way B2 takes. No message names a value.
 */
function providerKeysRule(config: {
  MEDIA_PROVIDER: MediaProviderName;
  MEDIA_STORAGE_ENDPOINT: string;
  MEDIA_CLOUDINARY_CLOUD_NAME: string;
  MEDIA_CLOUDINARY_API_KEY: string;
  MEDIA_CLOUDINARY_API_SECRET: string;
}): ConfigRuleProblem[] {
  if (config.MEDIA_PROVIDER === 'local') {
    return CLOUDINARY_KEYS.filter((key) => !config[key].startsWith(LOCAL_KEY)).map((key) => ({
      key,
      message: `${key} starts with ${LOCAL_KEY} while MEDIA_PROVIDER is local`,
    }));
  }
  const problems: ConfigRuleProblem[] = [];
  // A laptop value never goes live, even where its form would pass.
  if (
    !CLOUD_NAME.test(config.MEDIA_CLOUDINARY_CLOUD_NAME) ||
    config.MEDIA_CLOUDINARY_CLOUD_NAME.startsWith(LOCAL_KEY)
  ) {
    problems.push({
      key: 'MEDIA_CLOUDINARY_CLOUD_NAME',
      message: 'MEDIA_CLOUDINARY_CLOUD_NAME is the cloud name: small letters, digits, - and _',
    });
  }
  if (!API_KEY.test(config.MEDIA_CLOUDINARY_API_KEY)) {
    problems.push({
      key: 'MEDIA_CLOUDINARY_API_KEY',
      message: 'MEDIA_CLOUDINARY_API_KEY is the API key of Cloudinary: digits only',
    });
  }
  if (!API_SECRET.test(config.MEDIA_CLOUDINARY_API_SECRET)) {
    problems.push({
      key: 'MEDIA_CLOUDINARY_API_SECRET',
      message: 'MEDIA_CLOUDINARY_API_SECRET is the API secret of Cloudinary',
    });
  }
  if (!config.MEDIA_STORAGE_ENDPOINT.startsWith('https://')) {
    problems.push({
      key: 'MEDIA_STORAGE_ENDPOINT',
      message: 'MEDIA_STORAGE_ENDPOINT is an https address live, the only one B2 takes',
    });
  }
  return problems;
}

export type MediaKeys = ReturnType<typeof loadMediaConfig>;

/**
 * The service's config for this process (`NODE_ENV` says where it comes from). The `local`
 * provider is for the laptop only: in production the boot stops here, before the gateway's own
 * check of the modules' fakes (SR-102, D-495 rule 3).
 */
export function loadMediaConfig(env: RawValues) {
  const config = loadConfig(mediaConfig, { env, directory: SERVICE_DIR });
  if (environmentOf(env) === 'production' && config.MEDIA_PROVIDER !== 'live') {
    throw new Error('MEDIA_PROVIDER is live in production; local is for the laptop (SR-102).');
  }
  return config;
}
