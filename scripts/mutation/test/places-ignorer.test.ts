import { Instrumenter } from '@stryker-mutator/instrumenter';
import { afterEach, describe, expect, it } from 'vitest';

import {
  holds,
  IGNORE_REASON,
  PLACES_ENV,
  PLACES_IGNORER,
  placesIgnorer,
  strykerPlugins,
  type PlaceSpan,
} from '../src/places-ignorer.ts';

const span = (sl: number, sc: number, el: number, ec: number): PlaceSpan => ({
  start: { line: sl, column: sc },
  end: { line: el, column: ec },
});

describe('the places ignorer: which node stays (D-472)', () => {
  it('a span holds itself and what is inside it, not what only overlaps it', () => {
    const block = span(3, 28, 7, 3);
    expect(holds(block, block)).toBe(true);
    expect(holds(block, span(4, 4, 6, 5))).toBe(true);
    expect(holds(span(1, 0, 9, 1), block)).toBe(true);
    // Inside it, so it does not hold it; and one column out at either end.
    expect(holds(span(4, 4, 6, 5), block)).toBe(false);
    expect(holds(span(3, 29, 7, 3), block)).toBe(false);
    expect(holds(span(3, 28, 7, 2), block)).toBe(false);
    expect(holds(span(5, 0, 9, 0), block)).toBe(false);
  });

  it('keeps a place and every node that holds one; leaves out the rest, and a node with no place', () => {
    const ignorer = placesIgnorer([span(3, 28, 7, 3), span(12, 4, 12, 9)]);
    const at = (loc: PlaceSpan | null) => ignorer.shouldIgnore({ node: { loc } });
    expect(at(span(3, 28, 7, 3))).toBeUndefined();
    expect(at(span(1, 0, 14, 1))).toBeUndefined();
    expect(at(span(4, 4, 6, 5))).toBe(IGNORE_REASON);
    expect(at(span(9, 0, 10, 1))).toBe(IGNORE_REASON);
    expect(at(null)).toBeUndefined();
    expect(ignorer.shouldIgnore({ node: {} })).toBeUndefined();
  });
});

describe('the places ignorer as a Stryker plugin', () => {
  const saved = process.env[PLACES_ENV];
  afterEach(() => {
    if (saved === undefined) Reflect.deleteProperty(process.env, PLACES_ENV);
    else process.env[PLACES_ENV] = saved;
  });

  it("is an Ignore plugin by its name, and reads each run's places from the environment", () => {
    expect(strykerPlugins.map(({ kind, name }) => ({ kind, name }))).toEqual([
      { kind: 'Ignore', name: PLACES_IGNORER },
    ]);
    const plugin = strykerPlugins[0]?.value;
    process.env[PLACES_ENV] = JSON.stringify([span(3, 28, 7, 3)]);
    expect(plugin?.shouldIgnore({ node: { loc: span(3, 28, 7, 3) } })).toBeUndefined();
    expect(plugin?.shouldIgnore({ node: { loc: span(4, 4, 6, 5) } })).toBe(IGNORE_REASON);
    // The next place's run, in the same process (the module stays loaded): its own place only.
    process.env[PLACES_ENV] = JSON.stringify([span(9, 2, 9, 10)]);
    expect(plugin?.shouldIgnore({ node: { loc: span(9, 2, 9, 10) } })).toBeUndefined();
    expect(plugin?.shouldIgnore({ node: { loc: span(3, 28, 7, 3) } })).toBe(IGNORE_REASON);
    Reflect.deleteProperty(process.env, PLACES_ENV);
  });
});

// Stryker's own instrumenter, as a run uses it: the range alone takes every mutant inside a block;
// with the plugin, only the place's own.
describe("the places ignorer in Stryker's instrumenter", () => {
  const SOURCE = [
    'export function total(items: number[]): number {',
    '  let sum = 0;',
    '  for (const item of items) {',
    '    if (item > 2) {',
    '      sum += item;',
    '    }',
    '  }',
    '  return sum;',
    '}',
    '',
  ].join('\n');
  // The `for` body, as Babel counts it (lines from 1, columns from 0); Stryker's range has lines
  // from 0 inside, which its instrumenter turns back.
  const BODY = span(3, 28, 7, 3);
  const toRange = (place: PlaceSpan) => ({
    start: { line: place.start.line - 1, column: place.start.column },
    end: { line: place.end.line - 1, column: place.end.column },
  });
  const quiet = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    isDebugEnabled: () => false,
  };

  async function mutants(places: PlaceSpan[] | null, range: PlaceSpan) {
    const instrumenter = new Instrumenter(quiet as never);
    const result = await instrumenter.instrument(
      [{ name: 'total.ts', content: SOURCE, mutate: [toRange(range)] }],
      {
        plugins: null,
        excludedMutations: [],
        ignorers: places === null ? [] : [placesIgnorer(places)],
        noHeader: true,
      },
    );
    const run = result.mutants.filter((mutant) => mutant.status === undefined);
    const ignored = result.mutants.filter((mutant) => mutant.status === 'Ignored');
    return { run, ignored };
  }

  it('the range of a `{}` mutant alone takes the mutants inside the block too', async () => {
    const { run } = await mutants(null, BODY);
    expect(run.length).toBeGreaterThan(3);
  });

  it('with the plugin, the block is mutated alone, and the ones inside are left out with its reason', async () => {
    const { run, ignored } = await mutants([BODY], BODY);
    expect(run.map((mutant) => [mutant.mutatorName, mutant.replacement])).toEqual([
      ['BlockStatement', '{}'],
    ]);
    expect(ignored.length).toBeGreaterThan(2);
    expect(new Set(ignored.map((mutant) => mutant.statusReason))).toEqual(new Set([IGNORE_REASON]));
  });

  it('a place inside the block keeps its own mutators, on its own code', async () => {
    // `item > 2` on line 4.
    const condition = span(4, 8, 4, 16);
    const { run } = await mutants([condition], condition);
    expect(run.map((mutant) => mutant.replacement).sort()).toEqual(
      ['false', 'item <= 2', 'item >= 2', 'true'].sort(),
    );
  });
});
