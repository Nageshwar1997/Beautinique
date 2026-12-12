import { describe, expect, it } from 'vitest';

import { isMutated, mutateOfChanges, mutateOfPackage, parseDiff } from '../src/changed.ts';
import { fixtureRepo } from './utils/fixture.ts';

const MONEY = { name: '@beautinique/shared-money', dir: 'packages/shared/money' };

const DIFF = [
  'diff --git a/packages/shared/money/src/allocate.ts b/packages/shared/money/src/allocate.ts',
  'index 1111111..2222222 100644',
  '--- a/packages/shared/money/src/allocate.ts',
  '+++ b/packages/shared/money/src/allocate.ts',
  '@@ -12,3 +12,5 @@ export function allocate(',
  ...['-a', '-b', '-c', '+changed', '++++ starts as a file name', '+c', '+d', '+e'],
  '@@ -40 +42 @@',
  '-old line',
  '+one line',
  '@@ -50,2 +53,0 @@',
  '-gone',
  '-gone too',
  '\\ No newline at end of file',
  'diff --git a/packages/shared/money/src/gone.ts b/packages/shared/money/src/gone.ts',
  'deleted file mode 100644',
  '--- a/packages/shared/money/src/gone.ts',
  '+++ /dev/null',
  '@@ -1,2 +0,0 @@',
  '-// Stryker disable next-line all: a file that is gone leaves nothing',
  '-export const gone = 1;',
  'diff --git a/docs/HANDOFF.md b/docs/HANDOFF.md',
  '--- a/docs/HANDOFF.md',
  '+++ b/docs/HANDOFF.md',
  '@@ -3 +3 @@',
  '-old',
  '+new',
].join('\n');

describe('parseDiff', () => {
  it('gives the new side of each hunk: a count, a single line, and no deletion', () => {
    expect(parseDiff(DIFF)).toEqual([
      { file: 'packages/shared/money/src/allocate.ts', start: 12, end: 16 },
      { file: 'packages/shared/money/src/allocate.ts', start: 42, end: 42 },
      { file: 'docs/HANDOFF.md', start: 3, end: 3 },
    ]);
  });

  it('reads Windows line ends and an empty diff', () => {
    expect(parseDiff(DIFF.replaceAll('\n', '\r\n'))).toHaveLength(3);
    expect(parseDiff('')).toEqual([]);
  });
});

describe('parseDiff: a deleted Stryker disable has its code mutated (D-472)', () => {
  const header = (path: string) => [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
  ];
  const LIMIT = 'packages/backend/server-kit/src/rate-limit.ts';

  it('a next-line comment: the line after it', () => {
    const diff = [
      ...header(LIMIT),
      '@@ -99 +96,0 @@',
      '-        // Stryker disable next-line all: the sweep only frees memory',
    ].join('\n');
    expect(parseDiff(diff)).toEqual([{ file: LIMIT, start: 97, end: 97 }]);
  });

  it('a block: its lines up to the deleted restore, and the lines a hunk changed too', () => {
    const diff = [
      ...header(LIMIT),
      '@@ -83 +82,0 @@',
      '-  // Stryker disable all: the sweep only frees memory',
      '@@ -86 +85 @@',
      '-    for (const old of windows) {',
      '+    for (const [key, window] of windows) {',
      '@@ -90 +88,0 @@',
      '-  // Stryker restore all',
    ].join('\n');
    expect(parseDiff(diff)).toEqual([
      { file: LIMIT, start: 85, end: 85 },
      { file: LIMIT, start: 83, end: 88 },
    ]);
  });

  it('a block whose restore stays, or that has none: the rest of the file, which goes whole', () => {
    const diff = [
      ...header(LIMIT),
      '@@ -10,2 +10 @@',
      '-// Stryker disable all',
      '-const a = 1;',
      '+const a = 2;',
      ...header('packages/shared/money/src/allocate.ts'),
      '@@ -3 +3 @@',
      '-x',
      '+y',
    ].join('\n');
    const changes = parseDiff(diff);
    expect(changes).toEqual([
      { file: LIMIT, start: 10, end: 10 },
      { file: LIMIT, start: 11, end: Number.POSITIVE_INFINITY },
      { file: 'packages/shared/money/src/allocate.ts', start: 3, end: 3 },
    ]);
    const kit = { name: '@beautinique/backend-server-kit', dir: 'packages/backend/server-kit' };
    expect(mutateOfChanges(kit, changes)).toEqual(['src/rate-limit.ts']);
  });

  it('reads only the deleted lines of a hunk: not the file names, nor a restore with no block', () => {
    const diff = [
      'diff --git a/x/Stryker disable.ts b/x/Stryker disable.ts',
      '--- a/x/Stryker disable.ts',
      '+++ b/x/Stryker disable.ts',
      '@@ -5 +5,0 @@',
      '-// Stryker restore all',
      '@@ -8 +7 @@',
      '-a',
      '+// Stryker disable next-line all',
    ].join('\n');
    expect(parseDiff(diff)).toEqual([{ file: 'x/Stryker disable.ts', start: 7, end: 7 }]);
  });
});

