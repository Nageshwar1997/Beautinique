import { describe, expect, it } from 'vitest';

import { findKernelPackage } from '../src/kernel.ts';
import {
  describeVerdict,
  placeFolder,
  rerunPlaces,
  selectTimeouts,
  spanOf,
  verdictsOf,
} from '../src/rerun.ts';
import type { MutantResult } from '../src/stryker.ts';
import type { TimeoutMutant } from '../src/timeouts.ts';

const MONGO = findKernelPackage('backend-mongo');
if (MONGO === undefined) throw new Error('kernel list changed');

function timeout(file: string, line: number, change: Partial<TimeoutMutant> = {}): TimeoutMutant {
  return {
    package: 'backend-mongo',
    file: `packages/backend/mongo/${file}`,
    line,
    column: 5,
    endLine: line,
    endColumn: 20,
    mutator: 'ConditionalExpression',
    replacement: 'true',
    static: false,
    tests: 2,
    ...change,
  };
}

const RELEASE_12 = timeout('src/release.ts', 12);
const RELEASE_40 = timeout('src/release.ts', 40, { mutator: 'BlockStatement', replacement: '{}' });
const LEASE_7 = timeout('src/lease.ts', 7);
const MONEY_3 = timeout('src/money.ts', 3, {
  package: 'shared-money',
  file: 'packages/shared/money/src/money.ts',
});
const ALL = [RELEASE_12, RELEASE_40, LEASE_7, MONEY_3];

describe('which timeouts a rerun takes (D-472)', () => {
  it('every one when no filter is given', () => {
    expect(selectTimeouts(ALL, [])).toEqual({ selected: ALL, unmatched: [] });
  });

  it('those of a package, a file or a file and line; and the filters that name none', () => {
    expect(selectTimeouts(ALL, ['shared-money']).selected).toEqual([MONEY_3]);
    expect(selectTimeouts(ALL, ['packages/backend/mongo/src/release.ts']).selected).toEqual([
      RELEASE_12,
      RELEASE_40,
    ]);
    // A Windows path is the same file; a filter that names a timeout twice still takes it once.
    expect(
      selectTimeouts(ALL, [
        'packages\\backend\\mongo\\src\\release.ts:40',
        'packages/backend/mongo/src/release.ts:40',
        'packages/backend/mongo/src/lease.ts:8',
        'backend-moongo',
      ]),
    ).toEqual({
      selected: [RELEASE_40],
      unmatched: ['packages/backend/mongo/src/lease.ts:8', 'backend-moongo'],
    });
  });
});

describe("a rerun's places", () => {
  it('a place each span, from the package folder, columns from 0 as Stryker reads a range', () => {
    expect(spanOf(RELEASE_40)).toEqual({
      start: { line: 40, column: 4 },
      end: { line: 40, column: 19 },
    });
    const twice = timeout('src/release.ts', 12, { mutator: 'LogicalOperator', replacement: 'a' });
    const block = timeout('src/release.ts', 50, { endLine: 61, endColumn: 4 });
    // Two mutators at one span are one place: one Stryker run, which mutates both.
    expect(rerunPlaces(MONGO, [RELEASE_12, twice, block, LEASE_7])).toEqual([
      { range: 'src/release.ts:12:4-12:19', timeouts: [RELEASE_12, twice] },
      { range: 'src/release.ts:50:4-61:3', timeouts: [block] },
      { range: 'src/lease.ts:7:4-7:19', timeouts: [LEASE_7] },
    ]);
    expect(rerunPlaces(MONGO, [])).toEqual([]);
  });

  it("names each place's report folder by its range", () => {
    expect(placeFolder('src/utils/ist.ts:2:22-2:46')).toBe('src-utils-ist.ts-2-22-2-46');
  });
});

describe('what the rerun found of each timeout', () => {
  const base = 'C:\\copies\\bq-mutation\\backend-mongo\\packages\\backend\\mongo';
  const result = (
    file: string,
    line: number,
    status: string,
    change: Partial<MutantResult> = {},
  ): MutantResult => ({
    fileName: `C:/copies/bq-mutation/backend-mongo/packages/backend/mongo/${file}`,
    mutatorName: 'ConditionalExpression',
    replacement: 'true',
    status,
    location: { start: { line, column: 5 } },
    ...change,
  });

  it('matches by file, line, column, mutator and change; a timeout with no mutant is NotFound', () => {
    const results = [
      result('src/release.ts', 12, 'Killed'),
      result('src/release.ts', 40, 'Survived', {
        mutatorName: 'BlockStatement',
        replacement: '{}',
      }),
      // The same place with another mutator: beside them, not one of them.
      result('src/release.ts', 12, 'Survived', { replacement: 'false' }),
      result('src/release.ts', 30, 'Ignored'),
      // The lease mutant moved a line: its code changed since the full run.
      result('src/lease.ts', 8, 'Killed'),
    ];
    const { verdicts, others } = verdictsOf(
      MONGO,
      [RELEASE_12, RELEASE_40, LEASE_7],
      results,
      base,
    );
    expect(verdicts.map((verdict) => verdict.status)).toEqual(['Killed', 'Survived', 'NotFound']);
    expect(others.map((other) => [other.location.start.line, other.replacement])).toEqual([
      [12, 'false'],
      [8, 'true'],
    ]);
  });

  it('names each one, with what a timeout again and a NotFound mean', () => {
    expect(describeVerdict({ timeout: RELEASE_12, status: 'Killed' })).toBe(
      'packages/backend/mongo/src/release.ts:12:5 ConditionalExpression -> true: Killed',
    );
    expect(
      describeVerdict({
        timeout: { ...RELEASE_40, replacement: '{\n  return;\n}' },
        status: 'Timeout',
      }),
    ).toBe(
      'packages/backend/mongo/src/release.ts:40:5 BlockStatement -> {: Timeout again at 60 s (a loop or wait that never ends)',
    );
    expect(describeVerdict({ timeout: LEASE_7, status: 'NotFound' })).toContain(
      'NotFound (its code changed since the full run)',
    );
  });
});
