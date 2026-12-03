import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { envExampleProblems, parseConfig } from '@beautinique/backend-config';
import { describe, expect, test } from 'vitest';

import { loadNotifyConfig, notifyConfig, SERVICE_DIR } from '../src/config.ts';
import { transportOf } from '../src/service.ts';

const LIVE = {
  NODE_ENV: 'production',
  NOTIFY_MONGO_URI: 'mongodb+srv://notify-app@notify.example.net/',
  NOTIFY_RELEASE_MONGO_URI: 'mongodb+srv://notify-release@notify.example.net/',
  NOTIFY_MONGO_DB: 'bq_notify',
  NOTIFY_EMAIL_TRANSPORT: 'brevo',
  NOTIFY_EMAIL_KEY: 'xkeysib-fakefakefakefake',
  NOTIFY_EMAIL_SENDER: 'sender@example.com',
};

const problemKeys = (values: Record<string, string>) => {
  try {
    parseConfig(notifyConfig, values, 'platform');
    return [];
  } catch (error) {
    return [...String(error).matchAll(/NOTIFY_[A-Z_]+/g)].map((match) => match[0]);
  }
};

describe('the config of the notify service', () => {
  test('RT-57: .env.example has every key in each part, and a placeholder in PRODUCTION', () => {
    const text = readFileSync(join(SERVICE_DIR, '.env.example'), 'utf8');
    expect(envExampleProblems(notifyConfig, text)).toEqual([]);
  });

  test('live: Brevo with a Brevo key loads, and its transport is Brevo', () => {
    const config = loadNotifyConfig(LIVE);
    expect(transportOf(config).name).toBe('brevo');
  });

  test('OPERATIONS §4 rule 4: the key must match the transport, and the message names keys, never values', () => {
    const keys = problemKeys({ ...LIVE, NOTIFY_EMAIL_KEY: 'inbox-local' });
    expect(keys).toContain('NOTIFY_EMAIL_KEY');
    expect(problemKeys({ ...LIVE, NOTIFY_EMAIL_TRANSPORT: 'inbox' })).toContain('NOTIFY_EMAIL_KEY');
    try {
      parseConfig(notifyConfig, { ...LIVE, NOTIFY_EMAIL_KEY: 'inbox-local' }, 'platform');
    } catch (error) {
      expect(String(error)).not.toContain('inbox-local');
    }
  });

  test('SR-102: production with the local inbox stops at the config', () => {
    expect(() =>
      loadNotifyConfig({
        ...LIVE,
        NOTIFY_EMAIL_TRANSPORT: 'inbox',
        NOTIFY_EMAIL_KEY: 'inbox-local',
      }),
    ).toThrow(/brevo in production/);
  });

  test('the laptop transport is the inbox', () => {
    const config = parseConfig(
      notifyConfig,
      { ...LIVE, NOTIFY_EMAIL_TRANSPORT: 'inbox', NOTIFY_EMAIL_KEY: 'inbox-local' },
      'platform',
    );
    expect(transportOf(config).name).toBe('inbox');
  });
});
