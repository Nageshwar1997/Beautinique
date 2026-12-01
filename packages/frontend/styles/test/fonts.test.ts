import { createRequire } from 'node:module';
import { join } from 'node:path';

import { Blob, Face } from 'harfbuzzjs';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  FONT_SPECS,
  KEPT_NAME_IDS,
  LATIN_RANGES,
  RUPEE,
  SUBSET_RANGES,
  fontPath,
  licensePath,
  subsetText,
  unicodeRange,
} from '../src/build/font-specs.ts';
import { buildFonts, type BuiltFont } from '../src/build/fonts.ts';

const SOURCE = join(import.meta.dirname, '..', 'fonts', 'source');

// fontverter's own types are a global namespace, not a module, so they cannot be imported.
const fontverter = createRequire(import.meta.url)('fontverter') as {
  convert(font: Buffer, to: 'sfnt', from: 'woff2'): Promise<Buffer>;
};

interface ReadFont {
  unicodes: Set<number>;
  names: Map<number, string>;
  axes: Map<string, { min: number; max: number }>;
}

// Opens a built woff2 the way a browser would: decompressed, then read by HarfBuzz.
async function read(woff2: Uint8Array): Promise<ReadFont> {
  const sfnt = await fontverter.convert(Buffer.from(woff2), 'sfnt', 'woff2');
  const face = new Face(new Blob(sfnt), 0);
  const names = new Map<number, string>();
  for (const { nameId, language } of face.listNames()) {
    if (!names.has(nameId)) names.set(nameId, face.getName(nameId, language));
  }
  const axes = new Map(
    Object.entries(face.getAxisInfos()).map(([tag, { min, max }]) => [tag, { min, max }]),
  );
  return { unicodes: new Set(face.collectUnicodes()), names, axes };
}

describe('the subset ranges', () => {
  it('are latin plus the rupee sign, in order and as CSS', () => {
    expect(SUBSET_RANGES).toHaveLength(LATIN_RANGES.length + 1);
    expect(SUBSET_RANGES.some(([first, last]) => first <= RUPEE && RUPEE <= last)).toBe(true);
    const firsts = SUBSET_RANGES.map(([first]) => first);
    expect(firsts).toEqual([...firsts].sort((a, b) => a - b));
    expect(unicodeRange()).toMatch(/^U\+0000-00FF, U\+0131, U\+0152-0153, /);
    expect(unicodeRange()).toContain('U+20AC, U+20B9, U+2122');
  });

  it('give the subsetter every character once', () => {
    const text = subsetText([
      [0x41, 0x43],
      [RUPEE, RUPEE],
    ]);
    expect(text).toBe('ABC₹');
  });

  it('place each font and its license side by side under fonts/<slug>/', () => {
    for (const spec of FONT_SPECS) {
      expect(fontPath(spec)).toBe(`fonts/${spec.slug}/${spec.output}`);
      expect(licensePath(spec)).toBe(`fonts/${spec.slug}/OFL.txt`);
    }
  });
});

// AC-FRONTEND-KIT-3 (DS-4.1, D-341, D-436): the real build of the real font files.
describe('the font build', { timeout: 60_000 }, () => {
  let built: BuiltFont[] = [];
  const fonts = new Map<string, ReadFont>();

  beforeAll(async () => {
    built = await buildFonts(SOURCE);
    for (const font of built) fonts.set(font.spec.slug, await read(font.woff2));
  }, 60_000);

  it('builds every font as a small woff2', () => {
    expect(built.map((font) => font.spec.slug)).toEqual(FONT_SPECS.map((spec) => spec.slug));
    for (const { woff2 } of built) {
      expect(new TextDecoder().decode(woff2.subarray(0, 4))).toBe('wOF2');
      expect(woff2.byteLength).toBeLessThan(100_000);
    }
  });

  it('AC-FRONTEND-KIT-3: keeps the rupee sign and the latin letters, and nothing outside the subset', () => {
    for (const [slug, font] of fonts) {
      expect(font.unicodes.has(RUPEE), `${slug} has no ₹`).toBe(true);
      for (const char of 'AZaz09€') {
        expect(font.unicodes.has(char.codePointAt(0) ?? 0), `${slug} lacks ${char}`).toBe(true);
      }
      const outside = [...font.unicodes].filter(
        (codePoint) =>
          !SUBSET_RANGES.some(([first, last]) => first <= codePoint && codePoint <= last),
      );
      expect(outside, slug).toEqual([]);
    }
  });

  it('AC-FRONTEND-KIT-3: keeps the copyright and the license name records', () => {
    for (const [slug, font] of fonts) {
      for (const nameId of KEPT_NAME_IDS) {
        expect(font.names.get(nameId), `${slug} name id ${String(nameId)}`).toBeTruthy();
      }
      expect(font.names.get(0)).toMatch(/Copyright/);
      expect(font.names.get(13)).toMatch(/SIL Open Font License, Version 1\.1/);
      // The OFL's own address, old or new.
      expect(font.names.get(14)).toMatch(
        /^https?:\/\/(scripts\.sil\.org\/OFL|openfontlicense\.org)/,
      );
    }
  });

  it('AC-FRONTEND-KIT-3: ships each font with its own OFL.txt', () => {
    for (const { spec, license } of built) {
      expect(license, spec.slug).toMatch(/^Copyright /);
      expect(license, spec.slug).toContain('SIL Open Font License, Version 1.1');
      expect(license, spec.slug).toContain(
        spec.slug === 'fraunces' ? 'Fraunces' : 'Plus Jakarta Sans',
      );
    }
  });

  it('keeps weights 400 to 700 and only the axes the specs keep', () => {
    expect(Object.fromEntries(fonts.get('plus-jakarta-sans')?.axes ?? [])).toEqual({
      wght: { min: 400, max: 700 },
    });
    const fraunces = fonts.get('fraunces');
    expect(fraunces?.axes.get('wght')).toEqual({ min: 400, max: 700 });
    expect(fraunces?.axes.has('opsz')).toBe(true);
    expect(fraunces?.axes.has('SOFT')).toBe(false);
    expect(fraunces?.axes.has('WONK')).toBe(false);
  });
});
