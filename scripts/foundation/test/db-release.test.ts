import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import { DB_RELEASE_USAGE, LAPTOP_RELEASE_SERVICES, releaseCommandOf } from '../src/db-release.ts';

const ROOT = resolve(import.meta.dirname, '../../..');

describe('npm run db:release (D-400, D-479)', () => {
  test("a service's own release script gets the rest of the arguments", () => {
    expect(releaseCommandOf(ROOT, ['logs', '--from', 'x.env'])).toEqual({
      script: join(ROOT, 'backend', 'logs', 'bin', 'release.ts'),
      args: ['--from', 'x.env'],
    });
    expect(releaseCommandOf(ROOT, ['logs']).args).toEqual([]);
    expect(releaseCommandOf(ROOT, ['audit']).script).toBe(
      join(ROOT, 'backend', 'audit', 'bin', 'release.ts'),
    );
  });

  test('each service of the list has its release script', () => {
    for (const service of LAPTOP_RELEASE_SERVICES) {
      expect(existsSync(releaseCommandOf(ROOT, [service]).script), service).toBe(true);
    }
  });

  test('no service, or one whose app makes its own schema at boot, is the usage', () => {
    for (const args of [[], ['identity'], ['../logs'], ['--from', 'x.env']]) {
      expect(() => releaseCommandOf(ROOT, args), args.join(' ')).toThrow(DB_RELEASE_USAGE);
    }
  });
});
