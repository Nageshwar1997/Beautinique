import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { MASTER_USAGE, masterArgsOf } from '../src/master.ts';

const LAPTOP_URI = 'mongodb://identity-release@127.0.0.1:27017/';
const LIVE_URI = 'mongodb+srv://identity-release@identity.example.net/';

// A folder of its own with the laptop's file: the service's keys, the release user among them.
const directory = mkdtempSync(join(tmpdir(), 'bq-identity-master-'));
writeFileSync(
  join(directory, '.env.development'),
  `IDENTITY_MONGO_URI=mongodb://identity-app@127.0.0.1:27017/\nIDENTITY_RELEASE_MONGO_URI=${LAPTOP_URI}\nIDENTITY_MONGO_DB=bq_identity_dev\nIDENTITY_LEAK_CHECK=fake\n`,
);
afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
});

const liveFile = `IDENTITY_RELEASE_MONGO_URI=${LIVE_URI}\nIDENTITY_MONGO_DB=bq_identity\nOTHER_KEY=x\n`;
const read = new Map([['release.env', liveFile]]);
const deps = {
  directory,
  // Live's files from the map; the laptop's from the disk, as the command reads them.
  readFile: (path: string) => read.get(path) ?? readFileSync(path, 'utf8'),
};

describe('the Master command’s arguments (D-488, D-491)', () => {
  test('setup, renew and reset go to the laptop’s release user by default', () => {
    expect(masterArgsOf(['setup', 'owner@example.com'], deps)).toEqual({
      command: { kind: 'setup', email: 'owner@example.com' },
      target: { where: 'development', uri: LAPTOP_URI, dbName: 'bq_identity_dev' },
    });
    expect(masterArgsOf(['renew'], deps).command).toEqual({ kind: 'renew' });
    expect(masterArgsOf(['reset'], deps)).toEqual({
      command: { kind: 'reset' },
      target: { where: 'development', uri: LAPTOP_URI, dbName: 'bq_identity_dev' },
    });
  });

  test('--from reads live’s release user from its file: the service’s other keys are not read', () => {
    expect(masterArgsOf(['setup', 'owner@example.com', '--from', 'release.env'], deps)).toEqual({
      command: { kind: 'setup', email: 'owner@example.com' },
      target: { where: 'production', uri: LIVE_URI, dbName: 'bq_identity' },
    });
    expect(masterArgsOf(['renew', '--from', 'release.env'], deps).target.where).toBe('production');
  });

  test.each([
    [[]],
    [['start']],
    [['setup']],
    [['setup', '--from', 'release.env']],
    [['renew', '--from']],
    [['renew', '--from', '']],
    [['reset', '--to', 'release.env']],
    [['reset', '--from', 'release.env', 'more']],
  ])('%j is refused with the usage', (args) => {
    expect(() => masterArgsOf(args, deps)).toThrow(MASTER_USAGE);
  });

  test('a file that is not an env file is named with its problems; a missing key stops it', () => {
    read.set('broken.env', 'not a line of an env file\n');
    expect(() => masterArgsOf(['renew', '--from', 'broken.env'], deps)).toThrow(
      /^broken\.env:\n {2}/,
    );
    read.set('half.env', 'IDENTITY_MONGO_DB=bq_identity\n');
    expect(() => masterArgsOf(['renew', '--from', 'half.env'], deps)).toThrow(
      /IDENTITY_RELEASE_MONGO_URI/,
    );
    expect(() => masterArgsOf(['renew'], { ...deps, directory: join(directory, 'none') })).toThrow(
      '.env.development cannot be read in',
    );
  });
});
