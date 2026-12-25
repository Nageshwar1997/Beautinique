// Turns the tokens into dist/theme.css, the CSS behind tailwind.css (docs/tasks/03-frontend-kit/TASK.md
// §3.1). Build-time only: the package's entry never imports this file.
import { EASINGS, DURATIONS, cssEasing } from '../tokens/motion.ts';
import { PALETTE, type Rgb } from '../tokens/palette.ts';
import {
  BREAKPOINTS,
  CONTAINERS,
  FOCUS_RING_WIDTH,
  FONT_FAMILIES,
  FONT_WEIGHTS,
  GUTTER,
  LAYERS,
  RADII,
  SECTION_SPACE,
  SHADOWS,
  TEXT_SIZES,
  type TextSize,
} from '../tokens/scales.ts';
import {
  CONTRAST_OVERRIDES,
  NON_COLOR_TOKENS,
  SEMANTIC_TOKENS,
  THEMES,
  type ThemeValues,
} from '../tokens/themes.ts';
import { FONT_SPECS, fontPath, unicodeRange } from './font-specs.ts';

const ROOT_PX = 16;

/** px to rem, at most 4 decimals: 450 -> `28.125rem`. */
export function rem(px: number): string {
  return `${String(Number((px / ROOT_PX).toFixed(4)))}rem`;
}

const channels = ([red, green, blue]: Rgb) => `${String(red)} ${String(green)} ${String(blue)}`;

function block(selector: string, lines: readonly string[], indent = ''): string {
  const body = lines.map((line) => (line === '' ? '' : `${indent}  ${line}`)).join('\n');
  return `${indent}${selector} {\n${body}\n${indent}}`;
}

function inMedia(media: string | null, css: string): string {
  if (media === null) return css;
  const inner = css
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');
  return `@media ${media} {\n${inner}\n}`;
}

function fontFaces(): string[] {
  return FONT_SPECS.map((spec) =>
    block('@font-face', [
      `font-family: '${spec.family}';`,
      'font-style: normal;',
      `font-weight: ${String(spec.weight[0])} ${String(spec.weight[1])};`,
      'font-display: swap;',
      `src: url('./${fontPath(spec)}') format('woff2');`,
      `unicode-range: ${unicodeRange()};`,
    ]),
  );
}

// A fluid display size: `min` on a 350 px phone, growing with the viewport to `size` (D-474).
function fontSize({ size, min }: TextSize): string {
  if (min === undefined) return rem(size);
  const from = 350;
  const to = BREAKPOINTS.lg;
  const slope = (size - min) / (to - from);
  const intercept = min - slope * from;
  const preferred = `${rem(intercept)} + ${String(Number((slope * 100).toFixed(4)))}vw`;
  return `clamp(${rem(min)}, ${preferred}, ${rem(size)})`;
}

function lineHeight({ size, lineHeight: height, min }: TextSize): string {
  // A fluid size keeps its ratio; a fixed one keeps its exact px (DS-4.2).
  return min === undefined ? rem(height) : String(Number((height / size).toFixed(4)));
}

function shadow(layers: readonly (readonly [number, number, number, number])[]): string {
  return layers
    .map(
      ([y, blur, spread, alpha]) =>
        `0 ${y === 0 ? '0' : `${String(y)}px`} ${String(blur)}px ${spread === 0 ? '0' : `${String(spread)}px`} rgb(var(--shadow-color-rgb) / ${String(alpha)})`,
    )
    .join(', ');
}

