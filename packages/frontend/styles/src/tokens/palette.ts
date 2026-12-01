// The raw palette (docs/DESIGN.md DS-2.2): sRGB channels, 0 to 255. Components never use it
// directly; they use the semantic tokens of ./themes.ts (DS-2.1).

/** Red, green and blue, each 0 to 255. */
export type Rgb = readonly [red: number, green: number, blue: number];

export const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
export type Step = (typeof STEPS)[number];

export const HUES = [
  'rose',
  'plum',
  'gold',
  'neutral',
  'success',
  'warning',
  'error',
  'info',
] as const;
export type Hue = (typeof HUES)[number];

type Scale = readonly [Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb];

// One row per hue, the steps in STEPS order.
const SCALES: Record<Hue, Scale> = {
  rose: [
    [255, 243, 245],
    [255, 229, 234],
    [255, 203, 213],
    [255, 167, 186],
    [255, 120, 156],
    [240, 77, 129],
    [214, 51, 108],
    [177, 27, 84],
    [143, 6, 64],
    [112, 0, 48],
    [77, 0, 31],
  ],
  plum: [
    [255, 243, 249],
    [255, 228, 243],
    [252, 201, 230],
    [244, 169, 213],
    [229, 135, 192],
    [208, 104, 170],
    [181, 80, 145],
    [151, 60, 119],
    [121, 43, 94],
    [92, 26, 70],
    [67, 14, 49],
  ],
  gold: [
    [252, 246, 236],
    [248, 235, 215],
    [238, 215, 180],
    [224, 191, 137],
    [196, 154, 82],
    [184, 137, 49],
    [159, 113, 12],
    [130, 91, 0],
    [102, 70, 0],
    [78, 53, 0],
    [53, 35, 0],
  ],
  neutral: [
    [253, 248, 245],
    [243, 235, 229],
    [240, 225, 215],
    [202, 194, 189],
    [177, 169, 164],
    [152, 144, 139],
    [128, 121, 116],
    [105, 98, 93],
    [82, 76, 71],
    [64, 57, 53],
    [28, 22, 25],
  ],
  success: [
    [238, 251, 239],
    [218, 245, 222],
    [184, 234, 192],
    [141, 217, 155],
    [93, 196, 117],
    [22, 163, 74],
    [0, 147, 63],
    [0, 120, 50],
    [0, 94, 37],
    [0, 72, 27],
    [0, 48, 15],
  ],
  warning: [
    [255, 245, 237],
    [255, 232, 215],
    [255, 208, 173],
    [248, 179, 125],
    [235, 147, 72],
    [217, 119, 6],
    [181, 98, 0],
    [148, 79, 0],
    [116, 60, 0],
    [90, 45, 0],
    [61, 29, 0],
  ],
  error: [
    [255, 244, 242],
    [255, 230, 227],
    [255, 205, 198],
    [255, 171, 160],
    [255, 127, 114],
    [250, 73, 65],
    [220, 38, 38],
    [186, 14, 22],
    [148, 0, 10],
    [115, 0, 6],
    [80, 0, 3],
  ],
  info: [
    [243, 247, 255],
    [228, 237, 255],
    [200, 219, 255],
    [165, 196, 255],
    [125, 169, 255],
    [84, 140, 255],
    [37, 99, 235],
    [31, 87, 210],
    [18, 65, 171],
    [8, 48, 137],
    [1, 29, 100],
  ],
};

/** White, black, and the two chart-only hues (DS-2.2: never text or a status). */
export const EXTRA_COLORS = {
  white: [255, 255, 255],
  black: [0, 0, 0],
  'teal-600': [13, 148, 136],
  'teal-400': [96, 190, 178],
  'violet-600': [124, 58, 237],
  'violet-400': [175, 151, 255],
} as const satisfies Record<string, Rgb>;

export type PaletteName = `${Hue}-${Step}` | keyof typeof EXTRA_COLORS;

function buildPalette(): ReadonlyMap<PaletteName, Rgb> {
  const entries: [PaletteName, Rgb][] = [];
  for (const hue of HUES) {
    STEPS.forEach((step, index) => {
      const rgb = SCALES[hue][index];
      if (rgb) entries.push([`${hue}-${String(step)}` as PaletteName, rgb]);
    });
  }
  for (const [name, rgb] of Object.entries(EXTRA_COLORS)) {
    entries.push([name as PaletteName, rgb]);
  }
  return new Map(entries);
}

/** Every palette color by name, `rose-600` or `white`; built once. */
export const PALETTE: ReadonlyMap<PaletteName, Rgb> = buildPalette();

export function rgbOf(name: PaletteName): Rgb {
  const rgb = PALETTE.get(name);
  if (rgb === undefined) throw new Error(`Unknown palette color "${name}".`);
  return rgb;
}