describe('what is mutated (D-472)', () => {
  it('the whole src, but no test, type declaration or the re-exporting entry', () => {
    const { root } = fixtureRepo({
      'packages/shared/money/src/allocate.ts': '',
      'packages/shared/money/src/utils/rounded-division.ts': '',
      'packages/shared/money/src/types.d.ts': '',
      'packages/shared/money/src/allocate.test.ts': '',
      'packages/shared/money/src/notes.md': '',
    });
    expect(mutateOfPackage(root, MONEY)).toEqual([
      'src/allocate.ts',
      'src/utils/rounded-division.ts',
    ]);
    expect(isMutated('src/allocate.ts')).toBe(true);
    expect(isMutated('src/utils/rounded-division.ts')).toBe(true);
    expect(isMutated('src/index.ts')).toBe(false);
    expect(isMutated('src/types.d.ts')).toBe(false);
    expect(isMutated('src/allocate.test.ts')).toBe(false);
    expect(isMutated('test/allocate.test.ts')).toBe(false);
    expect(isMutated('README.md')).toBe(false);
  });

  it("gives a package's changed ranges, and a new file whole", () => {
    const changes = [
      ...parseDiff(DIFF),
      { file: 'packages/shared/money/src/index.ts', start: 1, end: 2 },
      { file: 'packages/shared/money/test/allocate.test.ts', start: 1, end: 9 },
      { file: 'packages/shared/money/src/new.ts', start: 1, end: 30 },
      { file: 'packages/shared/money-extra/src/x.ts', start: 1, end: 1 },
    ];
    expect(
      mutateOfChanges(MONEY, changes, ['packages/shared/money/src/new.ts', 'docs/x.md']),
    ).toEqual(['src/new.ts', 'src/allocate.ts:12-16', 'src/allocate.ts:42-42']);
  });

  it('nothing for a package whose source did not change', () => {
    expect(mutateOfChanges(MONEY, parseDiff(DIFF).slice(2))).toEqual([]);
  });

  it('RT-21 b: a critical place gives the changed lines of its own files only, and a new one of them whole (QA S3-04)', () => {
    const identity = {
      name: '@beautinique/service-identity',
      dir: 'backend/identity',
      files: ['src/grants.ts'],
    };
    const changes = [
      { file: 'backend/identity/src/grants.ts', start: 150, end: 152 },
      { file: 'backend/identity/src/sign-in.ts', start: 20, end: 21 },
    ];
    expect(mutateOfChanges(identity, changes)).toEqual(['src/grants.ts:150-152']);
    expect(
      mutateOfChanges(
        identity,
        [],
        ['backend/identity/src/grants.ts', 'backend/identity/src/new.ts'],
      ),
    ).toEqual(['src/grants.ts']);
  });
});
