// What each app needs to be installed on a phone from the browser, as an app of its own (D-042,
// DS-5.9, DS-7.3): its icons in `public/`, its manifest, and the page's links to them. A test runs
// `appInstallProblems` on every app of `frontend/`, so an app is never made without them.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { APP_HOSTING, appsIn, type AppFamily } from './vercel-config.ts';

/** The install tile's color of each family (DS-5.9): neutral-50, neutral-950 and rose-600. */
export const TILE_COLORS: Readonly<Record<AppFamily, string>> = Object.freeze({
  customer: '#fdf8f5',
  staff: '#1c1619',
  partner: '#d6336c',
});

/** The brand's rose-600: the browser's bar, and the favicon's tile (DS-7.3). */
export const BRAND_COLOR = '#d6336c';

/** The longest name under an icon on the Home Screen (DS-5.9). */
export const HOME_NAME_MAX = 12;

/** The Customer app's name, on its icon and everywhere (DS-5.9). */
export const CUSTOMER_NAME = 'Beautinique';

/** Where the manifest is, from `public/` and from the page. */
export const MANIFEST_FILE = 'manifest.webmanifest';

/** The browser tab's icon (DS-7.3: a rose tile with a "B"). */
export const FAVICON_FILE = 'favicon.svg';

export interface InstallPng {
  path: string;
  size: number;
  /**
   * `opaque`: every pixel shows (iOS paints see-through parts black; a launcher crops a maskable
   * icon to its own shape). `shape`: only the shape counts (a push badge). `any`: either.
   */
  alpha: 'opaque' | 'shape' | 'any';
}

/** Each picture of `public/` an install needs, by its size. */
export const INSTALL_PNGS: readonly InstallPng[] = Object.freeze([
  { path: 'apple-touch-icon.png', size: 180, alpha: 'opaque' },
  { path: 'icons/icon-192.png', size: 192, alpha: 'any' },
  { path: 'icons/icon-512.png', size: 512, alpha: 'any' },
  { path: 'icons/icon-maskable-192.png', size: 192, alpha: 'opaque' },
  { path: 'icons/icon-maskable-512.png', size: 512, alpha: 'opaque' },
  { path: 'icons/badge-96.png', size: 96, alpha: 'shape' },
]);

/** The manifest's icons: the two sizes, plain and maskable (a launcher's own shape, DS-5.9). */
export const MANIFEST_ICONS = Object.freeze(
  (['any', 'maskable'] as const).flatMap((purpose) =>
    [192, 512].map((size) => ({
      src: `/icons/icon-${purpose === 'any' ? '' : 'maskable-'}${String(size)}.png`,
      sizes: `${String(size)}x${String(size)}`,
      type: 'image/png',
      purpose,
    })),
  ),
);

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface PngHeader {
  width: number;
  height: number;
  /** PNG's color type: 0 grey, 2 RGB, 3 palette, 4 grey and alpha, 6 RGB and alpha. */
  colorType: number;
}

/** A PNG's size and color type, from its first chunk; `undefined` when it is no PNG. */
export function pngHeaderOf(bytes: Buffer): PngHeader | undefined {
  if (bytes.length < 26 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return undefined;
  if (bytes.toString('latin1', 12, 16) !== 'IHDR') return undefined;
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes[25] ?? -1,
  };
}

function pngProblems(publicDir: string, png: InstallPng): string[] {
  const file = join(publicDir, png.path);
  if (!existsSync(file)) return [`public/${png.path} is missing`];
  const header = pngHeaderOf(readFileSync(file));
  if (header === undefined) return [`public/${png.path} is not a PNG`];
  const problems: string[] = [];
  if (header.width !== png.size || header.height !== png.size) {
    problems.push(
      `public/${png.path} is ${String(header.width)}x${String(header.height)}, not ${String(png.size)}x${String(png.size)}`,
    );
  }
  if (png.alpha === 'opaque' && ![0, 2].includes(header.colorType)) {
    problems.push(`public/${png.path} has see-through pixels; it must have none`);
  }
  if (png.alpha === 'shape' && ![4, 6].includes(header.colorType)) {
    problems.push(`public/${png.path} has no see-through pixels; a badge is a shape`);
  }
  return problems;
}

const valueOf = (record: Record<string, unknown>, key: string): unknown => record[key];

