import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

import { compile } from 'tailwindcss';
import { beforeAll, describe, expect, it } from 'vitest';

import { buildThemeCss, rem } from '../src/build/css.ts';
import { SEMANTIC_TOKENS, THEMES } from '../src/tokens/themes.ts';

const TAILWIND_DIR = dirname(createRequire(import.meta.url).resolve('tailwindcss/package.json'));
const THEME_PATH = resolve('/virtual/dist/theme.css');

// Tailwind as an app runs it: its own CSS, then this package's, then the classes a page uses.
async function tailwind(candidates: string[]): Promise<string> {
  const compiler = await compile(`@import 'tailwindcss';\n@import './theme.css';`, {
    base: dirname(THEME_PATH),
    loadStylesheet: async (id, base) => {
      const path = id === 'tailwindcss' ? join(TAILWIND_DIR, 'index.css') : resolve(base, id);
      const content = path === THEME_PATH ? buildThemeCss() : await readFile(path, 'utf8');
      return { path, base: dirname(path), content };
    },
  });
  return compiler.build(candidates);
}

describe('rem', () => {
  it('turns px into rem at 16 px', () => {
    expect(rem(16)).toBe('1rem');
    expect(rem(450)).toBe('28.125rem');
    expect(rem(1920)).toBe('120rem');
  });
});

