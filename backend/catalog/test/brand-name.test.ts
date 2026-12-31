import { describe, expect, it } from 'vitest';

import { brandNameKey } from '../src/brand-name.ts';

describe('when two brands are the same one (D-552 rule 4)', () => {
  it.each([
    ['the case and the spaces', 'Glow Bar', 'GLOWBAR'],
    ['the marks', "L'Avenir & Co.", 'Lavenir Co'],
    ['a trade mark sign', 'Glow™', 'glow'],
    ['a registered sign', 'Glow®', 'Glow'],
    ['an accent, however it was typed', 'Lumi\u00E8re', 'LUMIE\u0300RE'],
    ['a full-width letter', '\uFF27low 9', 'glow9'],
  ])('%s make no other brand', (_what, one, other) => {
    expect(brandNameKey(one)).toBe(brandNameKey(other));
  });

  it.each([
    ['another word', 'Glow', 'Glows'],
    ['another number', 'Studio 9', 'Studio 6'],
    // "kala" and "kila" in Devanagari: only the vowel sign is another.
    ['another vowel sign', '\u0915\u093E\u0932\u093E', '\u0915\u093F\u0932\u093E'],
  ])('%s makes another brand', (_what, one, other) => {
    expect(brandNameKey(one)).not.toBe(brandNameKey(other));
  });
});
