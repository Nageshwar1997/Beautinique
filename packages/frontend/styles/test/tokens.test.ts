import { describe, expect, it } from 'vitest';

import * as styles from '../src/index.ts';
import {
  DURATIONS,
  EASINGS,
  MOTION_PRESETS,
  REDUCED_MOTION,
  cssEasing,
  motionPreset,
} from '../src/tokens/motion.ts';
import {
  EXTRA_COLORS,
  HUES,
  PALETTE,
  STEPS,
  rgbOf,
  type PaletteName,
} from '../src/tokens/palette.ts';
import { BREAKPOINTS, CONTAINERS, LAYERS, TEXT_SIZES } from '../src/tokens/scales.ts';
import {
  CONTRAST_OVERRIDES,
  SEMANTIC_TOKENS,
  THEMES,
  THEME_NAMES,
  completeTheme,
} from '../src/tokens/themes.ts';

describe('the palette (DS-2.2)', () => {
  it('has 11 steps of every hue, plus white, black and the chart hues', () => {
    expect(PALETTE.size).toBe(HUES.length * STEPS.length + Object.keys(EXTRA_COLORS).length);
    expect(rgbOf('rose-600')).toEqual([214, 51, 108]);
    expect(rgbOf('neutral-950')).toEqual([28, 22, 25]);
    expect(rgbOf('violet-400')).toEqual([175, 151, 255]);
  });

  it('keeps every channel in 0 to 255', () => {
    for (const rgb of PALETTE.values()) {
      for (const value of rgb)
        expect(value >= 0 && value <= 255 && Number.isInteger(value)).toBe(true);
    }
  });

  it('refuses a name it does not have', () => {
    expect(() => rgbOf('rose-1000' as PaletteName)).toThrow('Unknown palette color "rose-1000".');
  });
});

describe('the themes (DS-2.3, DS-3.2, DS-3.6)', () => {
  it('give every token a palette color in all four themes', () => {
    for (const theme of THEME_NAMES) {
      for (const token of SEMANTIC_TOKENS)
        expect(PALETTE.has(THEMES[theme][token]), `${theme} ${token}`).toBe(true);
    }
  });

  it('refuse a base theme with a token left out', () => {
    expect(() => completeTheme('broken', { background: 'white' })).toThrow(
      /Theme "broken" has no value for surface, /,
    );
  });

  it('high contrast changes only its overrides, and border becomes border-strong', () => {
    for (const base of ['light', 'dark'] as const) {
      const high = THEMES[`${base}-contrast`];
      const changed = SEMANTIC_TOKENS.filter((token) => high[token] !== THEMES[base][token]);
      expect(changed.sort()).toEqual(Object.keys(CONTRAST_OVERRIDES[base]).sort());
      expect(high.border).toBe(high['border-strong']);
    }
  });

  it('hover is darker in light and lighter in dark (DS-2.5, DS-3.3)', () => {
    expect(THEMES.light['brand-hover']).toBe('rose-700');
    expect(THEMES.dark['brand-hover']).toBe('rose-300');
  });
});

describe('the scales (DS-4, DS-5, D-473, D-474)', () => {
  it('has the breakpoints up to 3xl at 1920 px and the page widths', () => {
    expect(Object.values(BREAKPOINTS)).toEqual([450, 640, 768, 1024, 1280, 1536, 1920]);
    expect([CONTAINERS['dialog-sm'], CONTAINERS.dialog, CONTAINERS['dialog-lg']]).toEqual([
      384, 512, 720,
    ]);
    expect(CONTAINERS.page).toBe(1440);
    expect(CONTAINERS.max).toBe(1920);
  });

  it('keeps the layers in their DS-4.10 order', () => {
    const values = Object.values(LAYERS);
    expect(values).toEqual([...values].sort((a, b) => a - b));
  });

  it('adds fluid display sizes only above 4xl', () => {
    const fluid = Object.entries(TEXT_SIZES)
      .filter(([, size]) => 'min' in size)
      .map(([name]) => name);
    expect(fluid).toEqual(['5xl', '6xl', '7xl']);
  });
});

describe('the motion presets (DS-4.11, D-473)', () => {
  it('take their times and curves from the tokens', () => {
    expect(MOTION_PRESETS.customer.enter).toEqual({
      type: 'tween',
      duration: 0.32,
      ease: EASINGS.enter,
    });
    expect(MOTION_PRESETS.partner.exit).toEqual({
      type: 'tween',
      duration: 0.12,
      ease: EASINGS.exit,
    });
    expect(DURATIONS).toEqual({ fast: 120, base: 200, slow: 320 });
  });

  it('move the Customer app the most and the staff family the least', () => {
    const { customer, partner, staff } = MOTION_PRESETS;
    expect(customer.rise).toBeGreaterThan(partner.rise);
    expect(partner.rise).toBeGreaterThan(staff.rise);
    expect([customer.reveal, partner.reveal, staff.reveal]).toEqual([true, false, false]);
  });

  it('never bounce or pass 200 ms in the staff family', () => {
    for (const key of ['enter', 'exit', 'layout', 'sheet', 'pop'] as const) {
      const transition = MOTION_PRESETS.staff[key];
      expect(transition.type).toBe('tween');
      if (transition.type === 'tween') expect(transition.duration).toBeLessThanOrEqual(0.2);
    }
  });

  it('give everything zero for reduced motion (DS-4.12)', () => {
    expect(motionPreset('customer', true)).toBe(REDUCED_MOTION);
    expect(motionPreset('customer', false)).toBe(MOTION_PRESETS.customer);
    expect(REDUCED_MOTION.rise).toBe(0);
    expect(REDUCED_MOTION.stagger).toBe(0);
    for (const key of ['enter', 'exit', 'layout', 'sheet', 'pop'] as const) {
      expect(REDUCED_MOTION[key]).toMatchObject({ duration: 0 });
    }
  });

  it('write an easing as CSS', () => {
    expect(cssEasing(EASINGS.standard)).toBe('cubic-bezier(0.2, 0, 0, 1)');
  });
});

describe('the package entry', () => {
  it('exports the tokens, the presets and the contrast check, and no build code', () => {
    for (const name of [
      'THEMES',
      'PALETTE',
      'MOTION_PRESETS',
      'BREAKPOINTS',
      'LAYERS',
      'checkTheme',
    ]) {
      expect(name in styles, name).toBe(true);
    }
    expect('buildThemeCss' in styles).toBe(false);
    expect('buildFonts' in styles).toBe(false);
  });
});
