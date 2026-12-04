import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { copiesRoot, copyBack, copyRepository } from '../src/copy.ts';
import { fixtureRepo, write } from './utils/fixture.ts';

describe('the copy of the repository (CLAUDE.md, OPERATIONS §1 rule 5, D-472)', () => {
  it('copies the listed files, skips one deleted since, and links node_modules', () => {
    const { root, temp } = fixtureRepo({
      'packages/shared/money/src/a.ts': 'export const a = 1;\n',
    });
    write(root, 'node_modules/x/index.js', '');
    const dest = join(temp, 'bq-mutation', 'shared-money');
    copyRepository(root, dest, ['packages/shared/money/src/a.ts', 'gone.ts']);
    expect(readFileSync(join(dest, 'packages/shared/money/src/a.ts'), 'utf8')).toBe(
      'export const a = 1;\n',
    );
    expect(existsSync(join(dest, 'gone.ts'))).toBe(false);
    expect(lstatSync(join(dest, 'node_modules')).isSymbolicLink()).toBe(true);
    expect(realpathSync(join(dest, 'node_modules'))).toBe(realpathSync(join(root, 'node_modules')));
  });

  it('replaces an old copy, and never touches the repository', () => {
    const { root, temp } = fixtureRepo({ 'a.ts': 'new\n' });
    const dest = join(temp, 'bq-mutation', 'p');
    write(dest, 'stale.ts', 'old\n');
    copyRepository(root, dest, ['a.ts']);
    expect(existsSync(join(dest, 'stale.ts'))).toBe(false);
    expect(readFileSync(join(root, 'a.ts'), 'utf8')).toBe('new\n');
  });

  it('refuses a folder that is not in bq-mutation, or that is inside the repository', () => {
    const { root, temp } = fixtureRepo();
    expect(() => {
      copyRepository(root, join(temp, 'elsewhere'), []);
    }).toThrow(/inside a "bq-mutation" folder/);
    expect(() => {
      copyRepository(root, join(root, 'bq-mutation', 'p'), []);
    }).toThrow(/outside the repository/);
  });

  it('brings the reports back, replacing the old ones; nothing to bring is no error', () => {
    const { temp } = fixtureRepo();
    write(temp, 'copy/reports/mutation.json', '{}');
    write(temp, 'repo-reports/old.json', '{}');
    expect(copyBack(join(temp, 'copy/reports'), join(temp, 'repo-reports'))).toBe(true);
    expect(existsSync(join(temp, 'repo-reports/mutation.json'))).toBe(true);
    expect(existsSync(join(temp, 'repo-reports/old.json'))).toBe(false);
    expect(copyBack(join(temp, 'nothing'), join(temp, 'repo-reports'))).toBe(false);
  });

  it('puts the copies in LOCALAPPDATA on Windows, the runner temp on CI, else the temp folder', () => {
    expect(copiesRoot({ LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' })).toBe(
      join('C:\\Users\\a\\AppData\\Local', 'bq-mutation'),
    );
    expect(copiesRoot({ RUNNER_TEMP: '/home/runner/work/_temp' })).toBe(
      join('/home/runner/work/_temp', 'bq-mutation'),
    );
    expect(copiesRoot({})).toBe(join(tmpdir(), 'bq-mutation'));
  });
});
