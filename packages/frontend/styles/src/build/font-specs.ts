// What the font build keeps of each font (docs/DESIGN.md DS-4.1, D-341, D-425, D-436, D-474).

type Range = readonly [first: number, last: number];

/** Google Fonts' `latin` subset. It leaves out the rupee sign, so the subset adds it (D-425). */
export const LATIN_RANGES: readonly Range[] = [
  [0x0000, 0x00ff],
  [0x0131, 0x0131],
  [0x0152, 0x0153],
  [0x02bb, 0x02bc],
  [0x02c6, 0x02c6],
  [0x02da, 0x02da],
  [0x02dc, 0x02dc],
  [0x0304, 0x0304],
  [0x0308, 0x0308],
  [0x0329, 0x0329],
  [0x2000, 0x206f],
  [0x20ac, 0x20ac],
  [0x2122, 0x2122],
  [0x2191, 0x2191],
  [0x2193, 0x2193],
  [0x2212, 0x2212],
  [0x2215, 0x2215],
  [0xfeff, 0xfeff],
  [0xfffd, 0xfffd],
];

export const RUPEE = 0x20b9;

/** Every range the font files keep, in code point order. */
export const SUBSET_RANGES: readonly Range[] = [...LATIN_RANGES, [RUPEE, RUPEE] as const].sort(
  (a, b) => a[0] - b[0],
);

const hex = (codePoint: number) => codePoint.toString(16).toUpperCase().padStart(4, '0');

/** The CSS `unicode-range` of the subset: `U+0000-00FF, U+0131, ...`. */
export function unicodeRange(ranges: readonly Range[] = SUBSET_RANGES): string {
  return ranges
    .map(([first, last]) => (first === last ? `U+${hex(first)}` : `U+${hex(first)}-${hex(last)}`))
    .join(', ');
}

/** Every character of the subset, the text the subsetter keeps the glyphs of. */
export function subsetText(ranges: readonly Range[] = SUBSET_RANGES): string {
  const codePoints: number[] = [];
  for (const [first, last] of ranges) {
    for (let codePoint = first; codePoint <= last; codePoint += 1) codePoints.push(codePoint);
  }
  return String.fromCodePoint(...codePoints);
}

/** An axis kept as a range, or pinned to one value (`SOFT: 0`). */
export type AxisSetting = number | { min: number; max: number };

export interface FontSpec {
  family: string;
  /** The folder under fonts/source/ and dist/fonts/. */
  slug: string;
  /** The variable font from github.com/google/fonts, under fonts/source/<slug>/. */
  source: string;
  /** The woff2 written to dist/fonts/<slug>/. */
  output: string;
  /** The `font-weight` range of the `@font-face` (DS-4.3). */
  weight: readonly [min: number, max: number];
  axes: Readonly<Record<string, AxisSetting>>;
  /** DS-4.1: only the body font is preloaded (by the app). */
  preload: boolean;
}

/**
 * The name records the subset keeps (DS-4.1, D-436): 0 copyright, 1 to 6 the font's own names,
 * 13 license description and 14 license URL. The subsetter drops most others by default.
 */
export const KEPT_NAME_IDS = [0, 1, 2, 3, 4, 5, 6, 13, 14] as const;

export const FONT_SPECS: readonly FontSpec[] = [
  {
    family: 'Plus Jakarta Sans',
    slug: 'plus-jakarta-sans',
    source: 'PlusJakartaSans-VariableFont_wght.ttf',
    output: 'plus-jakarta-sans.woff2',
    weight: [400, 700],
    axes: { wght: { min: 400, max: 700 } },
    preload: true,
  },
  {
    family: 'Fraunces',
    slug: 'fraunces',
    source: 'Fraunces-VariableFont_SOFT,WONK,opsz,wght.ttf',
    output: 'fraunces.woff2',
    weight: [400, 700],
    // Optical size stays; the soft and wonky styles are not used, so they are pinned off.
    axes: { wght: { min: 400, max: 700 }, SOFT: 0, WONK: 0 },
    preload: false,
  },
];

/** Where the build writes a font, relative to dist/: `fonts/<slug>/<output>`. */
export function fontPath(spec: FontSpec): string {
  return `fonts/${spec.slug}/${spec.output}`;
}

/** Where the font's OFL.txt goes, next to the woff2 (D-436). */
export function licensePath(spec: FontSpec): string {
  return `fonts/${spec.slug}/OFL.txt`;
}
