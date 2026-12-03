import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { envExampleProblems } from '@beautinique/backend-config';
import { afterEach, describe, expect, test } from 'vitest';

import { auditConfig, SERVICE_DIR } from '../src/config.ts';
import { RELEASE_USAGE, releaseTargetOf } from '../src/release.ts';

const RELEASE_URI = 'mongodb+srv://release-user@audit.example.net/';

describe('the config of the audit service', () => {
  test('RT-57: .env.example has every key in each part, and a placeholder in PRODUCTION', () => {
    const text = readFileSync(join(SERVICE_DIR, '.env.example'), 'utf8');
    expect(envExampleProblems(auditConfig, text)).toEqual([]);
  });
});

describe('where the release step goes (D-400)', () => {
  let dir: string | undefined;

  afterEach(() => {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  test('with --from it is live, with the release user from that file', () => {
    const files: Record<string, string> = {
      'private/audit.release.env': `AUDIT_RELEASE_MONGO_URI=${RELEASE_URI}\nAUDIT_MONGO_DB=bq_audit\n`,
    };
    const target = releaseTargetOf(['--from', 'private/audit.release.env'], {
      env: {},
      readFile: (path) => files[path] ?? '',
    });
    expect(target).toEqual({ where: 'production', uri: RELEASE_URI, dbName: 'bq_audit' });
  });

  test('a release file with a key of the app, or a bad line, stops it and names the key, never the value', () => {
    const read = (text: string) => () =>
      releaseTargetOf(['--from', 'x.env'], { env: {}, readFile: () => text });

    expect(
      read(`AUDIT_RELEASE_MONGO_URI=${RELEASE_URI}\nAUDIT_MONGO_DB=bq_audit\nAUDIT_MONGO_URI=x\n`),
    ).toThrow(/AUDIT_MONGO_URI/);
    expect(read('export AUDIT_MONGO_DB=bq_audit\n')).toThrow(/x\.env/);
    expect(
      read(`AUDIT_RELEASE_MONGO_URI=http://${'a'.repeat(10)}\nAUDIT_MONGO_DB=bq_audit\n`),
    ).toThrow(/AUDIT_RELEASE_MONGO_URI/);
  });

  test('anything but no argument or --from <file> is the usage', () => {
    const deps = { env: {}, readFile: () => '' };
    for (const args of [['--from'], ['--env'], ['--from', 'a', 'b'], ['--from', '']]) {
      expect(() => releaseTargetOf(args, deps), args.join(' ')).toThrow(RELEASE_USAGE);
    }
  });

  test("with no argument it is the laptop's database, from .env.development", () => {
    dir = mkdtempSync(join(tmpdir(), 'bq-audit-'));
    writeFileSync(
      join(dir, '.env.development'),
      'AUDIT_MONGO_URI=mongodb://127.0.0.1:27017/?directConnection=true\nAUDIT_MONGO_DB=bq_audit\n',
    );
    const target = releaseTargetOf([], {
      env: { NODE_ENV: 'production' },
      readFile: () => '',
      directory: dir,
    });
    expect(target).toEqual({
      where: 'development',
      uri: 'mongodb://127.0.0.1:27017/?directConnection=true',
      dbName: 'bq_audit',
    });
  });
});
