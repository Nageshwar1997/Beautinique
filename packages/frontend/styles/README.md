# @beautinique/frontend-styles

Design tokens, light, dark and high contrast themes, motion presets, fonts and the Tailwind CSS base of every Beautinique app.

## Install

```sh
npm install @beautinique/frontend-styles
```

Import the package's Tailwind CSS right after Tailwind in every app and playground, or the design system is missing (docs/RULES.md CR-33):

```css
@import 'tailwindcss';
@import '@beautinique/frontend-styles/tailwind.css';
```

## What the CSS gives

- **Only the design system:** Tailwind's own colors, shadows, radii, font sizes, weights and breakpoints are removed, so `bg-red-500` or `font-thin` simply do not exist.
- **Semantic colors** that follow the theme: `bg-background`, `bg-surface`, `text-foreground`, `text-foreground-muted`, `bg-brand`, `text-brand-foreground`, `text-brand-text`, `bg-success`, `bg-error-subtle`, `text-price-discount`, `fill-rating`, `bg-chart-1` and the rest (the list is `SEMANTIC_TOKENS`). Any opacity works: `bg-brand/12`. A token named like a utility doubles up: the strong border color is `border-border-strong`.
- **Filled colors with their hover and light form:** `brand`, `secondary`, `accent`, `success`, `warning`, `error`, `info` and `neutral` (no status meaning, for example "Draft") each have `bg-<name>`, `hover:bg-<name>-hover`, `text-<name>-foreground`, `bg-<name>-subtle` and `text-<name>-subtle-foreground`. The hover always moves away from the text, so it never loses contrast.
- **Overlay:** `bg-overlay/60` dims the page behind a dialog or sheet; always with an opacity.
- **Brand gradient:** `bg-brand-gradient` (a fill that also sets its text color) and `text-brand-gradient` (display headings only; plain text in forced colors mode). The gradient stops are not colors of their own.
- **Raw palette** as CSS variables of space-separated channels, `--rose-600-rgb: 214 51 108`, and every semantic token the same way, `--brand-rgb`, for `rgb(var(--brand-rgb) / 0.12)`. The palette has no classes (`bg-rose-200` does not exist): components use the semantic classes, and a color they lack comes as a new semantic token, with its value in all four themes and its contrast pairs.
- **Type:** `font-sans` (Plus Jakarta Sans), `font-display` (Fraunces, Customer app headings only), `font-mono`; `text-xs` to `text-4xl`, and `text-5xl` to `text-7xl` for the Customer app's hero and banners, which shrink on phones (fluid).
- **Sizes:** `rounded-xs` to `rounded-2xl`; `shadow-xs` to `shadow-xl` and `shadow-focus`; layers `z-dropdown`, `z-sticky`, `z-header`, `z-overlay`, `z-modal`, `z-popover`, `z-toast`, `z-tooltip` (no numbered z-index); widths `max-w-sheet`, `max-w-dialog`, `max-w-reading`, `max-w-page` (1440 px) and `max-w-max` (1920 px).
- **Breakpoints:** `base:` 450, `sm:` 640, `md:` 768, `lg:` 1024, `xl:` 1280, `2xl:` 1536 and `3xl:` 1920 px. Design from 350 px; 320 px must still reflow.
- **Utilities:** `px-gutter` (16, 24, 32 px by screen), `py-section` (48 to 128 px, Customer app sections), `focus-ring` and `focus-ring-inverse` (2 px, 3 px in high contrast).
- **Motion:** `duration-fast` (120 ms), `duration-base` (200 ms, also the default of `transition`), `duration-slow` (320 ms); `ease-standard`, `ease-enter`, `ease-exit`, `ease-spring`; `animate-spin` and `animate-shimmer`. With reduced motion (the system setting, or `data-motion="reduce"` on `<html>`) the durations are 0 and the shimmer stops.
- **Fonts:** both fonts are served from the package (`@font-face`, `font-display: swap`), cut to latin and the rupee sign, each next to its `OFL.txt`.

## Themes

Set the attributes on `<html>`; the CSS does the rest.

