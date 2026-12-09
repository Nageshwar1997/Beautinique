import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { disableComments, packageDisableComments } from '../src/disables.ts';
import { KERNEL_PACKAGES } from '../src/kernel.ts';

const ROOT = resolve(import.meta.dirname, '../../..');

describe('a kernel package leaves no mutant out (RULES RT-22, D-472)', () => {
  it('RT-22: every Stryker disable comment is found, with its file and line, whatever its reason', () => {
    const text = [
      '// Stryker disable next-line StringLiteral: the message is only read by people, never matched',
      'const a = 1;',
      '/* Stryker disable next-line EqualityOperator */',
      '//Stryker  disable all',
      '// Stryker restore all',
      'const b = 2; // stryker disable is only matched with its capital S',
    ].join('\r\n');
    expect(disableComments('src/a.ts', text)).toEqual([
      {
        file: 'src/a.ts',
        line: 1,
        text: '// Stryker disable next-line StringLiteral: the message is only read by people, never matched',
      },
      { file: 'src/a.ts', line: 3, text: '/* Stryker disable next-line EqualityOperator */' },
      { file: 'src/a.ts', line: 4, text: '//Stryker  disable all' },
    ]);
  });

  it('RT-22: the kernel packages have none', () => {
    expect(packageDisableComments(ROOT, KERNEL_PACKAGES)).toEqual([]);
  });
});
