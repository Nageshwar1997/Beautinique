import { describe, expect, it } from 'vitest';

import { describeMutant, strykerOptions, summarise, type MutantResult } from '../src/stryker.ts';

function mutant(status: string, change: Partial<MutantResult> = {}): MutantResult {
  return {
    fileName: 'C:/copy/packages/shared/money/src/allocate.ts',
    mutatorName: 'EqualityOperator',
    replacement: 'a >= b',
    status,
    location: { start: { line: 34, column: 7 } },
    ...change,
  };
}

describe('the Stryker options (D-472)', () => {
  it('runs in the copy, per-test coverage, the vitest runner, and no score that fails a run', () => {
    const options = strykerOptions({
      mutate: ['src/allocate.ts'],
      concurrency: 7,
      disableBail: false,
    });
    expect(options).toMatchObject({
      testRunner: 'vitest',
      plugins: ['@stryker-mutator/vitest-runner'],
      inPlace: true,
      mutate: ['src/allocate.ts'],
      coverageAnalysis: 'perTest',
      concurrency: 7,
      disableBail: false,
      timeoutMS: 10_000,
      incremental: false,
      jsonReporter: { fileName: 'reports/mutation/mutation.json' },
      htmlReporter: { fileName: 'reports/mutation/mutation.html' },
      vitest: { configFile: 'vitest.config.ts', related: false },
      thresholds: { break: null },
    });
    expect(options).not.toHaveProperty('ignorers');
  });

  it('a rerun of timeouts: its own timeout, and the places ignorer loaded and on', () => {
    const options = strykerOptions({
      mutate: ['src/allocate.ts:3:8-3:19'],
      concurrency: 1,
      disableBail: false,
      timeoutMS: 60_000,
      placesIgnorer: 'C:/copy/scripts/mutation/src/places-ignorer.ts',
    });
    expect(options).toMatchObject({
      plugins: ['@stryker-mutator/vitest-runner', 'C:/copy/scripts/mutation/src/places-ignorer.ts'],
      ignorers: ['beautinique-places'],
      timeoutMS: 60_000,
    });
  });

  it('copies the list it is given, so a caller cannot change the run after', () => {
    const mutate = ['src/a.ts'];
    const options = strykerOptions({ mutate, concurrency: 1, disableBail: true });
    mutate.push('src/b.ts');
    expect(options['mutate']).toEqual(['src/a.ts']);
  });
});

describe('what a run found (RULES RT-22)', () => {
  it('RT-22: killed and timed out are seen; survived and not reached are what needs a test', () => {
    const summary = summarise([
      mutant('Killed'),
      mutant('Timeout'),
      mutant('Survived'),
      mutant('NoCoverage'),
      mutant('Ignored'),
      mutant('CompileError'),
      mutant('RuntimeError'),
    ]);
    expect(summary.detected).toBe(2);
    expect(summary.timedOut).toBe(1);
    expect(summary.undetected.map((m) => m.status)).toEqual(['Survived', 'NoCoverage']);
    expect(summary.ignored).toBe(1);
    expect(summary.invalid).toBe(2);
    // Not killed by a test that ends: what a run of changed lines may not have (owner, 2026-12-08).
    expect(summary.unclean.map((m) => m.status)).toEqual([
      'Timeout',
      'Ignored',
      'CompileError',
      'RuntimeError',
    ]);
  });

  it('names an undetected mutant by its file in the package, line, column, mutator and change', () => {
    expect(describeMutant(mutant('Survived'), 'C:/copy/packages/shared/money')).toBe(
      'src/allocate.ts:34:7 EqualityOperator (Survived) -> a >= b',
    );
    // A Windows path, a path outside the base, and a change of several lines or none.
    expect(
      describeMutant(
        mutant('NoCoverage', {
          fileName: 'C:\\other\\x.ts',
          replacement: '{\n  return;\n}',
        }),
        'C:/copy',
      ),
    ).toBe('C:/other/x.ts:34:7 EqualityOperator (NoCoverage) -> {');
    const bare: MutantResult = {
      fileName: 'C:/copy/packages/shared/money/src/allocate.ts',
      mutatorName: 'EqualityOperator',
      status: 'Survived',
      location: { start: { line: 34, column: 7 } },
    };
    expect(describeMutant(bare, 'C:/copy/packages/shared/money')).toBe(
      'src/allocate.ts:34:7 EqualityOperator (Survived)',
    );
  });
});
