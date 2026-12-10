import { fileURLToPath } from 'node:url';

import {
  defineConfig,
  environmentOf,
  loadConfig,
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

/**
 * Where the files go (D-495 rule 3): `local` on the laptop, the local S3 container for both kinds
 * of file. Cloudinary and B2 (`live`) join with ST-3 and ST-4.
 */
export const MEDIA_PROVIDERS = ['local'] as const;
export type MediaProviderName = (typeof MEDIA_PROVIDERS)[number];

const mongoUri = (key: string) =>
  string(`${key} is required.`).regex(MONGO_URI, `${key} must be a MongoDB connection string.`);

/**
 * The keys of the media service (docs/OPERATIONS.md §4): its own cluster (D-011), with the app user
 * for its data and the release user for its schema (docs/ARCHITECTURE.md §10.4 rule 5), and the
 * private files' S3 storage (the local container on the laptop, D-495). The storage's keys are a
 * secret of this namespace alone (SR-071, AC-MEDIA-7).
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
    MEDIA_PROVIDER: enumOf(MEDIA_PROVIDERS, 'MEDIA_PROVIDER is local.'),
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
  },
});

export type MediaKeys = ReturnType<typeof loadMediaConfig>;

/**
 * The service's config for this process (`NODE_ENV` says where it comes from). The local container
 * is for the laptop only: in production the boot stops here, before the gateway's own check of the
 * modules' fakes (SR-102, D-495 rule 3).
 */
export function loadMediaConfig(env: RawValues) {
  const config = loadConfig(mediaConfig, { env, directory: SERVICE_DIR });
  // `local` is the only provider until ST-3 and ST-4 bring Cloudinary and B2, so there is no
  // production boot of media yet.
  if (environmentOf(env) === 'production') {
    throw new Error(
      'MEDIA_PROVIDER local is for the laptop; media is not live yet (SR-102, D-495).',
    );
  }
  return config;
}
