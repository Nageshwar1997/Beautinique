import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { generateSealingKeyPair } from '@beautinique/backend-crypto/break-glass';
import { envExampleProblems, parseConfig, parseEnvFile } from '@beautinique/backend-config';
import { describe, expect, test } from 'vitest';

import { catalogConfig, SERVICE_DIR } from '../src/config.ts';

const hold = generateSealingKeyPair('h1');
const LAPTOP = {
  CATALOG_MONGO_URI: 'mongodb://127.0.0.1:27017/?directConnection=true',
  CATALOG_RELEASE_MONGO_URI: 'mongodb://127.0.0.1:27017/?directConnection=true',
  CATALOG_MONGO_DB: 'bq_catalog',
  CATALOG_HOLD_PUBLIC_KEY: hold.publicKey,
};

/** The keys that stop the start with these values. */
const problemKeys = (values: Record<string, string>) => {
  try {
    parseConfig(catalogConfig, values, 'platform');
    return [];
  } catch (error) {
    return [...new Set([...String(error).matchAll(/CATALOG_[A-Z_]+/g)].map((match) => match[0]))];
  }
};

describe('the config of the catalog service', () => {
  test('RT-57: .env.example has every key in each part, and its TEST part starts the service', () => {
    const text = readFileSync(join(SERVICE_DIR, '.env.example'), 'utf8');
    expect(envExampleProblems(catalogConfig, text)).toEqual([]);
    // The CI makes .env.test of it.
    const tests = parseEnvFile(text.split('# [TEST]')[1]?.split(/\n# \[/)[0] ?? '').values;
    expect(problemKeys(tests)).toEqual([]);
  });

  test('the values of the laptop and of live start it', () => {
    expect(problemKeys(LAPTOP)).toEqual([]);
    expect(
      problemKeys({ ...LAPTOP, CATALOG_MONGO_URI: 'mongodb+srv://catalog-app@db.example.net/' }),
    ).toEqual([]);
  });

  test.each([
    ['CATALOG_MONGO_URI', 'https://db.example.net/'],
    ['CATALOG_RELEASE_MONGO_URI', ''],
    ['CATALOG_MONGO_DB', 'Catalog-1'],
    ['CATALOG_HOLD_PUBLIC_KEY', 'h1:short'],
    // SR-097: only the public key is ever here.
    ['CATALOG_HOLD_PUBLIC_KEY', hold.privateKey],
    ['CATALOG_MONGO_URI', `${LAPTOP.CATALOG_MONGO_URI}&k=${hold.privateKey}`],
  ])('a wrong %s stops it, by its name', (key, value) => {
    expect(problemKeys({ ...LAPTOP, [key]: value })).toEqual([key]);
  });
});
