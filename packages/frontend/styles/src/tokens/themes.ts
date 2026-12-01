// The semantic color tokens of every theme (docs/DESIGN.md DS-2.3, DS-3.2, DS-3.6). Components use
// only these; the build turns them into CSS variables and Tailwind colors.
import type { PaletteName } from './palette.ts';

const TONES = ['success', 'warning', 'error', 'info'] as const;
export type Tone = (typeof TONES)[number];

export const SEMANTIC_TOKENS = [
  'background',
  'surface',
  'surface-muted',
  'surface-inverse',
  'foreground',
  'foreground-muted',
  'foreground-subtle',
  'foreground-inverse',
  'border',
  'border-strong',
  'brand',
  'brand-hover',
  'brand-foreground',
  'brand-subtle',
  'brand-subtle-foreground',
  'brand-text',
  'brand-text-inverse',
  'secondary',
  'secondary-hover',
  'secondary-foreground',
  'secondary-subtle',
  'secondary-subtle-foreground',
  'accent',
  'accent-hover',
  'accent-foreground',
  'accent-subtle',
  'accent-subtle-foreground',
  ...TONES.flatMap(
    (tone) =>
      [
        tone,
        `${tone}-hover`,
        `${tone}-foreground`,
        `${tone}-subtle`,
        `${tone}-subtle-foreground`,
      ] as const,
  ),
  // The neutral tone: a badge or button with no status meaning (for example "Draft").
  'neutral',
  'neutral-hover',
  'neutral-foreground',
  'neutral-subtle',
  'neutral-subtle-foreground',
  // The brand gradient (DS-2.11): a fill with its text, and large display text.
  'gradient-from',
  'gradient-to',
  'gradient-foreground',
  'gradient-text-from',
  'gradient-text-to',
  // The backdrop behind a dialog or sheet, always with an alpha (DS-2.12).
  'overlay',
  'price-discount',
  'rating',
  'focus-ring',
  'focus-ring-inverse',
  'chart-1',
  'chart-2',
  'chart-3',
  'chart-4',
  'chart-5',
  'chart-6',
  'shadow-color',
] as const;
export type SemanticToken = (typeof SEMANTIC_TOKENS)[number];

/**
 * Tokens that only feed other values (the shadows and the brand gradient utilities), never a
 * Tailwind color: `bg-gradient-from` alone would be a half of the gradient.
 */
export const NON_COLOR_TOKENS: ReadonlySet<SemanticToken> = new Set([
  'shadow-color',
  'gradient-from',
  'gradient-to',
  'gradient-foreground',
  'gradient-text-from',
  'gradient-text-to',
]);

export type ThemeValues = Readonly<Record<SemanticToken, PaletteName>>;

export const THEME_NAMES = ['light', 'dark', 'light-contrast', 'dark-contrast'] as const;
export type ThemeName = (typeof THEME_NAMES)[number];

type PartialTheme = Partial<Record<SemanticToken, PaletteName>>;

function tones(
  filled: (tone: Tone) => PaletteName,
  hover: (tone: Tone) => PaletteName,
  foreground: (tone: Tone) => PaletteName,
  subtle: (tone: Tone) => PaletteName,
  subtleForeground: (tone: Tone) => PaletteName,
): PartialTheme {
  const values: PartialTheme = {};
  for (const tone of TONES) {
    values[tone] = filled(tone);
    values[`${tone}-hover`] = hover(tone);
    values[`${tone}-foreground`] = foreground(tone);
    values[`${tone}-subtle`] = subtle(tone);
    values[`${tone}-subtle-foreground`] = subtleForeground(tone);
  }
  return values;
}

/** A base theme names every token: a missing one fails at import, not as a blank color later. */
export function completeTheme(name: string, values: PartialTheme): ThemeValues {
  const missing = SEMANTIC_TOKENS.filter((token) => values[token] === undefined);
  if (missing.length > 0) {
    throw new Error(`Theme "${name}" has no value for ${missing.join(', ')}.`);
  }
  return values as ThemeValues;
}

