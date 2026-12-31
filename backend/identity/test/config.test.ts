import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { envExampleProblems, parseConfig, parseEnvFile } from '@beautinique/backend-config';
import { generateSealingKeyPair } from '@beautinique/backend-crypto/break-glass';
import { describe, expect, test } from 'vitest';

import { identityConfig, loadIdentityConfig, SERVICE_DIR } from '../src/config.ts';
import { LEAK_CHECK_FAKE, leakCheckOf } from '../src/service.ts';

/** The values of one part of `.env.example`, from its marker to the next one. */
const partOf = (text: string, section: string) =>
  parseEnvFile(text.split(`# [${section}]`)[1]?.split(/\n# \[/)[0] ?? '').values;

const KEY = 'k1:AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const HOLD = generateSealingKeyPair('h1');
const LIVE = {
  NODE_ENV: 'production',
  IDENTITY_MONGO_URI: 'mongodb+srv://identity-app@identity.example.net/',
  IDENTITY_RELEASE_MONGO_URI: 'mongodb+srv://identity-release@identity.example.net/',
  IDENTITY_MONGO_DB: 'bq_identity',
  IDENTITY_BLIND_KEYS: KEY,
  IDENTITY_FIELD_KEYS: 'f1:ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8',
  IDENTITY_HOLD_PUBLIC_KEY: HOLD.publicKey,
  IDENTITY_LEAK_CHECK: 'hibp',
};

describe('the config of the identity service', () => {
  test('RT-57: .env.example has every key in each part, and a placeholder in PRODUCTION', () => {
    const text = readFileSync(join(SERVICE_DIR, '.env.example'), 'utf8');
    expect(envExampleProblems(identityConfig, text)).toEqual([]);
  });

  test('RT-57: the laptop and the tests use the fake leak list, never the live one', () => {
    const text = readFileSync(join(SERVICE_DIR, '.env.example'), 'utf8');
    for (const section of ['DEVELOPMENT', 'TEST']) {
      expect(partOf(text, section)['IDENTITY_LEAK_CHECK'], section).toBe('fake');
    }
  });

  test('live checks passwords with HIBP; the fixed list in production stops at the config (SR-102)', () => {
    const config = loadIdentityConfig(LIVE);
    expect(leakCheckOf(config).name).toBe('hibp');
    expect(() => loadIdentityConfig({ ...LIVE, IDENTITY_LEAK_CHECK: 'fake' })).toThrow(
      /hibp in production/,
    );
    expect(LEAK_CHECK_FAKE).toBe('identity:leakCheck');
  });

  test('the blind keys are a keyring: a wrong one is named, never shown', () => {
    const config = parseConfig(
      identityConfig,
      { ...LIVE, IDENTITY_LEAK_CHECK: 'fake' },
      'platform',
    );
    expect(config.IDENTITY_BLIND_KEYS.ids).toEqual(['k1']);
    expect(config.IDENTITY_FIELD_KEYS.ids).toEqual(['f1']);
    expect(leakCheckOf(config).name).toBe('fake');
    const wrong = 'k1:too-short';
    let message = '';
    try {
      parseConfig(identityConfig, { ...LIVE, IDENTITY_BLIND_KEYS: wrong }, 'platform');
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain('IDENTITY_BLIND_KEYS');
    expect(message).not.toContain('too-short');
  });

  test('the field keys are their own keyring (Q-416): one is needed, and a wrong one is named', () => {
    expect(() =>
      parseConfig(identityConfig, { ...LIVE, IDENTITY_FIELD_KEYS: undefined }, 'platform'),
    ).toThrow(/IDENTITY_FIELD_KEYS/);
    expect(() =>
      parseConfig(identityConfig, { ...LIVE, IDENTITY_FIELD_KEYS: 'f1:short' }, 'platform'),
    ).toThrow(/IDENTITY_FIELD_KEYS/);
  });

  test('SR-097: the key of the legal hold is a public one: a private key in any key stops the boot', () => {
    const load = (values: Record<string, string>) => () =>
      parseConfig(identityConfig, { ...LIVE, ...values }, 'platform');
    expect(load({})().IDENTITY_HOLD_PUBLIC_KEY.id).toBe('h1');
    expect(load({ IDENTITY_HOLD_PUBLIC_KEY: HOLD.privateKey })).toThrow(/holds a private key/);
    expect(load({ IDENTITY_MONGO_URI: `${LIVE.IDENTITY_MONGO_URI}?k=${HOLD.privateKey}` })).toThrow(
      /IDENTITY_MONGO_URI holds a private key/,
    );
    expect(load({ IDENTITY_HOLD_PUBLIC_KEY: 'h1:short' })).toThrow(/IDENTITY_HOLD_PUBLIC_KEY/);
  });
});