// The theme of Tailwind: its defaults that carry colors or sizes are removed (DS-2.1), then ours.
function theme(): string {
  const resets = [
    'color',
    'shadow',
    'inset-shadow',
    'drop-shadow',
    'text-shadow',
    'font',
    'font-weight',
    'text',
    'radius',
    'breakpoint',
    'container',
    'ease',
    'animate',
  ].map((namespace) => `--${namespace}-*: initial;`);

  const lines = [
    ...resets,
    ...Object.entries(FONT_FAMILIES).map(([name, value]) => `--font-${name}: ${value};`),
    ...Object.entries(FONT_WEIGHTS).map(
      ([name, value]) => `--font-weight-${name}: ${String(value)};`,
    ),
    ...Object.entries(TEXT_SIZES).flatMap(([name, size]) => [
      `--text-${name}: ${fontSize(size)};`,
      `--text-${name}--line-height: ${lineHeight(size)};`,
    ]),
    ...Object.entries(RADII).map(([name, px]) => `--radius-${name}: ${rem(px)};`),
    ...Object.entries(BREAKPOINTS).map(([name, px]) => `--breakpoint-${name}: ${rem(px)};`),
    ...Object.entries(CONTAINERS).map(([name, px]) => `--container-${name}: ${rem(px)};`),
    ...Object.entries(LAYERS).map(([name, value]) => `--z-index-${name}: ${String(value)};`),
    ...Object.entries(EASINGS).map(([name, value]) => `--ease-${name}: ${cssEasing(value)};`),
    ...Object.entries(DURATIONS).map(
      ([name, ms]) => `--transition-duration-${name}: ${String(ms)}ms;`,
    ),
    `--default-transition-duration: ${String(DURATIONS.base)}ms;`,
    `--default-transition-timing-function: ${cssEasing(EASINGS.standard)};`,
    '--animate-spin: spin 1s linear infinite;',
    // The skeleton's shimmer; it stops with reduced motion (DS-4.12).
    '--animate-shimmer: shimmer 1.6s linear infinite;',
    '',
    '@keyframes spin {',
    '  to {',
    '    transform: rotate(360deg);',
    '  }',
    '}',
    '@keyframes shimmer {',
    '  from {',
    '    background-position: 200% 0;',
    '  }',
    '  to {',
    '    background-position: -200% 0;',
    '  }',
    '}',
  ];
  return block('@theme', lines);
}

// Colors and shadows read the theme's variables at use, so a theme switch needs no new classes.
function themeInline(): string {
  const colors = SEMANTIC_TOKENS.filter((token) => !NON_COLOR_TOKENS.has(token)).map(
    (token) => `--color-${token}: rgb(var(--${token}-rgb));`,
  );
  const shadows = Object.entries(SHADOWS).map(
    ([name, layers]) => `--shadow-${name}: ${shadow(layers)};`,
  );
  return block('@theme inline', [
    ...colors,
    ...shadows,
    '--shadow-focus: 0 0 0 3px rgb(var(--focus-ring-rgb) / 0.45);',
    // DS-4.9: the light top edge of a filled button, so it reads as raised.
    '--inset-shadow-highlight: inset 0 1px 0 0 rgb(var(--white-rgb) / 0.22);',
  ]);
}

function themeVariables(values: Partial<ThemeValues>): string[] {
  return Object.entries(values).map(([token, name]) => `--${token}-rgb: var(--${name}-rgb);`);
}

function paletteVariables(): string[] {
  return [...PALETTE].map(([name, rgb]) => `--${name}-rgb: ${channels(rgb)};`);
}

interface Rule {
  media: string | null;
  selector: string;
}

const LIGHT_HIGH_CONTRAST: readonly Rule[] = [
  { media: null, selector: ":root[data-theme='light'][data-contrast='more']" },
  { media: '(prefers-contrast: more)', selector: ":root[data-theme='light']" },
  {
    media: '(prefers-color-scheme: light)',
    selector: ":root:not([data-theme])[data-contrast='more']",
  },
  {
    media: '(prefers-contrast: more) and (prefers-color-scheme: light)',
    selector: ':root:not([data-theme])',
  },
];

// With no theme picked, the system's dark, and dark too when the system says neither (DS-3.1).
const SYSTEM_DARK = 'not (prefers-color-scheme: light)';

const DARK_HIGH_CONTRAST: readonly Rule[] = [
  { media: null, selector: ":root[data-theme='dark'][data-contrast='more']" },
  { media: '(prefers-contrast: more)', selector: ":root[data-theme='dark']" },
  { media: SYSTEM_DARK, selector: ":root:not([data-theme])[data-contrast='more']" },
  {
    media: `(prefers-contrast: more) and (${SYSTEM_DARK})`,
    selector: ':root:not([data-theme])',
  },
];

