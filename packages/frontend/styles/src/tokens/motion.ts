// Motion (docs/DESIGN.md DS-4.11, DS-4.12, D-473, D-474). The same numbers feed the CSS variables
// and the presets below. A preset is plain data in the shape of a `motion` transition, so this
// package does not depend on `motion`: `transition={preset.enter}` works as it is.

/** DS-4.11, ms. */
export const DURATIONS = { fast: 120, base: 200, slow: 320 } as const;
export type DurationName = keyof typeof DURATIONS;

export type CubicBezier = readonly [x1: number, y1: number, x2: number, y2: number];

/** DS-4.11. `spring` overshoots: only small things (the wishlist heart, a count). */
export const EASINGS = {
  standard: [0.2, 0, 0, 1],
  enter: [0, 0, 0, 1],
  exit: [0.4, 0, 1, 1],
  spring: [0.34, 1.56, 0.64, 1],
} as const satisfies Record<string, CubicBezier>;
export type EasingName = keyof typeof EASINGS;

/** A timed transition, seconds. */
export interface Tween {
  type: 'tween';
  duration: number;
  ease: CubicBezier;
}

/** A physical spring: `visualDuration` seconds to settle visually, `bounce` 0 (none) to 1. */
export interface Spring {
  type: 'spring';
  visualDuration: number;
  bounce: number;
}

export interface MotionPreset {
  /** Something appearing: a page, a list item, a dialog. */
  enter: Tween;
  /** Something leaving; shorter than entering. */
  exit: Tween;
  /** Seconds between list items appearing one after another. */
  stagger: number;
  /** px an item rises from as it appears. */
  rise: number;
  /** Layout changes and the shared element (`layout`, `layoutId`). */
  layout: Tween | Spring;
  /** A sheet or drawer opening, closing, or let go after a drag. */
  sheet: Tween | Spring;
  /** A small pop: the wishlist heart, the cart count. */
  pop: Tween | Spring;
  /** Whether a section may reveal once on scroll (Customer Home only, D-473). */
  reveal: boolean;
}

export const MOTION_FAMILIES = ['customer', 'partner', 'staff'] as const;
export type MotionFamily = (typeof MOTION_FAMILIES)[number];

const seconds = (ms: number) => ms / 1000;

function tween(duration: DurationName, ease: EasingName): Tween {
  return { type: 'tween', duration: seconds(DURATIONS[duration]), ease: EASINGS[ease] };
}

/**
 * D-473: the Customer app moves the most; Seller and Creator less; staff apps, Logistics Ops and
 * Delivery are quick (120 to 200 ms) and never bounce, so scans and tables never wait on motion.
 */
export const MOTION_PRESETS: Readonly<Record<MotionFamily, MotionPreset>> = {
  customer: {
    enter: tween('slow', 'enter'),
    exit: tween('base', 'exit'),
    stagger: 0.04,
    rise: 12,
    layout: { type: 'spring', visualDuration: 0.4, bounce: 0.1 },
    sheet: { type: 'spring', visualDuration: 0.35, bounce: 0 },
    pop: { type: 'spring', visualDuration: 0.3, bounce: 0.45 },
    reveal: true,
  },
  partner: {
    enter: tween('base', 'enter'),
    exit: tween('fast', 'exit'),
    stagger: 0.03,
    rise: 8,
    layout: { type: 'spring', visualDuration: 0.3, bounce: 0 },
    sheet: { type: 'spring', visualDuration: 0.3, bounce: 0 },
    pop: { type: 'spring', visualDuration: 0.25, bounce: 0.25 },
    reveal: false,
  },
  staff: {
    enter: tween('base', 'enter'),
    exit: tween('fast', 'exit'),
    stagger: 0.02,
    rise: 4,
    layout: tween('base', 'standard'),
    sheet: tween('base', 'standard'),
    pop: tween('fast', 'standard'),
    reveal: false,
  },
};

const INSTANT: Tween = { type: 'tween', duration: 0, ease: EASINGS.standard };

/** DS-4.12: for `prefers-reduced-motion: reduce`; everything lands at once, nothing travels. */
export const REDUCED_MOTION: MotionPreset = {
  enter: INSTANT,
  exit: INSTANT,
  stagger: 0,
  rise: 0,
  layout: INSTANT,
  sheet: INSTANT,
  pop: INSTANT,
  reveal: false,
};

/** The preset of a family, or the reduced one when the user asked for less motion. */
export function motionPreset(family: MotionFamily, reducedMotion: boolean): MotionPreset {
  return reducedMotion ? REDUCED_MOTION : MOTION_PRESETS[family];
}

/** `cubic-bezier(...)` for CSS. */
export function cssEasing(ease: CubicBezier): string {
  return `cubic-bezier(${ease.join(', ')})`;
}