const LIGHT_FILLED: Readonly<Record<Tone, PaletteName>> = {
  success: 'success-700',
  warning: 'warning-500',
  error: 'error-600',
  info: 'info-600',
};

// Warning carries dark text, so its hover goes lighter (DS-2.5).
const LIGHT_HOVER: Readonly<Record<Tone, PaletteName>> = {
  success: 'success-800',
  warning: 'warning-400',
  error: 'error-700',
  info: 'info-700',
};

// DS-2.3. Hover moves away from the text (DS-2.5): darker under white text, lighter under dark.
const LIGHT = completeTheme('light', {
  background: 'neutral-50',
  surface: 'white',
  'surface-muted': 'neutral-100',
  'surface-inverse': 'neutral-950',
  foreground: 'neutral-950',
  'foreground-muted': 'neutral-800',
  'foreground-subtle': 'neutral-700',
  'foreground-inverse': 'neutral-50',
  border: 'neutral-200',
  'border-strong': 'neutral-600',
  brand: 'rose-600',
  'brand-hover': 'rose-700',
  'brand-foreground': 'white',
  'brand-subtle': 'rose-50',
  'brand-subtle-foreground': 'rose-800',
  'brand-text': 'rose-700',
  'brand-text-inverse': 'rose-300',
  secondary: 'plum-800',
  'secondary-hover': 'plum-900',
  'secondary-foreground': 'white',
  'secondary-subtle': 'plum-50',
  'secondary-subtle-foreground': 'plum-800',
  accent: 'gold-500',
  'accent-hover': 'gold-400',
  'accent-foreground': 'neutral-950',
  'accent-subtle': 'gold-50',
  'accent-subtle-foreground': 'gold-800',
  ...tones(
    (tone) => LIGHT_FILLED[tone],
    (tone) => LIGHT_HOVER[tone],
    (tone) => (tone === 'warning' ? 'neutral-950' : 'white'),
    (tone) => `${tone}-50`,
    (tone) => `${tone}-800`,
  ),
  neutral: 'neutral-700',
  'neutral-hover': 'neutral-800',
  'neutral-foreground': 'white',
  'neutral-subtle': 'neutral-100',
  'neutral-subtle-foreground': 'neutral-800',
  'gradient-from': 'rose-600',
  'gradient-to': 'plum-800',
  'gradient-foreground': 'white',
  'gradient-text-from': 'rose-700',
  'gradient-text-to': 'plum-700',
  overlay: 'neutral-950',
  'price-discount': 'success-700',
  rating: 'gold-500',
  'focus-ring': 'rose-600',
  'focus-ring-inverse': 'rose-400',
  'chart-1': 'rose-600',
  'chart-2': 'info-600',
  'chart-3': 'teal-600',
  'chart-4': 'gold-600',
  'chart-5': 'violet-600',
  'chart-6': 'success-700',
  'shadow-color': 'neutral-950',
});

