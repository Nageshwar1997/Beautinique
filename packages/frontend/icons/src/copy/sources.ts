import { createRequire } from 'node:module';

import { ALLOWED_LICENSES, type IconSetCredit } from '../credits/sets.ts';
import { CopyError } from './errors.ts';

// The icon sets' data, from Iconify's npm packages (`@iconify-json/<prefix>`, devDependencies at an
// exact version): read only on a laptop or in CI, never at runtime (D-350, D-476).

/** The part of Iconify's icon set format the copy reads (iconify.design/docs/types/iconify-json). */
interface Placement {
  width?: number;
  height?: number;
  left?: number;
  top?: number;
  rotate?: number;
  hFlip?: boolean;
  vFlip?: boolean;
}
interface IconData extends Placement {
  body: string;
}
interface AliasData extends Placement {
  parent: string;
}
export interface IconSetData {
  prefix: string;
  icons: Record<string, IconData>;
  aliases?: Record<string, AliasData>;
  width?: number;
  height?: number;
  left?: number;
  top?: number;
}
export interface IconSetInfo {
  name: string;
  author: { name: string; url?: string };
  license: { title: string; spdx?: string; url?: string };
}

/** A set as the copy uses it: its data, its info, its package version and how it is adapted. */
export interface IconSource {
  data: IconSetData;
  info: IconSetInfo;
  /** `@iconify-json/<prefix>`'s version, written into each icon file it gave. */
  version: string;
  /** The stroke width the set draws with, made 1.5 px (DS-7.1). */
  strokeWidthFrom?: string;
}

/** How each set's drawings are adapted, beyond the checks every icon gets. */
const ADAPTATIONS: Record<string, Pick<IconSource, 'strokeWidthFrom'>> = {
  solar: {},
  lucide: { strokeWidthFrom: '2' },
};

const require = createRequire(import.meta.url);

/** Loads a set from its `@iconify-json` package; only the sets this package knows are read. */
export function loadSource(prefix: string): IconSource {
  const adaptation = ADAPTATIONS[prefix];
  if (adaptation === undefined) {
    throw new CopyError(
      `The icon set "${prefix}" is not one this package copies from; add it with its credit first (D-350).`,
    );
  }
  const read = (file: string): unknown => require(`@iconify-json/${prefix}/${file}`);
  const { version } = read('package.json') as { version: string };
  return {
    data: read('icons.json') as IconSetData,
    info: read('info.json') as IconSetInfo,
    version,
    ...adaptation,
  };
}

/** An icon's resolved drawing: its body on the 24 px grid. */
export interface ResolvedIcon {
  body: string;
}

const MAX_ALIAS_DEPTH = 5;

/**
 * Finds an icon in its set, through its aliases. Only icons drawn on the 24 px grid at the origin,
 * and not turned or flipped by an alias, are taken (DS-7.1): their drawing is copied as it is.
 */
export function resolveIcon(source: IconSource, icon: string): ResolvedIcon {
  const id = `${source.data.prefix}:${icon}`;
  const chain: Placement[] = [];
  let drawing: IconData | undefined;
  let name = icon;
  for (let depth = 0; depth <= MAX_ALIAS_DEPTH && drawing === undefined; depth++) {
    drawing = source.data.icons[name];
    const step = drawing ?? source.data.aliases?.[name];
    if (step === undefined) throw new CopyError(`${id}: no such icon in the set.`);
    chain.push(step);
    if ('parent' in step) name = step.parent;
  }
  if (drawing === undefined) {
    throw new CopyError(`${id}: its aliases go deeper than ${String(MAX_ALIAS_DEPTH)}.`);
  }
  if (
    chain.some((step) => (step.rotate ?? 0) !== 0 || step.hFlip === true || step.vFlip === true)
  ) {
    throw new CopyError(`${id}: an alias turns or flips it; take its parent or another icon.`);
  }
  const pick = (key: 'width' | 'height' | 'left' | 'top', fallback: number): number =>
    chain.find((step) => step[key] !== undefined)?.[key] ?? source.data[key] ?? fallback;
  const box = [pick('left', 0), pick('top', 0), pick('width', 16), pick('height', 16)];
  if (box.join(' ') !== '0 0 24 24') {
    throw new CopyError(`${id}: it is drawn on ${box.join(' ')}, not the 24 px grid (DS-7.1).`);
  }
  return { body: drawing.body };
}

/**
 * Checks a set against its credit before any of its icons is copied (AC-FRONTEND-KIT-4): an
 * allowed license (D-350), and the same name, author and license as the set's own `info.json`.
 */
export function checkCredit(source: IconSource, credit: IconSetCredit | undefined): IconSetCredit {
  const { prefix } = source.data;
  const spdx = source.info.license.spdx ?? '';
  if (!(ALLOWED_LICENSES as readonly string[]).includes(spdx)) {
    throw new CopyError(
      `${prefix}: its license "${source.info.license.title}" is not one of ${ALLOWED_LICENSES.join(', ')} (D-350).`,
    );
  }
  if (credit === undefined) {
    throw new CopyError(`${prefix}: the set has no credit in src/credits/sets.ts (D-350).`);
  }
  const expected = {
    name: source.info.name,
    author: source.info.author.name,
    authorUrl: source.info.author.url,
    license: source.info.license.title,
    spdx,
    licenseUrl: source.info.license.url,
  };
  const actual = {
    name: credit.name,
    author: credit.author.name,
    authorUrl: credit.author.url,
    license: credit.license.title,
    spdx: credit.license.spdx,
    licenseUrl: credit.license.url,
  };
  for (const [key, value] of Object.entries(expected)) {
    const own = actual[key as keyof typeof actual];
    if (own !== value) {
      throw new CopyError(
        `${prefix}: the credit's ${key} is "${own}", but the set says "${String(value)}".`,
      );
    }
  }
  return credit;
}
