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
  '+changed',
  '@@ -40 +42 @@',
  '+one line',
  '@@ -50,2 +53,0 @@',
  'diff --git a/packages/shared/money/src/gone.ts b/packages/shared/money/src/gone.ts',
  'deleted file mode 100644',
  '--- a/packages/shared/money/src/gone.ts',
  '+++ /dev/null',
  '@@ -1,9 +0,0 @@',
  'diff --git a/docs/HANDOFF.md b/docs/HANDOFF.md',
  '--- a/docs/HANDOFF.md',
  '+++ b/docs/HANDOFF.md',
  '@@ -3 +3 @@',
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
});