| Attribute                        | Result                                                    |
| -------------------------------- | --------------------------------------------------------- |
| none                             | light or dark from the system (`prefers-color-scheme`)    |
| `data-theme="light"` or `"dark"` | that theme, whatever the system says                      |
| `data-contrast="more"`           | high contrast over either theme (also `prefers-contrast`) |
| `data-motion="reduce"`           | reduced motion (also `prefers-reduced-motion`)            |
| `data-motion-late`               | what waits for its way in is shown (set by `UiProvider`)  |
| (print)                          | always light                                              |

The `dark:` and `contrast-more:` variants follow the same rules. Components rarely need them: the semantic colors already change.

The inline script that sets the theme before the first paint, and the Light, Dark and System menu, belong to `@beautinique/frontend-app-shell`.

## Usage in TypeScript

```ts
import { MOTION_PRESETS, motionPreset, BREAKPOINTS, LAYERS } from '@beautinique/frontend-styles';

// Plain data in the shape of a `motion` transition; this package does not depend on `motion`.
const preset = motionPreset('customer', reducedMotion);
<m.li initial={{ opacity: 0, y: preset.rise }} animate={{ opacity: 1, y: 0 }} transition={preset.enter} />;
```

Families: `customer` (moves the most, may reveal on scroll), `partner` (Seller, Creator) and `staff` (staff apps, Logistics Ops, Delivery: 120 to 200 ms, never bounces). `REDUCED_MOTION` makes everything land at once.

## API

- **Colors:** `PALETTE`, `rgbOf(name)`, `HUES`, `STEPS`, `EXTRA_COLORS`; `SEMANTIC_TOKENS`, `THEMES` (`light`, `dark`, `light-contrast`, `dark-contrast`), `THEME_NAMES`, `CONTRAST_OVERRIDES`.
- **Contrast:** `contrastRatio(a, b)`, `relativeLuminance(rgb)`, `checkTheme(theme)`, `CONTRAST_PAIRS`, `minimumRatio(kind, theme)`; the package's tests fail when any pair drops below 4.5:1 for text, 3:1 for UI parts, or 7:1 for text in high contrast (docs/DESIGN.md DS-2.10).
- **Scales:** `FONT_FAMILIES`, `FONT_WEIGHTS`, `TEXT_SIZES`, `RADII`, `SHADOWS`, `LAYERS`, `BREAKPOINTS`, `CONTAINERS`, `GUTTER`, `SECTION_SPACE`, `FOCUS_RING_WIDTH`.
- **Motion:** `DURATIONS`, `EASINGS`, `cssEasing(ease)`, `MOTION_PRESETS`, `MOTION_FAMILIES`, `REDUCED_MOTION`, `motionPreset(family, reduced)`.
- **Credits:** `FONT_CREDITS` (`FontCredit`: family, copyright as in the font's OFL.txt, link, OFL-1.1 and what the build changed), shown by the shell's Credits page (docs/DESIGN.md DS-6.15). A test keeps each copyright the same as the font's OFL.txt.

## Build

`npm run build` runs tsdown, then `scripts/build-assets.ts`: `dist/theme.css` from the tokens, and each font from `fonts/source/` (the variable fonts of github.com/google/fonts, kept in the repository, not published) cut with `subset-font` to `dist/fonts/<font>/`. Change a token in `src/tokens/`, never the CSS.

The app preloads only the body font: `dist/fonts/plus-jakarta-sans/plus-jakarta-sans.woff2`.

## Playground and browser check

`npm run playground` opens two pages on the playground shell of `@beautinique/frontend-test-utils`: the tokens, and a showcase, a Customer home mock that shows how the tokens and the `customer` motion preset feel on a real page (D-475). The mock lives only in the playground; no component of it is exported (CR-25).

`npm run test:browser` checks both pages in Playwright's own Chromium: axe in all four themes, no sideways scroll from 320 to 1920 px, focus never under a fixed bar, and nothing left moving with reduced motion (RULES RT-27, RT-28).

## Lint

The repository's ESLint config refuses, in frontend source, a Tailwind class with its own color (`bg-[#fff]`), a numbered z-index (`z-10`) and a color or z-index written into a `style` prop (docs/DESIGN.md DS-4.10).

## Credits

- Plus Jakarta Sans: Copyright 2020 The Plus Jakarta Sans Project Authors, SIL Open Font License 1.1.
- Fraunces: Copyright 2018 The Fraunces Project Authors, SIL Open Font License 1.1.

## Visibility

Public. The design system is what every user sees on screen; nothing in it is secret.
