// Type, spacing, radius, shadows, layers, breakpoints and containers (docs/DESIGN.md §4 and §5,
// D-473, D-474). Sizes are in px here; the CSS gets rem (16 px) so text zoom scales them.

export const FONT_FAMILIES = {
  sans: '"Plus Jakarta Sans", system-ui, sans-serif',
  /** Customer app headings and banners only (DS-4.1). */
  display: '"Fraunces", Georgia, serif',
  mono: 'ui-monospace, Menlo, Consolas, monospace',
} as const;

/** DS-4.3: the only weights, and the range the font files keep. */
export const FONT_WEIGHTS = { normal: 400, medium: 500, semibold: 600, bold: 700 } as const;

export interface TextSize {
  /** px; a fluid size grows from `min` at small screens to `size`. */
  size: number;
  lineHeight: number;
  /** Fluid display sizes only: the size on a small phone, px. */
  min?: number;
}

// DS-4.2, and the display sizes for the Customer app's hero and banners (D-474), fluid on phones.
export const TEXT_SIZES = {
  xs: { size: 12, lineHeight: 16 },
  sm: { size: 14, lineHeight: 20 },
  base: { size: 16, lineHeight: 24 },
  lg: { size: 18, lineHeight: 28 },
  xl: { size: 20, lineHeight: 28 },
  '2xl': { size: 24, lineHeight: 32 },
  '3xl': { size: 30, lineHeight: 36 },
  '4xl': { size: 36, lineHeight: 40 },
  '5xl': { size: 48, lineHeight: 52, min: 36 },
  '6xl': { size: 60, lineHeight: 64, min: 40 },
  '7xl': { size: 72, lineHeight: 76, min: 44 },
} as const satisfies Record<string, TextSize>;

/** DS-4.8. */
export const RADII = { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, '2xl': 24 } as const;

// DS-4.9: each layer is [y offset, blur, spread, alpha]; the color is always `shadow-color`.
type ShadowLayer = readonly [y: number, blur: number, spread: number, alpha: number];
export const SHADOWS = {
  xs: [[1, 2, 0, 0.05]],
  sm: [
    [1, 3, 0, 0.08],
    [1, 2, -1, 0.08],
  ],
  md: [
    [4, 6, -1, 0.08],
    [2, 4, -2, 0.06],
  ],
  lg: [
    [10, 15, -3, 0.1],
    [4, 6, -4, 0.06],
  ],
  xl: [
    [20, 25, -5, 0.12],
    [8, 10, -6, 0.08],
  ],
} as const satisfies Record<string, readonly ShadowLayer[]>;

/** DS-4.10: no other z-index in code. */
export const LAYERS = {
  dropdown: 1000,
  sticky: 1100,
  header: 1200,
  overlay: 1300,
  modal: 1400,
  popover: 1500,
  toast: 1600,
  tooltip: 1700,
} as const;

/** DS-5.1 (min-width, px). Design from 350 px; 320 px only has to reflow (D-473). */
export const BREAKPOINTS = {
  base: 450,
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
  '3xl': 1920,
} as const;

/** DS-5.2 and D-473: the widest a part of the page grows (`max-w-page` and so on). */
export const CONTAINERS = {
  sheet: 448,
  /** A short question, such as "Delete this address?". */
  'dialog-sm': 384,
  dialog: 512,
  /** A dialog with a form or a table. */
  'dialog-lg': 720,
  reading: 720,
  /** Customer app content. */
  page: 1440,
  /** Staff and partner apps, and full-bleed backgrounds; beyond it the layout stays centered. */
  max: 1920,
} as const;

/** DS-4.7: the page gutter (px) from each breakpoint up. */
export const GUTTER = { phone: 16, md: 24, lg: 32 } as const;

/** D-474: the vertical space of a Customer app section (px) from each breakpoint up. */
export const SECTION_SPACE = { phone: 48, md: 64, lg: 80, xl: 96, '3xl': 128 } as const;

/** DS-3.6: the focus outline is 2 px, and 3 px in high contrast. */
export const FOCUS_RING_WIDTH = { normal: 2, highContrast: 3 } as const;