// DS-3.2. Hover is one step lighter in dark (DS-3.3).
const DARK = completeTheme('dark', {
  background: 'neutral-950',
  surface: 'neutral-900',
  'surface-muted': 'neutral-800',
  'surface-inverse': 'neutral-50',
  foreground: 'neutral-50',
  'foreground-muted': 'neutral-300',
  'foreground-subtle': 'neutral-400',
  'foreground-inverse': 'neutral-950',
  border: 'neutral-800',
  'border-strong': 'neutral-500',
  brand: 'rose-400',
  'brand-hover': 'rose-300',
  'brand-foreground': 'neutral-950',
  'brand-subtle': 'rose-950',
  'brand-subtle-foreground': 'rose-200',
  'brand-text': 'rose-300',
  'brand-text-inverse': 'rose-700',
  secondary: 'plum-300',
  'secondary-hover': 'plum-200',
  'secondary-foreground': 'neutral-950',
  'secondary-subtle': 'plum-950',
  'secondary-subtle-foreground': 'plum-200',
  accent: 'gold-400',
  'accent-hover': 'gold-300',
  'accent-foreground': 'neutral-950',
  'accent-subtle': 'gold-950',
  'accent-subtle-foreground': 'gold-200',
  ...tones(
    (tone) => `${tone}-400`,
    (tone) => `${tone}-300`,
    () => 'neutral-950',
    (tone) => `${tone}-950`,
    (tone) => `${tone}-200`,
  ),
  neutral: 'neutral-300',
  'neutral-hover': 'neutral-200',
  'neutral-foreground': 'neutral-950',
  'neutral-subtle': 'neutral-800',
  'neutral-subtle-foreground': 'neutral-200',
  // The gradient keeps its light stops (white text on both); its display text goes light.
  'gradient-from': 'rose-600',
  'gradient-to': 'plum-800',
  'gradient-foreground': 'white',
  'gradient-text-from': 'rose-300',
  'gradient-text-to': 'plum-200',
  overlay: 'black',
  'price-discount': 'success-300',
  rating: 'gold-400',
  'focus-ring': 'rose-400',
  'focus-ring-inverse': 'rose-700',
  'chart-1': 'rose-400',
  'chart-2': 'info-400',
  'chart-3': 'teal-400',
  'chart-4': 'gold-400',
  'chart-5': 'violet-400',
  'chart-6': 'success-400',
  'shadow-color': 'black',
});

// DS-3.6: every text pair at least 7:1, and `border` takes `border-strong`. The pairs the docs do
// not name were picked with the contrast test (DS-2.10).
const LIGHT_CONTRAST: Partial<ThemeValues> = {
  'foreground-subtle': 'neutral-800',
  border: 'neutral-600',
  brand: 'rose-800',
  'brand-hover': 'rose-900',
  'brand-text': 'rose-800',
  'secondary-hover': 'plum-950',
  accent: 'gold-300',
  'accent-hover': 'gold-200',
  success: 'success-800',
  'success-hover': 'success-900',
  warning: 'warning-400',
  'warning-hover': 'warning-300',
  error: 'error-800',
  'error-hover': 'error-900',
  info: 'info-800',
  'info-hover': 'info-900',
  neutral: 'neutral-800',
  'neutral-hover': 'neutral-900',
  'gradient-from': 'rose-800',
  'gradient-text-from': 'rose-800',
  'gradient-text-to': 'plum-800',
  'price-discount': 'success-800',
  'focus-ring': 'rose-800',
};

// DS-3.6 names neutral-200 and the 300 steps; the test showed neutral-200 on surface-muted at
// 6.63:1 and error-300 as an inline message on surface at 6.25:1, so those two go one step lighter.
const DARK_CONTRAST: Partial<ThemeValues> = {
  'foreground-muted': 'neutral-100',
  'foreground-subtle': 'neutral-100',
  border: 'neutral-500',
  'brand-text': 'rose-200',
  'brand-text-inverse': 'rose-800',
  accent: 'gold-300',
  'accent-hover': 'gold-200',
  success: 'success-300',
  'success-hover': 'success-200',
  warning: 'warning-300',
  'warning-hover': 'warning-200',
  error: 'error-200',
  'error-hover': 'error-100',
  info: 'info-300',
  'info-hover': 'info-200',
  'neutral-subtle-foreground': 'neutral-100',
  'gradient-from': 'rose-800',
  'gradient-text-from': 'rose-200',
  'price-discount': 'success-200',
  'focus-ring': 'rose-300',
  'focus-ring-inverse': 'rose-800',
};

export const THEMES: Readonly<Record<ThemeName, ThemeValues>> = {
  light: LIGHT,
  dark: DARK,
  'light-contrast': { ...LIGHT, ...LIGHT_CONTRAST },
  'dark-contrast': { ...DARK, ...DARK_CONTRAST },
};

/** Only the tokens a high contrast theme changes from its base, for the CSS. */
export const CONTRAST_OVERRIDES: Readonly<Record<'light' | 'dark', Partial<ThemeValues>>> = {
  light: LIGHT_CONTRAST,
  dark: DARK_CONTRAST,
};