// DS-3.1, DS-3.6, DS-3.7: light by `data-theme="light"`, dark by `data-theme="dark"`; with no
// `data-theme`, light only when the system says light, else dark; high contrast by `data-contrast="more"` or the system, over either theme; print
// always light. The attributes go on <html>. Order matters: later rules win at equal specificity.
function themeRules(): string[] {
  const darkLines = [...themeVariables(THEMES.dark), 'color-scheme: dark;'];
  const highContrast = (overrides: Partial<ThemeValues>) => [
    ...themeVariables(overrides),
    `--focus-ring-width: ${String(FOCUS_RING_WIDTH.highContrast)}px;`,
  ];
  const lightLines = [
    ...themeVariables(THEMES.light),
    `--focus-ring-width: ${String(FOCUS_RING_WIDTH.normal)}px;`,
    'color-scheme: light;',
  ];
  return [
    block(':root', [...paletteVariables(), ...lightLines]),
    block(":root[data-theme='dark']", darkLines),
    inMedia(SYSTEM_DARK, block(':root:not([data-theme])', darkLines)),
    ...LIGHT_HIGH_CONTRAST.map(({ media, selector }) =>
      inMedia(media, block(selector, highContrast(CONTRAST_OVERRIDES.light))),
    ),
    ...DARK_HIGH_CONTRAST.map(({ media, selector }) =>
      inMedia(media, block(selector, highContrast(CONTRAST_OVERRIDES.dark))),
    ),
    // `html:root` outranks every rule above, so print is light whatever the screen showed.
    inMedia(
      'print',
      block(
        'html:root, html:root[data-theme], html:root[data-contrast], html:root[data-theme][data-contrast]',
        lightLines,
      ),
    ),
    // DS-4.12: no travel and no endless shimmer when the user asked for less motion, by the system
    // or by `data-motion="reduce"` on <html> (the playground's switch, D-475).
    inMedia('(prefers-reduced-motion: reduce)', block(':root', REDUCED_MOTION_LINES)),
    block(":root[data-motion='reduce']", REDUCED_MOTION_LINES),
    // Until motion's features have come, what they would bring in stands in its first state, unseen:
    // `opacity: 0.001` is what motion writes for a first `opacity: 0`. `UiProvider` of
    // `frontend-components` sets the mark when they are late, and then it is shown as it ends.
    block(":root[data-motion-late] [style*='opacity: 0.001']", [
      'opacity: 1 !important;',
      'transform: none !important;',
    ]),
  ];
}

const REDUCED_MOTION_LINES = [
  ...Object.keys(DURATIONS).map((name) => `--transition-duration-${name}: 0ms;`),
  '--default-transition-duration: 0ms;',
  '--animate-shimmer: none;',
  // A spinner turns for as long as the work takes, often past 5 seconds: it stands still (DS-4.12).
  '--animate-spin: none;',
];

function variants(): string[] {
  return [
    [
      '@custom-variant dark {',
      "  &:where([data-theme='dark'], [data-theme='dark'] *) {",
      '    @slot;',
      '  }',
      `  @media ${SYSTEM_DARK} {`,
      '    &:where(:root:not([data-theme]), :root:not([data-theme]) *) {',
      '      @slot;',
      '    }',
      '  }',
      '}',
    ].join('\n'),
    [
      '@custom-variant contrast-more {',
      "  &:where([data-contrast='more'], [data-contrast='more'] *) {",
      '    @slot;',
      '  }',
      '  @media (prefers-contrast: more) {',
      '    @slot;',
      '  }',
      '}',
    ].join('\n'),
  ];
}

function responsive(property: string, steps: Readonly<Record<string, number>>): string[] {
  return Object.entries(steps).flatMap(([step, px]) => {
    if (step === 'phone') return [`${property}: ${rem(px)};`];
    const from = BREAKPOINTS[step as keyof typeof BREAKPOINTS];
    return [`@media (width >= ${rem(from)}) {`, `  ${property}: ${rem(px)};`, '}'];
  });
}