function manifestProblems(publicDir: string, family: AppFamily): string[] {
  const file = join(publicDir, MANIFEST_FILE);
  if (!existsSync(file)) return [`public/${MANIFEST_FILE} is missing`];
  let manifest: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return [`public/${MANIFEST_FILE} is not a JSON object`];
    }
    manifest = parsed as Record<string, unknown>;
  } catch {
    return [`public/${MANIFEST_FILE} is not JSON`];
  }
  const problems: string[] = [];
  const fixed: Record<string, string> = {
    id: '/',
    lang: 'en',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: TILE_COLORS[family],
    theme_color: BRAND_COLOR,
  };
  for (const [key, value] of Object.entries(fixed)) {
    const given = valueOf(manifest, key);
    if (given !== value)
      problems.push(`manifest ${key} is ${JSON.stringify(given)}, not "${value}"`);
  }
  const name = valueOf(manifest, 'name');
  const short = valueOf(manifest, 'short_name');
  if (family === 'customer') {
    if (name !== CUSTOMER_NAME)
      problems.push(`manifest name is ${JSON.stringify(name)}, not "${CUSTOMER_NAME}"`);
    if (short !== CUSTOMER_NAME) {
      problems.push(`manifest short_name is ${JSON.stringify(short)}, not "${CUSTOMER_NAME}"`);
    }
  } else {
    if (typeof name !== 'string' || !/^Beautinique [A-Z][A-Za-z ]+$/.test(name)) {
      problems.push(`manifest name is ${JSON.stringify(name)}, not "Beautinique <App>"`);
    }
    if (
      typeof short !== 'string' ||
      !/^BQ [A-Z][A-Za-z ]*$/.test(short) ||
      short.length > HOME_NAME_MAX
    ) {
      problems.push(
        `manifest short_name is ${JSON.stringify(short)}, not "BQ <App>" of ${String(HOME_NAME_MAX)} letters at most`,
      );
    }
  }
  const description = valueOf(manifest, 'description');
  if (typeof description !== 'string' || description.trim() === '') {
    problems.push('manifest description is empty');
  }
  if (JSON.stringify(valueOf(manifest, 'icons')) !== JSON.stringify(MANIFEST_ICONS)) {
    problems.push('manifest icons are not the 192 and 512 PNGs, plain and maskable');
  }
  return problems;
}

/** Each tag's attributes, as written: `<link rel="icon" href="/favicon.svg">` is `{ rel, href }`. */
function tagsOf(html: string, tag: string): Record<string, string>[] {
  const tags = html.match(new RegExp(`<${tag}\\b[^>]*>`, 'gi')) ?? [];
  return tags.map((text) =>
    Object.fromEntries(
      [...text.matchAll(/([a-z-]+)="([^"]*)"/gi)].map(([, key = '', value = '']) => [
        key.toLowerCase(),
        value,
      ]),
    ),
  );
}

function pageProblems(appDir: string): string[] {
  const file = join(appDir, 'index.html');
  if (!existsSync(file)) return ['index.html is missing'];
  const html = readFileSync(file, 'utf8');
  const links = tagsOf(html, 'link');
  const wanted: [string, string, string?][] = [
    ['icon', `/${FAVICON_FILE}`, 'image/svg+xml'],
    ['manifest', `/${MANIFEST_FILE}`],
    ['apple-touch-icon', '/apple-touch-icon.png'],
  ];
  const problems: string[] = [];
  for (const [rel, href, type] of wanted) {
    const link = links.find((one) => one['rel'] === rel);
    if (link?.['href'] !== href || (type !== undefined && link['type'] !== type)) {
      problems.push(
        `index.html has no <link rel="${rel}" href="${href}"${type === undefined ? '' : ` type="${type}"`}>`,
      );
    }
  }
  const theme = tagsOf(html, 'meta').find((one) => one['name'] === 'theme-color');
  if (theme?.['content']?.toLowerCase() !== BRAND_COLOR) {
    problems.push(`index.html has no <meta name="theme-color" content="${BRAND_COLOR}">`);
  }
  return problems;
}

function faviconProblems(publicDir: string): string[] {
  const file = join(publicDir, FAVICON_FILE);
  if (!existsSync(file)) return [`public/${FAVICON_FILE} is missing`];
  const svg = readFileSync(file, 'utf8');
  if (!svg.trimStart().startsWith('<svg')) return [`public/${FAVICON_FILE} is not an SVG`];
  return svg.toLowerCase().includes(BRAND_COLOR)
    ? []
    : [`public/${FAVICON_FILE} has no rose tile (${BRAND_COLOR})`];
}

/** A service worker's pictures (a push's icon and badge) are files of `public/`, or the push shows none. */
function workerProblems(publicDir: string): string[] {
  const file = join(publicDir, 'sw.js');
  if (!existsSync(file)) return [];
  const worker = readFileSync(file, 'utf8');
  return [...worker.matchAll(/['"](\/[^'"\s]+\.(?:png|svg))['"]/g)]
    .map(([, path = '']) => path)
    .filter((path) => !existsSync(join(publicDir, path)))
    .map((path) => `public/sw.js names ${path}, which public/ does not have`);
}

/** What one app lacks to be installed from the browser; empty when it has it all. */
export function installProblems(root: string, app: string): string[] {
  const hosting = APP_HOSTING[app];
  if (hosting === undefined) return [`${app} is not an app of APP_HOSTING`];
  const appDir = join(root, 'frontend', app);
  const publicDir = join(appDir, 'public');
  return [
    ...INSTALL_PNGS.flatMap((png) => pngProblems(publicDir, png)),
    ...faviconProblems(publicDir),
    ...manifestProblems(publicDir, hosting.family),
    ...pageProblems(appDir),
    ...workerProblems(publicDir),
  ];
}

/** Every app's problems, each named with its app. */
export function appInstallProblems(root: string): string[] {
  return appsIn(root).flatMap((app) =>
    installProblems(root, app).map((problem) => `${app}: ${problem}`),
  );
}
