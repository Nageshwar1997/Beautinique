import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { KERNEL_PACKAGES } from '../src/kernel.ts';
import { packageReasonProblems, reasonProblems } from '../src/reasons.ts';

const ROOT = resolve(import.meta.dirname, '../../..');

describe('a Stryker disable comment has its reason (RULES RT-22, D-472)', () => {
  it('RT-22: a comment with a reason after the colon is fine; restore needs none', () => {
    const text = [
      '// Stryker disable next-line StringLiteral: the message is only read by people, never matched',
      'const a = 1;',
      '/* Stryker disable next-line EqualityOperator: the loop ends at the same index either way */',
      '// Stryker disable all: a generated table, checked whole by its own test',
      '// Stryker restore all',
    ].join('\n');
    expect(reasonProblems('src/a.ts', text)).toEqual([]);
  });

  it('RT-22: no colon, an empty reason or a too short one is a problem, with its file and line', () => {
    const text = [
      '// Stryker disable next-line StringLiteral',
      '// Stryker disable all:',
      '/* Stryker disable next-line ConditionalExpression: ok */',
      'const b = 2; // stryker disable is only matched with its capital S',
    ].join('\n');
    expect(reasonProblems('src/b.ts', text)).toEqual([
      { file: 'src/b.ts', line: 1, text: '// Stryker disable next-line StringLiteral' },
      { file: 'src/b.ts', line: 2, text: '// Stryker disable all:' },
      {
        file: 'src/b.ts',
        line: 3,
        text: '/* Stryker disable next-line ConditionalExpression: ok */',
      },
    ]);
  });

  it('RT-22: every comment in the kernel packages has its reason', () => {
    expect(packageReasonProblems(ROOT, KERNEL_PACKAGES)).toEqual([]);
  });
});
