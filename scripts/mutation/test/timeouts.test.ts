import { rmSync } from 'node:fs';

import { afterEach, describe, expect, it } from 'vitest';

import { findKernelPackage, KERNEL_PACKAGES, shortName } from '../src/kernel.ts';
import {
  collectTimeouts,
  SUMMARY_LINES,
  timeoutsMarkdown,
  timeoutsOf,
  type StrykerReport,
  type TimeoutList,
  type TimeoutMutant,
} from '../src/timeouts.ts';
import { fixtureRepo, write } from './utils/fixture.ts';

const MONGO = findKernelPackage('backend-mongo');
const MONEY = findKernelPackage('shared-money');
if (MONGO === undefined || MONEY === undefined) throw new Error('kernel list changed');

function mutant(status: string, line: number, change: Record<string, unknown> = {}) {
  return {
    mutatorName: 'EqualityOperator',
    replacement: 'a !== b',
    status,
    location: { start: { line, column: 3 }, end: { line, column: 9 } },
    ...change,
  };
}

const temps: string[] = [];
afterEach(() => {
  for (const temp of temps.splice(0)) rmSync(temp, { recursive: true, force: true });
});

describe('the timed-out mutants of a report (D-472)', () => {
  it('keeps only Timeout, from the repository root, by file, line and column', () => {
    const report: StrykerReport = {
      files: {
        'src/release.ts': {
          mutants: [
            mutant('Timeout', 208, { static: true, coveredBy: ['0', '2', '3'] }),
            mutant('Killed', 10),
            mutant('Timeout', 12, {
              replacement: undefined,
              location: { start: { line: 12, column: 9 }, end: { line: 14, column: 4 } },
            }),
            mutant('Timeout', 12),
            mutant('Survived', 40),
          ],
        },
        'src\\collections.ts': { mutants: [mutant('Timeout', 5)] },
        'src/empty.ts': {},
      },
    };
    const found = timeoutsOf(MONGO, report);
    expect(found[0]).toEqual<TimeoutMutant>({
      package: 'backend-mongo',
      file: 'packages/backend/mongo/src/collections.ts',
      line: 5,
      column: 3,
      endLine: 5,
      endColumn: 9,
      mutator: 'EqualityOperator',
      replacement: 'a !== b',
      static: false,
      tests: 0,
    });
    expect(found).toMatchObject([
      { file: 'packages/backend/mongo/src/collections.ts' },
      { file: 'packages/backend/mongo/src/release.ts', line: 12, column: 3 },
      // The end too: a rerun of timeouts mutates that span alone.
      { line: 12, column: 9, endLine: 14, endColumn: 4, replacement: '' },
      { line: 208, static: true, tests: 3 },
    ]);
    expect(found).toHaveLength(4);
    expect(timeoutsOf(MONGO, {})).toEqual([]);
  });

  it('reads every kernel package report there is, and names the ones without', () => {
    const { root, temp } = fixtureRepo();
    temps.push(temp);
    const reports = `${root}/reports/mutation`;
    write(
      reports,
      'backend-mongo/mutation.json',
      JSON.stringify({ files: { 'src/a.ts': { mutants: [mutant('Timeout', 1)] } } }),
    );
    write(
      reports,
      'shared-money/mutation.json',
      JSON.stringify({ files: { 'src/b.ts': { mutants: [mutant('Killed', 1)] } } }),
    );
    // Not a kernel package: an old copy of a report is never read.
    write(reports, 'backend-mongo-t60/mutation.json', 'not json');

    const list = collectTimeouts(reports);
    expect(list.reported).toEqual(['shared-money', 'backend-mongo']);
    expect(list.missing).toEqual(
      KERNEL_PACKAGES.map(shortName).filter(
        (name) => name !== 'shared-money' && name !== 'backend-mongo',
      ),
    );
    expect(list.timeouts.map((found) => `${found.package} ${found.file}`)).toEqual([
      'backend-mongo packages/backend/mongo/src/a.ts',
    ]);
    expect(collectTimeouts(`${root}/nothing`)).toEqual({
      reported: [],
      missing: KERNEL_PACKAGES.map(shortName),
      timeouts: [],
    });
  });

  it('stops on a report that is not JSON, naming the file', () => {
    const { root, temp } = fixtureRepo();
    temps.push(temp);
    write(root, 'reports/mutation/shared-money/mutation.json', '{ broken');
    expect(() => collectTimeouts(`${root}/reports/mutation`)).toThrow(
      /shared-money[\\/]mutation\.json is not a Stryker JSON report/,
    );
  });
});

describe("the run's summary of the timeouts", () => {
  const timeout = (pkg: string, line: number, isStatic: boolean): TimeoutMutant => ({
    package: pkg,
    file: `packages/x/${pkg}/src/a.ts`,
    line,
    column: 7,
    endLine: line,
    endColumn: 12,
    mutator: 'ConditionalExpression',
    replacement: 'a || b',
    static: isStatic,
    tests: 1,
  });

  it('counts per package and static, lists every timeout, and names the packages without a report', () => {
    const list: TimeoutList = {
      reported: ['shared-money', 'backend-mongo'],
      missing: ['backend-events'],
      timeouts: [
        timeout('backend-mongo', 3, true),
        timeout('backend-mongo', 9, false),
        timeout('shared-money', 1, false),
      ],
    };
    const text = timeoutsMarkdown(list);
    expect(text).toContain('3 timed out in 2 package report(s), 1 of them static');
    expect(text).toContain('| shared-money | 1 | 0 |\n| backend-mongo | 2 | 1 |');
    expect(text).toContain('No report (not run, or the run stopped before it): backend-events.');
    expect(text).toContain(
      '- `packages/x/backend-mongo/src/a.ts:3:7` ConditionalExpression (static)',
    );
    expect(text).toContain('- `packages/x/backend-mongo/src/a.ts:9:7` ConditionalExpression\n');
    // The replacement may hold `|` or a backtick: it stays out of the page, in timeouts.json.
    expect(text).not.toContain('a || b');
    expect(text).toContain('docs/MUTATION_TIMEOUTS.md');
  });

  it(`keeps the page to ${String(SUMMARY_LINES)} timeouts`, () => {
    const many = Array.from({ length: SUMMARY_LINES + 2 }, (_, at) =>
      timeout('backend-mongo', at + 1, false),
    );
    const text = timeoutsMarkdown({ reported: ['backend-mongo'], missing: [], timeouts: many });
    expect(text.split('\n').filter((line) => line.startsWith('- `'))).toHaveLength(SUMMARY_LINES);
    expect(text).toContain('- and 2 more');
    expect(text).not.toContain('No report');
  });

  it('says so when no timeout, and when no package finished', () => {
    const none = timeoutsMarkdown({ reported: ['shared-money'], missing: [], timeouts: [] });
    expect(none).toContain('0 timed out in 1 package report(s), 0 of them static');
    expect(none).not.toContain('<details>');
    expect(timeoutsMarkdown({ reported: [], missing: ['shared-money'], timeouts: [] })).toBe(
      '### Mutation timeouts\n\nNo package report: the run stopped before the first package finished.\n',
    );
  });
});
