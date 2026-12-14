import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { FONT_SPECS } from '../src/build/font-specs.ts';
import { FONT_CREDITS } from '../src/index.ts';

const SOURCE = join(import.meta.dirname, '..', 'fonts', 'source');

describe('the font credits (DS-6.15, D-436)', () => {
  it('has one credit for every font the build serves, and no other', () => {
    expect(FONT_CREDITS.map((credit) => credit.family).sort()).toEqual(
      FONT_SPECS.map((spec) => spec.family).sort(),
    );
  });

  it.each(FONT_SPECS)('$family: the copyright is the first line of its OFL.txt', async (spec) => {
    const license = await readFile(join(SOURCE, spec.slug, 'OFL.txt'), 'utf8');
    const credit = FONT_CREDITS.find((item) => item.family === spec.family);
    expect(credit?.copyright).toBe(license.split(/\r?\n/)[0]);
    expect(license).toContain('SIL Open Font License, Version 1.1');
    // A Reserved Font Name would forbid the cut-down font from keeping its name.
    expect(license).not.toMatch(/with Reserved Font Name/i);
  });
});
