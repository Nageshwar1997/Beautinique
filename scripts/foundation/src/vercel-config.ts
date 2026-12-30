// The one template of every app's Vercel project (docs/OPERATIONS.md §3 rule 3, SR-002, SR-005,
// SR-089, D-480, D-505): `npm run apps:vercel` writes `frontend/<app>/vercel.json` for each app
// folder there is, and a test keeps the committed files equal to it. Vercel reads the file from the
// project's root folder (`frontend/<app>`).
//
// The file has `routes` alone: Vercel takes no `routes` with `headers` or `rewrites` in one file,
// and only a route can set a request header from an env (`transforms`). Their order is the order
// Vercel runs them: `/api` to the gateway with the app's secret header, then the headers of every
// answer, then the app's page for every path with no dot. A path with a dot is a file: Vercel
// serves it from the build, or 404 (`handle` is not for vercel.json, Vercel's own types say).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { RouteInput } from '@vercel/routing-utils';

import { LIVE_GATEWAY_ORIGIN } from '../../../packages/frontend/app-shell/src/hosting.ts';
import { THEME_BOOT_SCRIPT_HASH } from '../../../packages/frontend/app-shell/src/theme-boot.ts';

/** An app's family (DS-5.9): what the search engines may see. */
export type AppFamily = 'customer' | 'partner' | 'staff';

export interface AppHosting {
  /** The project's one address on Vercel, which never changes (D-481). */
  host: string;
  family: AppFamily;
  /** What its pages call besides their own host and `/wake` (SR-005); left out, nothing. */
  connect?: readonly string[];
}

/**
 * The bucket of the private files (OT-26, D-420): an app whose pages upload sends them straight
 * there. The bucket's own path and never the whole host, which is every customer's of B2 (SR-005).
 */
export const LIVE_STORAGE_URL = 'https://s3.eu-central-003.backblazeb2.com/bq-media-private/';

/** Every app: its Vercel address (docs/OPERATIONS.md §3 rule 3) and family. */
export const APP_HOSTING: Readonly<Record<string, AppHosting>> = Object.freeze({
  admin: { host: 'beautinique-admin.vercel.app', family: 'staff' },
  creator: { host: 'beautinique-creator.vercel.app', family: 'partner' },
  customer: { host: 'beautinique-customer.vercel.app', family: 'customer' },
  delivery: { host: 'beautinique-delivery.vercel.app', family: 'partner' },
  finance: { host: 'beautinique-finance.vercel.app', family: 'staff' },
  'growth-studio': { host: 'beautinique-growth-studio.vercel.app', family: 'staff' },
  'logistics-ops': { host: 'beautinique-logistics.vercel.app', family: 'staff' },
  master: { host: 'beautinique-master.vercel.app', family: 'staff' },
  seller: {
    host: 'beautinique-seller.vercel.app',
    family: 'partner',
    // The documents of an application (D-552).
    connect: [LIVE_STORAGE_URL],
  },
  'super-admin': { host: 'beautinique-super-admin.vercel.app', family: 'staff' },
  'support-desk': { host: 'beautinique-support-desk.vercel.app', family: 'staff' },
});

/** The env of each Vercel project that holds its app's value of `GATEWAY_APP_SECRETS`. */
export const EDGE_SECRET_ENV = 'BQ_EDGE_SECRET';

/** The header the gateway checks (SR-002); `backend/gateway/src/edge.ts` has the same name. */
export const EDGE_SECRET_HEADER = 'x-beautinique-edge';

/** `/wake`, the one gateway URL an app calls itself (SR-089). */
export const WAKE_URL = `${LIVE_GATEWAY_ORIGIN}/wake`;

/** The file's name in each app's folder. */
export const VERCEL_FILE = 'vercel.json';

/** Every browser feature an app could ask for, all off (SR-005); an app that needs one opens it for `self` only (SR-001). */
const PERMISSIONS = [
  'accelerometer',
  'autoplay',
  'camera',
  'display-capture',
  'encrypted-media',
  'fullscreen',
  'geolocation',
  'gyroscope',
  'magnetometer',
  'microphone',
  'midi',
  'payment',
  'picture-in-picture',
  'publickey-credentials-get',
  'screen-wake-lock',
  'serial',
  'usb',
  'xr-spatial-tracking',
];

/**
 * The `<style>` elements react-aria adds by itself (`usePress` once a document, `usePreventScroll`
 * on iOS), as it writes them. A static host has no nonce for them, so the CSP allows these exact
 * texts by their hash; a test checks that the installed react-aria still writes them.
 */
export const REACT_ARIA_STYLES: readonly string[] = Object.freeze([
  '@layer {\n  [data-react-aria-pressable] {\n    touch-action: pan-x pan-y pinch-zoom;\n  }\n}',
  '@layer {\n  * {\n    overscroll-behavior: contain;\n  }\n}',
]);

/** A CSP hash source of an inline text (CSP Level 3). */
export const cspHashOf = (text: string): string =>
  `sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}`;

/**
 * The app's CSP (SR-005, SR-089): its own files, the theme script and react-aria's two styles by
 * their hash, `/wake`, and what else the app's pages call (`connect`).
 */
