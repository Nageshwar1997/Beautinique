import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { generateSealingKeyPair } from '@beautinique/backend-crypto/break-glass';
import { envExampleProblems, parseConfig, parseEnvFile } from '@beautinique/backend-config';
import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, test } from 'vitest';

import { loadNotifyConfig, notifyConfig, SERVICE_DIR } from '../src/config.ts';
import { generateVapidKeys } from '../src/push/webpush.ts';
import { pushOf, transportOf } from '../src/service.ts';
import { memoryLogger } from './utils/fakes.ts';

/** The values of one part of `.env.example`, from its marker to the next one. */
const partOf = (text: string, section: string) =>
  parseEnvFile(text.split(`# [${section}]`)[1]?.split(/\n# \[/)[0] ?? '').values;

const vapid = generateVapidKeys();
const hold = generateSealingKeyPair('h1');
const LIVE = {
  NODE_ENV: 'production',
  NOTIFY_MONGO_URI: 'mongodb+srv://notify-app@notify.example.net/',
  NOTIFY_RELEASE_MONGO_URI: 'mongodb+srv://notify-release@notify.example.net/',
  NOTIFY_MONGO_DB: 'bq_notify',
  NOTIFY_EMAIL_TRANSPORT: 'brevo',
  NOTIFY_EMAIL_KEY: 'xkeysib-fakefakefakefake',
  NOTIFY_EMAIL_SENDER: 'sender@example.com',
  NOTIFY_ALERT_EMAIL: 'owner.alerts@example.com',
  NOTIFY_PUSH_TRANSPORT: 'webpush',
  NOTIFY_VAPID_PUBLIC_KEY: vapid.publicKey,
  NOTIFY_VAPID_PRIVATE_KEY: vapid.privateKey,
  NOTIFY_VAPID_SUBJECT: 'https://master.beautinique.test',
  NOTIFY_HOLD_PUBLIC_KEY: hold.publicKey,
};
const LAPTOP_PUSH = {
  NOTIFY_PUSH_TRANSPORT: 'fake',
  NOTIFY_VAPID_PUBLIC_KEY: 'fake-vapid-public',
  NOTIFY_VAPID_PRIVATE_KEY: 'fake-vapid-private',
};
const deps = {
  clock: createFakeClock(new Date('2026-12-03T06:00:00.000Z')),
  logger: memoryLogger(),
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

  test('RT-57: the laptop and the tests send to the local inbox and the fake push, never live', () => {
    const text = readFileSync(join(SERVICE_DIR, '.env.example'), 'utf8');
    for (const section of ['DEVELOPMENT', 'TEST']) {
      const values = partOf(text, section);
      expect([values['NOTIFY_EMAIL_TRANSPORT'], values['NOTIFY_PUSH_TRANSPORT']], section).toEqual([
        'inbox',
        'fake',
      ]);
    }
  });

  test('live: Brevo with a Brevo key and web push with a VAPID pair load, and their transports are the real ones', () => {
    const config = loadNotifyConfig(LIVE);
    expect(transportOf(config).name).toBe('brevo');
    const push = pushOf(config, deps);
    expect(push.name).toBe('webpush');
    expect(push.publicKey).toBe(vapid.publicKey);
  });

  test('OPERATIONS §4 rule 4: web push needs a real pair, and the fake needs fake- keys; no message names a value', () => {
    const other = generateVapidKeys();
    expect(problemKeys({ ...LIVE, NOTIFY_VAPID_PRIVATE_KEY: other.privateKey })).toEqual([
      'NOTIFY_VAPID_PRIVATE_KEY',
    ]);
    expect(problemKeys({ ...LIVE, NOTIFY_VAPID_PUBLIC_KEY: 'fake-vapid-public' })).toContain(
      'NOTIFY_VAPID_PUBLIC_KEY',
    );
    expect(problemKeys({ ...LIVE, NOTIFY_PUSH_TRANSPORT: 'fake' })).toEqual(
      expect.arrayContaining(['NOTIFY_VAPID_PUBLIC_KEY', 'NOTIFY_VAPID_PRIVATE_KEY']),
    );
    expect(problemKeys({ ...LIVE, NOTIFY_VAPID_SUBJECT: 'mailto:owner@example.com' })).toContain(
      'NOTIFY_VAPID_SUBJECT',
    );
    expect(problemKeys({ ...LIVE, NOTIFY_ALERT_EMAIL: 'owner' })).toContain('NOTIFY_ALERT_EMAIL');
    try {
      parseConfig(
        notifyConfig,
        { ...LIVE, NOTIFY_VAPID_PRIVATE_KEY: other.privateKey },
        'platform',
      );
    } catch (error) {
      expect(String(error)).not.toContain(other.privateKey);
      expect(String(error)).not.toContain(vapid.publicKey);
    }
  });

  test('SR-102: production with the fake push stops at the config', () => {
    expect(() => loadNotifyConfig({ ...LIVE, ...LAPTOP_PUSH })).toThrow(/webpush in production/);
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

  test("the laptop's transports are the inbox and the fake push, with a VAPID pair of its own", () => {
    const config = parseConfig(
      notifyConfig,
      { ...LIVE, NOTIFY_EMAIL_TRANSPORT: 'inbox', NOTIFY_EMAIL_KEY: 'inbox-local', ...LAPTOP_PUSH },
      'platform',
    );
    expect(transportOf(config).name).toBe('inbox');
    const push = pushOf(config, deps);
    expect(push.name).toBe('fake');
    expect(push.publicKey).toMatch(/^B[\w-]{86}$/);
  });

  test('SR-097: the key of the legal hold is a public one: a private key stops the boot', () => {
    expect(problemKeys(LIVE)).toEqual([]);
    expect(problemKeys({ ...LIVE, NOTIFY_HOLD_PUBLIC_KEY: hold.privateKey })).toContain(
      'NOTIFY_HOLD_PUBLIC_KEY',
    );
    expect(problemKeys({ ...LIVE, NOTIFY_HOLD_PUBLIC_KEY: 'h1:short' })).toContain(
      'NOTIFY_HOLD_PUBLIC_KEY',
    );
    const uri = `${LIVE.NOTIFY_MONGO_URI}?k=${hold.privateKey}`;
    expect(problemKeys({ ...LIVE, NOTIFY_MONGO_URI: uri })).toContain('NOTIFY_MONGO_URI');
  });
});
