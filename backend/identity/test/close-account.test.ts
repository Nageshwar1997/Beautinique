import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { generateSealingKeyPair } from '@beautinique/backend-crypto/break-glass';
import { afterAll, describe, expect, test } from 'vitest';

import { CLOSE_USAGE, closeArgsOf, closeRunId } from '../src/close-account.ts';
import { HELD_COLLECTIONS, NOT_HELD } from '../src/closing.ts';
import { identityCollections } from '../src/collections.ts';

const LAPTOP_URI = 'mongodb://identity-release@127.0.0.1:27017/';
const LIVE_URI = 'mongodb+srv://identity-release@identity.example.net/';
const laptop = generateSealingKeyPair('dev1');
const live = generateSealingKeyPair('h1');

const directory = mkdtempSync(join(tmpdir(), 'bq-identity-close-'));
writeFileSync(
  join(directory, '.env.development'),
  `IDENTITY_RELEASE_MONGO_URI=${LAPTOP_URI}\nIDENTITY_MONGO_DB=bq_identity_dev\nIDENTITY_HOLD_PUBLIC_KEY=${laptop.publicKey}\nIDENTITY_LEAK_CHECK=fake\n`,
);
afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
});

const liveOf = (key: string) =>
  `IDENTITY_RELEASE_MONGO_URI=${LIVE_URI}\nIDENTITY_MONGO_DB=bq_identity\nIDENTITY_HOLD_PUBLIC_KEY=${key}\n`;
const read = new Map([
  ['live.env', liveOf(live.publicKey)],
  ['private.env', liveOf(live.privateKey)],
]);
const files = {
  directory,
  readFile: (path: string) => read.get(path) ?? readFileSync(path, 'utf8'),
};
const EMAIL = 'asha@example.com';

describe('the arguments of the command that closes an account (D-554 rule 12)', () => {
  test('it only shows, on the laptop, unless it is told more', () => {
    const { command, target } = closeArgsOf([EMAIL], files);
    expect(command).toEqual({ email: EMAIL, apply: false });
    expect(target).toMatchObject({
      where: 'development',
      uri: LAPTOP_URI,
      dbName: 'bq_identity_dev',
      holdKey: { id: 'dev1' },
    });
  });

  test.each([
    [[EMAIL, '--apply'], 'development', true],
    [[EMAIL, '--from', 'live.env'], 'production', false],
    [[EMAIL, '--apply', '--from', 'live.env'], 'production', true],
    [[EMAIL, '--from', 'live.env', '--apply'], 'production', true],
  ])('%j', (args, where, apply) => {
    const { command, target } = closeArgsOf(args, files);
    expect([target.where, command.apply]).toEqual([where, apply]);
    expect(target.holdKey.id).toBe(where === 'production' ? 'h1' : 'dev1');
  });

  test.each([
    [[]],
    [['']],
    [['--apply']],
    [['--from', 'live.env']],
    [[EMAIL, '--from']],
    [[EMAIL, '--from', '']],
    [[EMAIL, '--now']],
    [[EMAIL, '--apply', '--apply']],
    [[EMAIL, 'other@example.com']],
    [[EMAIL, '--from', 'live.env', 'more']],
  ])('%j is refused with the usage', (args) => {
    expect(() => closeArgsOf(args, files)).toThrow(CLOSE_USAGE);
  });

  test('SR-097: a private key in the file stops it, and is not shown', () => {
    let message = '';
    try {
      closeArgsOf([EMAIL, '--from', 'private.env'], files);
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain('IDENTITY_HOLD_PUBLIC_KEY holds a private key');
    expect(message).not.toContain(live.privateKey.slice(3));
  });

  test('each run has a name of its own in the audit', () => {
    expect(closeRunId()).toMatch(/^close-account-[a-f0-9]{24}$/);
    expect(closeRunId()).not.toBe(closeRunId());
  });
});

describe('AC-PLATFORM-11: what the legal hold keeps of an account', () => {
  const specs = [...identityCollections.specs.values()];

  test('everything that goes with an account is held, or says why it is not', () => {
    const going = specs.filter(
      ({ accountDelete, retention }) => 'run' in accountDelete && retention !== 'tech',
    );
    expect(going.map(({ name }) => name).toSorted()).toEqual(
      [...HELD_COLLECTIONS, ...NOT_HELD.keys()].toSorted(),
    );
    expect(HELD_COLLECTIONS.filter((name) => NOT_HELD.has(name))).toEqual([]);
  });
});