describe('dist/theme.css', () => {
  const css = buildThemeCss();

  it('serves both fonts from the package with swap and the subset range', () => {
    expect(css).toContain(
      "src: url('./fonts/plus-jakarta-sans/plus-jakarta-sans.woff2') format('woff2');",
    );
    expect(css).toContain("src: url('./fonts/fraunces/fraunces.woff2') format('woff2');");
    expect(css.match(/font-display: swap;/g)).toHaveLength(2);
    expect(css.match(/unicode-range: U\+0000-00FF, .*U\+20B9/g)).toHaveLength(2);
  });

  it('removes the Tailwind defaults that carry colors or sizes (DS-2.1)', () => {
    for (const namespace of ['color', 'shadow', 'text', 'radius', 'breakpoint', 'font-weight']) {
      expect(css).toContain(`--${namespace}-*: initial;`);
    }
  });

  it('writes the palette as space-separated channels, ready for an alpha', () => {
    expect(css).toContain('--rose-600-rgb: 214 51 108;');
    expect(css).toContain('--teal-600-rgb: 13 148 136;');
  });

  it('gives every semantic token a value in light and dark', () => {
    const [light, dark] = [':root {', ":root[data-theme='dark'] {"].map((start) =>
      css.slice(css.indexOf(start), css.indexOf('}', css.indexOf(start))),
    );
    for (const token of SEMANTIC_TOKENS) {
      expect(light).toContain(`--${token}-rgb: var(--${THEMES.light[token]}-rgb);`);
      expect(dark).toContain(`--${token}-rgb: var(--${THEMES.dark[token]}-rgb);`);
    }
  });

  it('switches by attribute or by the system, and prints light (DS-3.1, DS-3.6, DS-3.7)', () => {
    // With no pick, dark unless the system says light: dark too when it says neither.
    expect(css).toContain(
      '@media not (prefers-color-scheme: light) {\n  :root:not([data-theme]) {',
    );
    expect(css).not.toContain('prefers-color-scheme: dark');
    expect(css).toContain(":root[data-theme='light'][data-contrast='more'] {");
    expect(css).toContain(
      '@media (prefers-contrast: more) and (not (prefers-color-scheme: light)) {\n  :root:not([data-theme]) {',
    );
    expect(css).toContain('--focus-ring-width: 3px;');
    // Print comes last, so it overrides the screen's theme.
    expect(css.lastIndexOf('@media print')).toBeGreaterThan(
      css.lastIndexOf("data-contrast='more'"),
    );
  });

  it('D-514: every scrollbar is 6 px and round in the theme, and thin in Firefox only', () => {
    const base = css.slice(css.indexOf('@layer base'));
    expect(base).toMatch(/::-webkit-scrollbar \{\s*width: 0\.375rem;\s*height: 0\.375rem;/);
    expect(base).toMatch(
      /::-webkit-scrollbar-thumb \{\s*border-radius: 9999px;\s*background-color: rgb\(var\(--border-strong-rgb\)\);/,
    );
    // Chrome would read the standard properties over the thin one, so they stay behind @supports.
    const firefox = base.slice(base.indexOf('@supports not selector(::-webkit-scrollbar)'));
    expect(firefox).toMatch(
      /^@supports not selector\(::-webkit-scrollbar\) \{\s*\* \{\s*scrollbar-width: thin;/,
    );
    expect(css.slice(0, css.indexOf('@supports not selector'))).not.toContain('scrollbar-width');
  });

  it('stops travel, the endless shimmer and the spinner for reduced motion (DS-4.12)', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toContain('--transition-duration-slow: 0ms;');
    expect(reduced).toContain('--default-transition-duration: 0ms;');
    expect(reduced).toContain('--animate-shimmer: none;');
    expect(reduced).toContain('--animate-spin: none;');
  });

  it('shows what waits for its way in while the animations are late (`data-motion-late`)', () => {
    const rule = css.slice(css.indexOf(':root[data-motion-late]'));
    // `opacity: 0.001`: what motion writes for a first `opacity: 0`.
    expect(rule).toMatch(
      /^:root\[data-motion-late\] \[style\*='opacity: 0\.001'\] \{\s*opacity: 1 !important;\s*transform: none !important;\s*\}/,
    );
  });

  it('stops them too for data-motion="reduce" on <html> (the playground switch, D-475)', () => {
    const rule = css.slice(css.indexOf(":root[data-motion='reduce'] {"));
    expect(rule).toMatch(
      /^:root\[data-motion='reduce'\] \{[^}]*--default-transition-duration: 0ms;[^}]*--animate-shimmer: none;[^}]*--animate-spin: none;/,
    );
  });
});

describe('the Tailwind classes it gives', () => {
  const candidates = [
    'bg-brand',
    'bg-brand/12',
    'text-foreground',
    'bg-red-500',
    'bg-rose-200',
    'text-white',
    'shadow-md',
    'shadow-focus',
    'inset-shadow-highlight',
    'bg-sheen',
    'z-modal',
    'duration-fast',
    'ease-standard',
    'transition',
    'max-w-page',
    'md:flex',
    '3xl:grid',
    'text-sm',
    'text-7xl',
    'font-display',
    'font-semibold',
    'font-thin',
    'rounded-lg',
    'dark:bg-surface',
    'contrast-more:border-border-strong',
    'px-gutter',
    'py-section',
    'focus-ring',
    'animate-shimmer',
    'bg-error-hover',
    'bg-neutral-subtle',
    'bg-overlay/60',
    'bg-brand-gradient',
    'text-brand-gradient',
    'bg-gradient-from',
  ];
  let css = '';

  beforeAll(async () => {
    css = await tailwind(candidates);
  });

  it('colors read the theme variables, with alpha through color-mix', () => {
    expect(css).toMatch(/\.bg-brand \{\s*background-color: rgb\(var\(--brand-rgb\)\);/);
    expect(css).toMatch(
      /\.bg-brand\\\/12 \{[^}]*color-mix\(in oklab, rgb\(var\(--brand-rgb\)\) 12%, transparent\)/,
    );
    expect(css).toMatch(/\.text-foreground \{\s*color: rgb\(var\(--foreground-rgb\)\);/);
  });

  it('has no Tailwind default colors, palette shades or weights outside the design system', () => {
    expect(css).not.toContain('.bg-red-500');
    // DS-2.1, D-474: the palette is CSS variables only; a new color comes as a semantic token.
    expect(css).not.toContain('.bg-rose-200');
    expect(css).not.toContain('.text-white');
    expect(css).not.toContain('.font-thin');
  });

  it('has the shadows, layers, motion and widths of the tokens', () => {
    // Shadows are inlined into the utility, the color still from the theme.
    expect(css).toContain(
      '--tw-shadow: 0 4px 6px -1px var(--tw-shadow-color, rgb(var(--shadow-color-rgb) / 0.08))',
    );
    expect(css).toContain(
      'inset 0 1px 0 0 var(--tw-inset-shadow-color, rgb(var(--white-rgb) / 0.22))',
    );
    expect(css).toMatch(/\.bg-sheen \{\s*background-image: linear-gradient\(105deg,/);
    expect(css).toMatch(/\.z-modal \{\s*z-index: var\(--z-index-modal\);/);
    expect(css).toContain('--z-index-modal: 1400;');
    expect(css).toMatch(/\.duration-fast \{[^}]*var\(--transition-duration-fast\)/);
    expect(css).toContain('--ease-standard: cubic-bezier(0.2, 0, 0, 1);');
    expect(css).toContain('--default-transition-duration: 200ms;');
    expect(css).toMatch(/\.max-w-page \{\s*max-width: var\(--container-page\);/);
    expect(css).toContain('--container-page: 90rem;');
  });

  it('has the breakpoints of DS-5.1, up to 3xl at 1920 px', () => {
    expect(css).toContain('@media (width >= 48rem)');
    expect(css).toContain('@media (width >= 120rem)');
  });

  it('has the type scale, the fluid display sizes and the fonts', () => {
    expect(css).toContain('--text-sm: 0.875rem;');
    expect(css).toContain('--text-7xl: clamp(2.75rem, ');
    expect(css).toContain('--font-display: "Fraunces", Georgia, serif;');
    expect(css).toContain('--font-weight-semibold: 600;');
  });

  it('dark and contrast-more follow the attribute and the system', () => {
    expect(css).toContain(".dark\\:bg-surface:where([data-theme='dark'], [data-theme='dark'] *) {");
    expect(css).toContain(
      '.dark\\:bg-surface:where(:root:not([data-theme]), :root:not([data-theme]) *) {',
    );
    expect(css).toContain(
      ".contrast-more\\:border-border-strong:where([data-contrast='more'], [data-contrast='more'] *) {",
    );
    expect(css).toContain('@media (prefers-contrast: more)');
  });

  it('has the gutter, the section space and the focus ring utilities', () => {
    expect(css).toMatch(/\.px-gutter \{\s*padding-inline: 1rem;/);
    expect(css).toMatch(/\.py-section \{\s*padding-block: 3rem;/);
    expect(css).toContain('padding-block: 8rem;');
    expect(css).toMatch(
      /\.focus-ring \{\s*outline: var\(--focus-ring-width\) solid rgb\(var\(--focus-ring-rgb\)\);/,
    );
    expect(css).toMatch(/\.animate-shimmer \{\s*animation: var\(--animate-shimmer\);/);
  });

  it('has the hover, neutral and overlay colors (DS-2.5, DS-2.12)', () => {
    expect(css).toMatch(/\.bg-error-hover \{\s*background-color: rgb\(var\(--error-hover-rgb\)\);/);
    expect(css).toMatch(
      /\.bg-neutral-subtle \{\s*background-color: rgb\(var\(--neutral-subtle-rgb\)\);/,
    );
    expect(css).toMatch(/\.bg-overlay\\\/60 \{[^}]*rgb\(var\(--overlay-rgb\)\) 60%/);
  });

  it('gives the gradient only as whole utilities, with plain text in forced colors (DS-2.11)', () => {
    expect(css).toMatch(
      /\.bg-brand-gradient \{\s*background-image: linear-gradient\(135deg, rgb\(var\(--gradient-from-rgb\)\), rgb\(var\(--gradient-to-rgb\)\)\);\s*color: rgb\(var\(--gradient-foreground-rgb\)\);/,
    );
    expect(css).toMatch(/\.text-brand-gradient \{[^}]*background-clip: text;/);
    expect(css).toMatch(/@media \(forced-colors: active\) \{\s*background-image: none;/);
    expect(css).not.toContain('.bg-gradient-from');
  });
});
