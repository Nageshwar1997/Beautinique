import { describe, expect, it } from 'vitest';

import {
  CONTRAST_PAIRS,
  checkTheme,
  contrastRatio,
  minimumRatio,
  relativeLuminance,
} from '../src/tokens/contrast.ts';
import { rgbOf } from '../src/tokens/palette.ts';
import { SEMANTIC_TOKENS, THEMES, THEME_NAMES } from '../src/tokens/themes.ts';

const ratio = (a: Parameters<typeof rgbOf>[0], b: Parameters<typeof rgbOf>[0]) =>
  Number(contrastRatio(rgbOf(a), rgbOf(b)).toFixed(2));

describe('the WCAG formulas', () => {
  it('give black and white 21:1 and a color against itself 1:1', () => {
    expect(relativeLuminance([0, 0, 0])).toBe(0);
    expect(relativeLuminance([255, 255, 255])).toBe(1);
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBe(21);
    expect(contrastRatio([214, 51, 108], [214, 51, 108])).toBe(1);
  });

  it('do not depend on which color is first', () => {
    expect(contrastRatio(rgbOf('rose-600'), rgbOf('white'))).toBe(
      contrastRatio(rgbOf('white'), rgbOf('rose-600')),
    );
  });

  it('match the ratios written in DESIGN.md', () => {
    expect(ratio('neutral-950', 'neutral-50')).toBe(16.91); // DS-2.3 foreground on background
    expect(ratio('white', 'rose-600')).toBe(4.62); // brand button text
    expect(ratio('neutral-600', 'white')).toBe(4.28); // border-strong on surface
    expect(ratio('neutral-950', 'rose-400')).toBe(7.15); // DS-3.2 brand
    expect(ratio('neutral-400', 'neutral-900')).toBe(4.9); // DS-3.2 foreground-subtle
  });
});

describe('the contrast check (DS-2.10, AC-FRONTEND-KIT-2)', () => {
  it.each(THEME_NAMES)('every pair of %s reaches its minimum', (theme) => {
    const failures = checkTheme(theme)
      .filter((result) => result.ratio < result.minimum)
      .map(
        (result) =>
          `${result.foreground} on ${result.background}: ${result.ratio.toFixed(2)} < ${String(result.minimum)}`,
      );
    expect(failures).toEqual([]);
  });

  it('asks 7:1 of text only in high contrast, 3:1 of UI parts everywhere', () => {
    expect(minimumRatio('text', 'light')).toBe(4.5);
    expect(minimumRatio('text', 'dark')).toBe(4.5);
    expect(minimumRatio('text', 'light-contrast')).toBe(7);
    expect(minimumRatio('text', 'dark-contrast')).toBe(7);
    expect(minimumRatio('ui', 'dark-contrast')).toBe(3);
  });

  it('skips only the pair the docs forbid (subtle text on surface-muted in dark)', () => {
    const skipped = (theme: (typeof THEME_NAMES)[number]) =>
      CONTRAST_PAIRS.length - checkTheme(theme).length;
    expect(skipped('dark')).toBe(1);
    expect(skipped('light')).toBe(0);
    expect(skipped('dark-contrast')).toBe(0);
    expect(
      checkTheme('dark').some(
        (r) => r.foreground === 'foreground-subtle' && r.background === 'surface-muted',
      ),
    ).toBe(false);
  });

  it('checks every text and filled token at least once', () => {
    const checked = new Set(CONTRAST_PAIRS.flatMap((pair) => [pair.foreground, pair.background]));
    const unchecked = SEMANTIC_TOKENS.filter((token) => !checked.has(token));
    // `border` only draws decoration (DS-2.3), the overlay only dims the page behind a dialog
    // (DS-2.12), and shadow-color only feeds the shadows.
    expect(unchecked).toEqual(['border', 'overlay', 'shadow-color']);
  });

  const FILLS = [
    'brand',
    'secondary',
    'accent',
    'success',
    'warning',
    'error',
    'info',
    'neutral',
  ] as const;

  it.each(THEME_NAMES)('every hover of %s moves away from its text (DS-2.5, DS-3.3)', (theme) => {
    const values = THEMES[theme];
    for (const fill of FILLS) {
      const text = rgbOf(values[`${fill}-foreground`]);
      const label = `${theme} ${fill}`;
      expect(values[`${fill}-hover`], label).not.toBe(values[fill]);
      expect(contrastRatio(text, rgbOf(values[`${fill}-hover`])), label).toBeGreaterThan(
        contrastRatio(text, rgbOf(values[fill])),
      );
    }
  });
});
