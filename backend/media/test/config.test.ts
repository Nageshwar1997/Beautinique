import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { envExampleProblems, parseConfig } from '@beautinique/backend-config';
import { describe, expect, test } from 'vitest';

import { loadMediaConfig, mediaConfig, SERVICE_DIR } from '../src/config.ts';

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

  test('SR-102: media does not boot in production while it has the laptop adapters only', () => {
    expect(() => loadMediaConfig({ ...LAPTOP, NODE_ENV: 'production' })).toThrow(
      /media is not live yet/,
    );
  });
});