function utilities(): string[] {
  return [
    block('@utility focus-ring', [
      'outline: var(--focus-ring-width) solid rgb(var(--focus-ring-rgb));',
      'outline-offset: 2px;',
    ]),
    // DS-2.6: focus on an inverse strip (the footer).
    block('@utility focus-ring-inverse', [
      'outline: var(--focus-ring-width) solid rgb(var(--focus-ring-inverse-rgb));',
      'outline-offset: 2px;',
    ]),
    block('@utility px-gutter', responsive('padding-inline', GUTTER)),
    block('@utility py-section', responsive('padding-block', SECTION_SPACE)),
    // DS-2.11: the brand gradient sets its own text color, which passes on both stops.
    block('@utility bg-brand-gradient', [
      'background-image: linear-gradient(135deg, rgb(var(--gradient-from-rgb)), rgb(var(--gradient-to-rgb)));',
      'color: rgb(var(--gradient-foreground-rgb));',
    ]),
    // DS-2.11: the band of light that crosses a gradient button on hover. The button moves it with
    // `translate` (DS-4.11), so it costs no layout or paint of the button.
    block('@utility bg-sheen', [
      'background-image: linear-gradient(105deg, transparent 25%, rgb(var(--white-rgb) / 0.28) 50%, transparent 75%);',
    ]),
    // Gradient text, only for display headings. Forced colors get plain text, which would
    // otherwise vanish with the background image.
    block('@utility text-brand-gradient', [
      'background-image: linear-gradient(135deg, rgb(var(--gradient-text-from-rgb)), rgb(var(--gradient-text-to-rgb)));',
      '-webkit-background-clip: text;',
      'background-clip: text;',
      'color: transparent;',
      '-webkit-text-fill-color: transparent;',
      '@media (forced-colors: active) {',
      '  background-image: none;',
      '  color: CanvasText;',
      '  -webkit-text-fill-color: CanvasText;',
      '}',
    ]),
  ];
}

/** The width of every scrollbar (D-514). */
const SCROLLBAR_PX = 6;

function base(): string {
  return block('@layer base', [
    'html {',
    '  background-color: rgb(var(--background-rgb));',
    '  color: rgb(var(--foreground-rgb));',
    '  -webkit-font-smoothing: antialiased;',
    '  -moz-osx-font-smoothing: grayscale;',
    '}',
    '::selection {',
    '  background-color: rgb(var(--brand-rgb) / 0.2);',
    '}',
    ...SCROLLBAR_LINES,
  ]);
}

/**
 * Every scrollbar thin, round and in the theme (D-514): 6 px where the browser draws it from
 * `::-webkit-scrollbar` (Chrome, Edge, Safari), and `thin` in Firefox, which only has the standard
 * properties. Chrome reads the standard ones over `::-webkit-scrollbar` when both are set, so they
 * go only where `::-webkit-scrollbar` is unknown.
 */
const SCROLLBAR_LINES = [
  '::-webkit-scrollbar {',
  `  width: ${rem(SCROLLBAR_PX)};`,
  `  height: ${rem(SCROLLBAR_PX)};`,
  '}',
  '::-webkit-scrollbar-track,',
  '::-webkit-scrollbar-corner {',
  '  background-color: transparent;',
  '}',
  '::-webkit-scrollbar-thumb {',
  '  border-radius: 9999px;',
  '  background-color: rgb(var(--border-strong-rgb));',
  '}',
  '::-webkit-scrollbar-thumb:hover {',
  '  background-color: rgb(var(--foreground-muted-rgb));',
  '}',
  '@supports not selector(::-webkit-scrollbar) {',
  '  * {',
  '    scrollbar-width: thin;',
  '    scrollbar-color: rgb(var(--border-strong-rgb)) transparent;',
  '  }',
  '}',
];

/** The whole of dist/theme.css. */
export function buildThemeCss(): string {
  return `${[
    '/* @beautinique/frontend-styles: built from src/tokens. Do not edit; change the tokens. */',
    ...fontFaces(),
    theme(),
    themeInline(),
    ...variants(),
    ...utilities(),
    base(),
    ...themeRules(),
  ].join('\n\n')}\n`;
}