export function contentSecurityPolicy(
  wakeUrl: string = WAKE_URL,
  connect: readonly string[] = [],
): string {
  return [
    "default-src 'self'",
    `script-src 'self' '${THEME_BOOT_SCRIPT_HASH}'`,
    `style-src 'self' ${REACT_ARIA_STYLES.map((text) => `'${cspHashOf(text)}'`).join(' ')}`,
    "img-src 'self'",
    "font-src 'self'",
    `connect-src ${["'self'", wakeUrl, ...connect].join(' ')}`,
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; ');
}

/**
 * The families whose pages search engines may show. None yet: Customer's have no products and no
 * legal pages, so they wait till those are there (D-542 rule 5, `16-app-customer` ST-5).
 */
const SEARCHABLE: ReadonlySet<AppFamily> = new Set();

/** The headers of every answer of the app. */
export function securityHeaders(
  family: AppFamily,
  wakeUrl: string = WAKE_URL,
  connect: readonly string[] = [],
) {
  return {
    'Content-Security-Policy': contentSecurityPolicy(wakeUrl, connect),
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': PERMISSIONS.map((feature) => `${feature}=()`).join(', '),
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    // Staff and partner apps are a sign-in; Customer's pages wait for what they are to show.
    ...(SEARCHABLE.has(family) ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }),
  };
}

/** The npm of `devEngines`, which Vercel's own npm is not. */
export function npmVersionOf(root: string): string {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    devEngines?: { packageManager?: { version?: string } };
  };
  const version = pkg.devEngines?.packageManager?.version;
  if (version === undefined)
    throw new Error('package.json has no devEngines.packageManager.version');
  return version;
}

/** Vercel's build machine sets npm's `cache-dir`, which npm warns about as an unknown key. */
const NPM_CACHE_DIR_UNSET = 'unset npm_config_cache_dir NPM_CONFIG_CACHE_DIR';

/** The part of a `vercel.json` the template writes. */
export interface VercelConfig {
  $schema: string;
  framework: null;
  installCommand: string;
  buildCommand: string;
  outputDirectory: string;
  git: { deploymentEnabled: Record<string, boolean> };
  routes: RouteInput[];
}

/** One app's `vercel.json`. */
export function vercelConfig(app: string, npmVersion: string): VercelConfig {
  const hosting = APP_HOSTING[app];
  if (hosting === undefined) throw new Error(`${app} is not an app of APP_HOSTING`);
  return {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: null,
    // The whole repository installs and builds from its root, with turbo for the app and its packages.
    // The npm is a range (`>=12.2.3 <13`, D-458), quoted: a shell takes a bare `>` or `<` as a redirect.
    // Vercel's build machine names a `cache-dir` that npm does not know and warns about: it goes
    // first. Turbo runs from node_modules, not through npx, which hands npm's config to every task.
    // Turbo's check of the project's env keys is off: no app's build reads the environment, and the
    // only key, the edge secret, is the router's (D-505), kept out of every build task.
    installCommand: `cd ../.. && ${NPM_CACHE_DIR_UNSET} && npm install --global "npm@${npmVersion}" && npm ci --include=dev --ignore-scripts`,
    buildCommand: `cd ../.. && ${NPM_CACHE_DIR_UNSET} && TURBO_PLATFORM_ENV_DISABLED=1 node_modules/.bin/turbo run build --filter=@beautinique/app-${app}`,
    outputDirectory: 'dist',
    // A deploy only from `release` (D-505): no preview of any other branch.
    git: { deploymentEnabled: { '**': false, release: true } },
    routes: [
      {
        src: '/api/(.*)',
        dest: `${LIVE_GATEWAY_ORIGIN}/api/$1`,
        transforms: [
          {
            type: 'request.headers',
            op: 'set',
            target: { key: EDGE_SECRET_HEADER },
            args: `$${EDGE_SECRET_ENV}`,
            env: [EDGE_SECRET_ENV],
          },
        ],
      },
      {
        src: '/(.*)',
        headers: securityHeaders(hosting.family, WAKE_URL, hosting.connect),
        continue: true,
      },
      // Vite's files carry their hash in the name: a new build has new names.
      {
        src: '/assets/(.*)',
        headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
        continue: true,
      },
      // The app's pages have no dot in their paths; a missing script stays a 404, never the page.
      { src: '/[^.]*', dest: '/index.html' },
    ],
  };
}

/** The apps there are: each folder of `frontend/` that is an app of APP_HOSTING. */
export function appsIn(root: string): string[] {
  return Object.keys(APP_HOSTING).filter((app) =>
    existsSync(join(root, 'frontend', app, 'package.json')),
  );
}

/** The text of an app's file, as `npm run apps:vercel` writes it. */
export function vercelFileText(app: string, npmVersion: string): string {
  return `${JSON.stringify(vercelConfig(app, npmVersion), null, 2)}\n`;
}

/** Writes every app's file; what changed. */
export function writeVercelFiles(root: string): { app: string; changed: boolean }[] {
  const npmVersion = npmVersionOf(root);
  return appsIn(root).map((app) => {
    const file = join(root, 'frontend', app, VERCEL_FILE);
    const text = vercelFileText(app, npmVersion);
    const changed = !existsSync(file) || readFileSync(file, 'utf8') !== text;
    if (changed) writeFileSync(file, text);
    return { app, changed };
  });
}

/** The env keys the Vercel projects read (the table of live env keys, docs/OPERATIONS.md §4). */
export function vercelEnvKeys(root: string): string[] {
  return appsIn(root).length > 0 ? [EDGE_SECRET_ENV] : [];
}
