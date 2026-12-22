import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import {
  appInstallProblems,
  HOME_NAME_MAX,
  installProblems,
  MANIFEST_ICONS,
  pngHeaderOf,
  TILE_COLORS,
} from '../src/app-install.ts';
import { ROOT } from '../src/constants/paths.ts';

/** The first bytes of a PNG: enough for `pngHeaderOf`. */
function pngBytes(width: number, height: number, colorType: number): Buffer {
  const header = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header, 0);
  header.writeUInt32BE(13, 8);
  header.write('IHDR', 12, 'latin1');
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  header[24] = 8;
  header[25] = colorType;
  return header;
}

describe("each app's install from the browser (D-042, DS-5.9, DS-7.3)", () => {
  const roots: string[] = [];

  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  /** A root with Master's own files as `app`; the test then changes what it checks. */
  function rootWith(app = 'master') {
    const root = mkdtempSync(join(tmpdir(), 'bq-install-'));
    roots.push(root);
    const appDir = join(root, 'frontend', app);
    mkdirSync(appDir, { recursive: true });
    writeFileSync(join(appDir, 'package.json'), '{}');
    cpSync(join(ROOT, 'frontend/master/index.html'), join(appDir, 'index.html'));
    cpSync(join(ROOT, 'frontend/master/public'), join(appDir, 'public'), { recursive: true });
    const manifestFile = join(appDir, 'public/manifest.webmanifest');
    const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as Record<string, unknown>;
    const write = (path: string, content: string | Buffer) => {
      writeFileSync(join(appDir, path), content);
    };
    const patchManifest = (changes: Record<string, unknown>) => {
      write('public/manifest.webmanifest', JSON.stringify({ ...manifest, ...changes }));
    };
    return { root, appDir, write, patchManifest };
  }

  test('every app of the repository has what an install needs', () => {
    expect(appInstallProblems(ROOT)).toEqual([]);
  });

  test("Master's own files, copied, have no problem", () => {
    const { root } = rootWith();
    expect(installProblems(root, 'master')).toEqual([]);
  });

  test('a picture that is missing, of the wrong size, or see-through where it must not be', () => {
    const { root, appDir, write } = rootWith();
    rmSync(join(appDir, 'public/icons/icon-512.png'));
    write('public/icons/icon-maskable-192.png', pngBytes(100, 100, 6));
    write('public/apple-touch-icon.png', 'not a picture');
    write('public/icons/badge-96.png', pngBytes(96, 96, 2));
    expect(installProblems(root, 'master')).toEqual([
      'public/apple-touch-icon.png is not a PNG',
      'public/icons/icon-512.png is missing',
      'public/icons/icon-maskable-192.png is 100x100, not 192x192',
      'public/icons/icon-maskable-192.png has see-through pixels; it must have none',
      'public/icons/badge-96.png has no see-through pixels; a badge is a shape',
    ]);
  });

  test("the manifest: the family's tile, the brand's bar, a Home Screen name of 12 letters", () => {
    const { root, patchManifest } = rootWith('super-admin');
    patchManifest({
      short_name: 'BQ Super Admin',
      background_color: TILE_COLORS.partner,
      theme_color: '#000000',
      lang: undefined,
      icons: MANIFEST_ICONS.slice(0, 2),
    });
    expect('BQ Super Admin'.length).toBeGreaterThan(HOME_NAME_MAX);
    expect(installProblems(root, 'super-admin')).toEqual([
      'manifest lang is undefined, not "en"',
      `manifest background_color is "${TILE_COLORS.partner}", not "${TILE_COLORS.staff}"`,
      'manifest theme_color is "#000000", not "#d6336c"',
      'manifest short_name is "BQ Super Admin", not "BQ <App>" of 12 letters at most',
      'manifest icons are not the 192 and 512 PNGs, plain and maskable',
    ]);
  });

  test('Customer is "Beautinique" on its icon, on an ivory tile; a partner app on a rose one', () => {
    const customer = rootWith('customer');
    customer.patchManifest({ background_color: TILE_COLORS.customer });
    expect(installProblems(customer.root, 'customer')).toEqual([
      'manifest name is "Beautinique Master", not "Beautinique"',
      'manifest short_name is "BQ Master", not "Beautinique"',
    ]);
    customer.patchManifest({
      name: 'Beautinique',
      short_name: 'Beautinique',
      background_color: TILE_COLORS.customer,
    });
    expect(installProblems(customer.root, 'customer')).toEqual([]);

    const seller = rootWith('seller');
    seller.patchManifest({ name: 'Beautinique Seller', short_name: 'BQ Seller' });
    expect(installProblems(seller.root, 'seller')).toEqual([
      `manifest background_color is "${TILE_COLORS.staff}", not "${TILE_COLORS.partner}"`,
    ]);
  });

  test("the page's links, the favicon's rose tile, and a push picture that public/ has", () => {
    const { root, write } = rootWith();
    write(
      'index.html',
      '<html><head><link rel="icon" href="/favicon.svg"><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#D6336C"></head></html>',
    );
    write(
      'public/favicon.svg',
      '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#000"/></svg>',
    );
    write(
      'public/sw.js',
      "const ICON_URL = '/icon.svg';\nconst BADGE_URL = '/icons/badge-96.png';\n",
    );
    expect(installProblems(root, 'master')).toEqual([
      'public/favicon.svg has no rose tile (#d6336c)',
      'index.html has no <link rel="icon" href="/favicon.svg" type="image/svg+xml">',
      'index.html has no <link rel="apple-touch-icon" href="/apple-touch-icon.png">',
      'public/sw.js names /icon.svg, which public/ does not have',
    ]);
  });

  test("a PNG's header, and what is not one", () => {
    expect(pngHeaderOf(pngBytes(180, 180, 2))).toEqual({ width: 180, height: 180, colorType: 2 });
    expect(pngHeaderOf(Buffer.from('GIF89a'))).toBeUndefined();
    expect(
      pngHeaderOf(readFileSync(join(ROOT, 'frontend/master/public/icons/badge-96.png'))),
    ).toEqual({
      width: 96,
      height: 96,
      colorType: 6,
    });
    expect(installProblems(ROOT, 'no-such-app')).toEqual([
      'no-such-app is not an app of APP_HOSTING',
    ]);
  });
});
