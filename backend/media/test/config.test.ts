import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { envExampleProblems, parseConfig, parseEnvFile } from '@beautinique/backend-config';
import { describe, expect, test } from 'vitest';

import { loadMediaConfig, mediaConfig, SERVICE_DIR } from '../src/config.ts';

/** The values of one part of `.env.example`, from its marker to the next one. */
const partOf = (text: string, section: string) =>
  parseEnvFile(text.split(`# [${section}]`)[1]?.split(/\n# \[/)[0] ?? '').values;

const LAPTOP = {
  MEDIA_MONGO_URI: 'mongodb://127.0.0.1:27017/?directConnection=true',
  MEDIA_RELEASE_MONGO_URI: 'mongodb://127.0.0.1:27017/?directConnection=true',
  MEDIA_MONGO_DB: 'bq_media',
  MEDIA_PROVIDER: 'local',
  MEDIA_STORAGE_ENDPOINT: 'http://127.0.0.1:3900',
  MEDIA_STORAGE_REGION: 'garage',
  MEDIA_STORAGE_BUCKET: 'bq-media-local',
  MEDIA_STORAGE_KEY_ID: 'GK000000000000000000000001',
  MEDIA_STORAGE_SECRET: '0'.repeat(63) + '1',
  MEDIA_CLOUDINARY_CLOUD_NAME: 'local-none',
  MEDIA_CLOUDINARY_API_KEY: 'local-none',
  MEDIA_CLOUDINARY_API_SECRET: 'local-none',
};

const LIVE = {
  ...LAPTOP,
  MEDIA_MONGO_URI: 'mongodb+srv://media-app@media.example.net/',
  MEDIA_RELEASE_MONGO_URI: 'mongodb+srv://media-release@media.example.net/',
  MEDIA_PROVIDER: 'live',
  MEDIA_STORAGE_ENDPOINT: 'https://s3.eu-central-003.backblazeb2.com',
  MEDIA_STORAGE_REGION: 'eu-central-003',
  MEDIA_STORAGE_BUCKET: 'bq-media',
  MEDIA_STORAGE_KEY_ID: '0030000000000000000000001',
  MEDIA_STORAGE_SECRET: 'K003AAAAAAAAAAAAAAAAAAAAAAAAAAA',
  MEDIA_CLOUDINARY_CLOUD_NAME: 'bq-live',
  MEDIA_CLOUDINARY_API_KEY: '123456789012345',
  MEDIA_CLOUDINARY_API_SECRET: 'abcdefghijklmnopqrstuvwxyz0',
};

const problemKeys = (values: Record<string, string>) => {
  try {
    parseConfig(mediaConfig, values, 'platform');
    return [];
  } catch (error) {
    return [...String(error).matchAll(/MEDIA_[A-Z_]+/g)].map((match) => match[0]);
  }
};

describe('the config of the media service', () => {
  test('RT-57: .env.example has every key in each part, and a placeholder in PRODUCTION', () => {
    const text = readFileSync(join(SERVICE_DIR, '.env.example'), 'utf8');
    expect(envExampleProblems(mediaConfig, text)).toEqual([]);
  });

  test('RT-57: the laptop and the tests use the local provider, never the live one', () => {
    const text = readFileSync(join(SERVICE_DIR, '.env.example'), 'utf8');
    for (const section of ['DEVELOPMENT', 'TEST']) {
      expect(partOf(text, section)['MEDIA_PROVIDER'], section).toBe('local');
    }
  });

  test('the laptop: the local S3 container and the local provider load', () => {
    expect(problemKeys(LAPTOP)).toEqual([]);
    expect(parseConfig(mediaConfig, LAPTOP, 'platform').MEDIA_PROVIDER).toBe('local');
  });

  test('each wrong value names its key, never the value', () => {
    const wrong = {
      ...LAPTOP,
      MEDIA_PROVIDER: 'cloudinary',
      MEDIA_STORAGE_ENDPOINT: 'http://127.0.0.1:3900/bucket',
      MEDIA_STORAGE_REGION: 'Somewhere',
      MEDIA_STORAGE_BUCKET: 'Bucket_1',
      MEDIA_STORAGE_SECRET: 'short-secret',
      MEDIA_MONGO_DB: 'bq-media',
    };
    expect(problemKeys(wrong).sort()).toEqual([
      'MEDIA_MONGO_DB',
      'MEDIA_PROVIDER',
      'MEDIA_STORAGE_BUCKET',
      'MEDIA_STORAGE_ENDPOINT',
      'MEDIA_STORAGE_REGION',
      'MEDIA_STORAGE_SECRET',
    ]);
    let message = '';
    try {
      parseConfig(mediaConfig, wrong, 'platform');
    } catch (error) {
      message = String(error);
    }
    expect(message).not.toContain('short-secret');
  });

  test('live: Cloudinary and B2 load, in production too', () => {
    expect(problemKeys(LIVE)).toEqual([]);
    expect(loadMediaConfig({ ...LIVE, NODE_ENV: 'production' }).MEDIA_PROVIDER).toBe('live');
  });

  test('the Cloudinary keys match the provider, and live reaches B2 over HTTPS', () => {
    // A real secret on the laptop would be left unused: refused.
    const realOnLaptop = { ...LAPTOP, MEDIA_CLOUDINARY_API_SECRET: 'abcdefghijklmnopqrstuvwxyz0' };
    let message = '';
    try {
      parseConfig(mediaConfig, realOnLaptop, 'platform');
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain(
      'MEDIA_CLOUDINARY_API_SECRET starts with local- while MEDIA_PROVIDER is local',
    );
    expect(message).not.toContain('MEDIA_CLOUDINARY_API_KEY');
    expect(message).not.toContain('abcdefghijklmnopqrstuvwxyz0');
    const laptopValuesLive = {
      ...LIVE,
      MEDIA_STORAGE_ENDPOINT: 'http://127.0.0.1:3900',
      MEDIA_CLOUDINARY_CLOUD_NAME: 'local-none',
      MEDIA_CLOUDINARY_API_KEY: 'local-none',
      MEDIA_CLOUDINARY_API_SECRET: 'local-none',
    };
    expect(problemKeys(laptopValuesLive).sort()).toEqual([
      'MEDIA_CLOUDINARY_API_KEY',
      'MEDIA_CLOUDINARY_API_SECRET',
      'MEDIA_CLOUDINARY_CLOUD_NAME',
      'MEDIA_STORAGE_ENDPOINT',
    ]);
  });

  test('SR-102: the local provider does not boot in production', () => {
    expect(() => loadMediaConfig({ ...LAPTOP, NODE_ENV: 'production' })).toThrow(
      /MEDIA_PROVIDER is live in production/,
    );
  });
});
