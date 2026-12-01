// The font build (docs/DESIGN.md DS-4.1, D-341, D-436): each variable font from github.com/google/fonts
// cut to the latin + rupee subset, its unused axes narrowed or pinned, the copyright and license
// name records kept, as woff2. Build-time only: the package's entry never imports this file.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import subsetFont from 'subset-font';

import { FONT_SPECS, KEPT_NAME_IDS, subsetText, type FontSpec } from './font-specs.ts';

export interface BuiltFont {
  spec: FontSpec;
  woff2: Uint8Array;
  /** The font's OFL.txt, copied as it is. */
  license: string;
}

export async function buildFont(sourceDir: string, spec: FontSpec): Promise<BuiltFont> {
  const folder = join(sourceDir, spec.slug);
  const [font, license] = await Promise.all([
    readFile(join(folder, spec.source)),
    readFile(join(folder, 'OFL.txt'), 'utf8'),
  ]);
  const woff2 = await subsetFont(font, subsetText(), {
    targetFormat: 'woff2',
    preserveNameIds: KEPT_NAME_IDS,
    variationAxes: spec.axes,
  });
  return { spec, woff2, license };
}

/** Every font of FONT_SPECS, from fonts/source/. */
export function buildFonts(sourceDir: string): Promise<BuiltFont[]> {
  return Promise.all(FONT_SPECS.map((spec) => buildFont(sourceDir, spec)));
}
