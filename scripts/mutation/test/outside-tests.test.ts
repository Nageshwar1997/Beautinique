import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { findKernelPackage, KERNEL_PACKAGES } from '../src/kernel.ts';
import { outsideTestCalls } from '../src/outside-tests.ts';
import { fixtureRepo } from './utils/fixture.ts';

const ROOT = resolve(import.meta.dirname, '../../..');

// A package's code, and helpers of its tests: some reach that code, some do not.
const SOURCE = [
  'export function make() { return 1; }',
  'export const LIMIT = 3;',
  'export class Box {}',
  'export default function build() { return 2; }',
].join('\n');

const HELPERS = [
  "import type { Box } from '../../src/make.ts';",
  "import { type Box as Kind, make } from '../../src/make.ts';",
  "import { other } from './missing.ts';",
  "import folder from '../../src';",
  'export function viaSrc() { return make(); }',
  'export function viaHelper() { return viaSrc(); }',
  'export const viaArrow = () => viaHelper();',
  'export function plain() { return 2; }',
  'export async function slow() { return make(); }',
  // Only a type of the package: no value of it.
  'export function typed(value) { return value instanceof Box || value instanceof Kind; }',
  // The name `make` here is never the package's `make`.
  'export function shadows() {',
  '  const make = 5;',
  '  const inner = (make) => 0;',
  '  const { make: renamed = 2 } = { make: 3 };',
  '  const object = { make() { return 4; } };',
  '  function make() {}',
  '  return object.make() + renamed + inner(1);',
  '}',
  'export function missing() { return other() + folder(); }',
].join('\n');

// Each line that reaches the package's code outside the tests says so at its end.
const TEST_FILE = [
  "import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';",
  "import build, { Box, LIMIT, make as create } from '../src/make.ts';",
  "import * as all from '../src/make.ts';",
  "import { missing, plain, shadows, slow, typed, viaArrow } from './utils/helpers';",
  '',
  'const flagged = create(); // 6',
  'const fine = [plain(), typed(1), shadows(), missing()];',
  'const promise = slow();',
  'const awaited = await slow(); // 9',
  'const fromDefault = build() + all.make(); // 10, twice',
  'async function serve() {',
  '  return create();',
  '}',
  'const served = serve();',
  'const fromValue = Math.max(LIMIT, 1); // 15',
  'const later = [1].map(() => create());',
  '',
  "describe.skipIf(viaArrow())('a suite', () => { // 18",
  '  const inSuite = viaArrow(); // 19',
  '  beforeAll(() => {',
  '    create(); // 21',
  '  });',
  '  afterAll(async () => {',
  '    await serve(); // 24',
  '  });',
  '  beforeEach(() => {',
  '    create();',
  '  });',
  "  it.each([new Box()])('a test %s', () => { // 29",
  '    expect(create()).toBe(1);',
  '  });',
  "  it('a test', function () {",
  '    create();',
  '  });',
  '});',
  'class Later {',
  '  field = create();',
  '}',
  'const long = Math.min( // 39',
  '  LIMIT,',
  ');',
].join('\n');

describe('the code a test file runs outside its tests (RULES RT-22, D-472)', () => {
  it('RT-22: a call that reaches the package outside the tests is found, at any depth of helpers', () => {
    const { root } = fixtureRepo({
      'packages/shared/money/src/make.ts': SOURCE,
      'packages/shared/money/test/utils/helpers.ts': HELPERS,
      'packages/shared/money/test/a.test.ts': TEST_FILE,
      'packages/shared/money/test/clean.test.ts': "it('x', () => { create(); });",
    });
    const money = findKernelPackage('shared-money');
    if (money === undefined) throw new Error('The list has shared-money.');

    const file = 'packages/shared/money/test/a.test.ts';
    expect(outsideTestCalls(root, KERNEL_PACKAGES)).toEqual([
      { file, line: 6, text: 'create()' },
      { file, line: 9, text: 'slow()' },
      { file, line: 10, text: 'build()' },
      { file, line: 10, text: 'all.make()' },
      { file, line: 15, text: 'Math.max(LIMIT, 1)' },
      { file, line: 18, text: 'viaArrow()' },
      { file, line: 19, text: 'viaArrow()' },
      { file, line: 21, text: 'create()' },
      { file, line: 24, text: 'serve()' },
      { file, line: 29, text: 'new Box()' },
      { file, line: 39, text: 'Math.min( // 39' },
    ]);
    expect(outsideTestCalls(root, [money])).toHaveLength(11);
  });

  // It parses every test file of the kernel packages and their helpers: a second or two alone, and
  // more than a unit test's 5 seconds with the tests of every package at once.
  it('RT-22: the test files of the kernel packages run none of their own code outside their tests', () => {
    expect(outsideTestCalls(ROOT, KERNEL_PACKAGES)).toEqual([]);
  }, 30_000);
});
