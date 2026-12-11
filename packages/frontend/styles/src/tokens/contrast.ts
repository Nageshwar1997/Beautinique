// The contrast check of every theme (docs/DESIGN.md DS-2.10): the WCAG 2.2 ratio of each pair that
// appears together on screen. A new token comes with its pairs here.
import { rgbOf, type Rgb } from './palette.ts';
import { THEMES, type SemanticToken, type ThemeName, type Tone } from './themes.ts';

/** text: reading text (4.5:1, 7:1 in high contrast); ui: borders, rings, shapes (3:1). */
export type PairKind = 'text' | 'ui';

export interface ContrastPair {
  foreground: SemanticToken;
  background: SemanticToken;
  kind: PairKind;
  /** Themes where the docs forbid this pair, so it is not checked there. */
  except?: readonly ThemeName[];
}

export const MIN_RATIO: Readonly<Record<PairKind, number>> = { text: 4.5, ui: 3 };
export const MIN_TEXT_RATIO_HIGH_CONTRAST = 7;

// WCAG 2.2 relative luminance of an sRGB color.
function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance([red, green, blue]: Rgb): number {
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

/** The WCAG contrast ratio of two colors, 1 to 21. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (light + 0.05) / (dark + 0.05);
}

const TONES: readonly Tone[] = ['success', 'warning', 'error', 'info'];
const PAGES: readonly SemanticToken[] = ['background', 'surface', 'surface-muted'];

function text(
  foreground: SemanticToken,
  backgrounds: readonly SemanticToken[],
  except?: readonly ThemeName[],
): ContrastPair[] {
  return backgrounds.map((background) => ({
    foreground,
    background,
    kind: 'text',
    ...(except ? { except } : {}),
  }));
}

function ui(foreground: SemanticToken, backgrounds: readonly SemanticToken[]): ContrastPair[] {
  return backgrounds.map((background) => ({ foreground, background, kind: 'ui' }));
}

export const CONTRAST_PAIRS: readonly ContrastPair[] = [
  ...text('foreground', PAGES),
  ...text('foreground-muted', PAGES),
  ...text('foreground-subtle', ['background', 'surface']),
  // DS-3.2: the dark theme never puts subtle text on surface-muted (3.66:1).
  ...text('foreground-subtle', ['surface-muted'], ['dark']),
  ...text('foreground-inverse', ['surface-inverse']),
  ...text('brand-foreground', ['brand', 'brand-hover']),
  ...text('brand-subtle-foreground', ['brand-subtle']),
  ...text('brand-text', ['background', 'surface']),
  ...text('brand-text-inverse', ['surface-inverse']),
  ...text('secondary-foreground', ['secondary', 'secondary-hover']),
  ...text('secondary-subtle-foreground', ['secondary-subtle']),
  ...text('accent-foreground', ['accent', 'accent-hover']),
  ...text('accent-subtle-foreground', ['accent-subtle']),
  ...TONES.flatMap((tone) => [
    ...text(`${tone}-foreground`, [tone, `${tone}-hover`]),
    ...text(`${tone}-subtle-foreground`, [`${tone}-subtle`]),
  ]),
  ...text('neutral-foreground', ['neutral', 'neutral-hover']),
  ...text('neutral-subtle-foreground', ['neutral-subtle']),
  // DS-2.11: text on both stops of the gradient, and gradient text on the page.
  ...text('gradient-foreground', ['gradient-from', 'gradient-to']),
  ...text('gradient-text-from', ['background', 'surface']),
  ...text('gradient-text-to', ['background', 'surface']),
  // The inline error message under a field (DS-2.4).
  ...text('error', ['background', 'surface']),
  ...text('price-discount', ['background', 'surface']),
  // A tone's icon on its pale box (toast, Alert); warning's icon takes its subtle foreground,
  // checked above as text.
  ...TONES.filter((tone) => tone !== 'warning').flatMap((tone) => ui(tone, [`${tone}-subtle`])),
  ...ui('border-strong', ['background', 'surface']),
  ...ui('focus-ring', ['background', 'surface']),
  ...ui('focus-ring-inverse', ['surface-inverse']),
  ...ui('rating', ['surface']),
  ...ui('chart-1', ['surface']),
  ...ui('chart-2', ['surface']),
  ...ui('chart-3', ['surface']),
  ...ui('chart-4', ['surface']),
  ...ui('chart-5', ['surface']),
  ...ui('chart-6', ['surface']),
];

export interface ContrastResult extends ContrastPair {
  theme: ThemeName;
  ratio: number;
  minimum: number;
}

export function minimumRatio(kind: PairKind, theme: ThemeName): number {
  return kind === 'text' && theme.endsWith('-contrast')
    ? MIN_TEXT_RATIO_HIGH_CONTRAST
    : MIN_RATIO[kind];
}

/** Every checked pair of a theme with its ratio and the ratio it needs. */
export function checkTheme(theme: ThemeName): ContrastResult[] {
  const values = THEMES[theme];
  return CONTRAST_PAIRS.filter((pair) => !pair.except?.includes(theme)).map((pair) => ({
    ...pair,
    theme,
    ratio: contrastRatio(rgbOf(values[pair.foreground]), rgbOf(values[pair.background])),
    minimum: minimumRatio(pair.kind, theme),
  }));
}
