// The app's Vite build: `import { themeBoot, securityTxt, gatewayProxy } from
// '@beautinique/frontend-app-shell/vite'`, or `dashboardAppConfig`, the whole config of
// a staff or a partner app.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { systemClock, type Clock } from '@beautinique/shared-clock';

import {
  LAPTOP_GATEWAY_ORIGIN,
  LIVE_GATEWAY_ORIGIN,
  SECURITY_REPORT_URL,
  SECURITY_TXT_PATH,
} from './hosting.ts';
import { THEME_BOOT_SCRIPT, THEME_BOOT_SCRIPT_HASH } from './theme-boot.ts';

export {
  LAPTOP_GATEWAY_ORIGIN,
  LIVE_GATEWAY_ORIGIN,
  SECURITY_REPORT_URL,
  SECURITY_TXT_PATH,
  THEME_BOOT_SCRIPT,
  THEME_BOOT_SCRIPT_HASH,
};

/** The part of a Vite plugin this one uses; Vite reads it as its own `Plugin`. */
export interface ThemeBootPlugin {
  name: string;
  transformIndexHtml: {
    order: 'pre';
    handler: () => { tag: 'script'; children: string; injectTo: 'head-prepend' }[];
  };
}

/**
 * Puts the theme script first in <head>, inline, so it runs before the CSS draws. The app's CSP
 * allows it with `THEME_BOOT_SCRIPT_HASH` (SR-005).
 */
export function themeBoot(): ThemeBootPlugin {
  return {
    name: 'beautinique-theme-boot',
    transformIndexHtml: {
      order: 'pre',
      handler: () => [{ tag: 'script', children: THEME_BOOT_SCRIPT, injectTo: 'head-prepend' }],
    },
  };
}

/** Where `security.txt` goes in the build (RFC 9116, SR-103). */
export const SECURITY_TXT_FILE = SECURITY_TXT_PATH.slice(1);

/** Its `Expires`: a year less a day after the build, since RFC 9116 asks for less than a year. */
export const SECURITY_TXT_DAYS = 364;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SecurityTxtOptions {
  /** `Contact`: where a security problem is reported (D-505). @default SECURITY_REPORT_URL */
  contact?: string;
  /** The app's one address, without `https://`, for `Canonical`. */
  host: string;
  /** The build's moment. @default systemClock */
  clock?: Clock;
}

/** The file's text: `Contact`, `Expires` and `Canonical`, one per line. */
export function securityTxtText({
  contact = SECURITY_REPORT_URL,
  host,
  clock = systemClock,
}: SecurityTxtOptions): string {
  const expires = new Date(clock.now().getTime() + SECURITY_TXT_DAYS * DAY_MS).toISOString();
  return [
    `Contact: ${contact}`,
    `Expires: ${expires}`,
    `Canonical: https://${host}/${SECURITY_TXT_FILE}`,
    '',
  ].join('\n');
}

/** The part of a Vite plugin this one uses. */
export interface SecurityTxtPlugin {
  name: string;
  apply: 'build';
  generateBundle: (this: {
    emitFile: (file: { type: 'asset'; fileName: string; source: string }) => string;
  }) => void;
}

/**
 * Writes `/.well-known/security.txt` into every build (SR-103), so its `Expires` moves on with each
 * deploy and never needs a hand.
 */
export function securityTxt(options: SecurityTxtOptions): SecurityTxtPlugin {
  return {
    name: 'beautinique-security-txt',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: SECURITY_TXT_FILE,
        source: securityTxtText(options),
      });
    },
  };
}

/** The header that tells the gateway which app a request comes from (SR-002, D-480). */
export const EDGE_SECRET_HEADER = 'x-beautinique-edge';

export interface GatewayProxyOptions {
  /** The app's name in the contracts: `master`. */
  app: string;
  /** The gateway's `.env.development`, whose `GATEWAY_APP_SECRETS` holds this app's value. */
  envFile: string;
  /** The laptop's gateway. @default LAPTOP_GATEWAY_ORIGIN */
  target?: string;
  /** Reads the file; for tests. */
  readFile?: (path: string) => string;
}

/** One path of the Vite dev server's proxy. */
export interface GatewayProxyTarget {
  target: string;
  changeOrigin: false;
  headers: Record<string, string>;
}

/** The Vite dev server's proxy, `/api` alone: what Vercel's rewrite does live, on the laptop. */
export type GatewayProxy = Record<string, GatewayProxyTarget>;

/**
 * The laptop's `/api`: the dev server sends it to the gateway with the app's secret header, as the
 * Vercel template does live (D-505). The value is read from the gateway's own `.env.development`,
 * so it is written in one place. Only for `vite` (serve), never for a build.
 */
export function gatewayProxy({
  app,
  envFile,
  target = LAPTOP_GATEWAY_ORIGIN,
  readFile = (path) => readFileSync(path, 'utf8'),
}: GatewayProxyOptions): GatewayProxy {
  let text: string;
  try {
    text = readFile(envFile);
  } catch {
    throw new Error(
      `${envFile} cannot be read: \`npm run setup\` makes it from the gateway's .env.example.`,
    );
  }
  const line = text.split(/\r?\n/).find((one) => one.startsWith('GATEWAY_APP_SECRETS='));
  const raw = (line ?? '').slice('GATEWAY_APP_SECRETS='.length).trim();
  // While setup's `<...>` is still there the file holds no value at all. During a change of the
  // secret the app is named twice, the new value first: that one is sent.
  const value = raw.startsWith('<')
    ? undefined
    : raw
        .split(',')
        .map((pair) => pair.trim())
        .find((pair) => pair.startsWith(`${app}=`))
        ?.slice(app.length + 1);
  if (value === undefined || value === '') {
    throw new Error(
      `GATEWAY_APP_SECRETS in ${envFile} has no value for ${app}: fill it in (the gateway's .env.example says how).`,
    );
  }
  return { '/api': { target, changeOrigin: false, headers: { [EDGE_SECRET_HEADER]: value } } };
}

export interface DashboardAppConfigOptions {
  /** The app's name in the contracts: `master`. */
  app: string;
  /** The app's one address, without `https://`. */
  host: string;
  /** `import.meta.url` of the app's `vite.config.ts`, in `frontend/<app>/`. */
  configUrl: string;
  /** Vite's command: `serve` is the laptop's dev server. */
  command: 'build' | 'serve';
  /** The gateway of a build. @default the environment's `BQ_GATEWAY_ORIGIN`, else live's */
  gatewayOrigin?: string;
  /** Reads a file; for tests. */
  readFile?: (path: string) => string;
}

/** A dashboard app's Vite config, without the plugins of React and Tailwind. */
export interface DashboardAppConfig {
  plugins: [ThemeBootPlugin, SecurityTxtPlugin];
  define: { __BQ_APP_VERSION__: string; __BQ_WAKE_URL__: string };
  build: { target: 'es2024'; sourcemap: false; chunkSizeWarningLimit: number };
  server: { proxy?: GatewayProxy };
}

/**
 * The Vite config of every staff and partner app (D-505, D-550, D-551); the app adds React's and
 * Tailwind's plugins.
 * The laptop's `npm run dev` sends `/api` to its gateway with this app's secret, as Vercel's rewrite
 * does live. A build calls live's gateway on Render, or the one `BQ_GATEWAY_ORIGIN` names (the E2E's,
 * on the laptop and in CI). `/wake` is always called on the gateway itself (SR-089).
 */
export function dashboardAppConfig({
  app,
  host,
  configUrl,
  command,
  gatewayOrigin = process.env['BQ_GATEWAY_ORIGIN'] ?? LIVE_GATEWAY_ORIGIN,
  readFile = (path) => readFileSync(path, 'utf8'),
}: DashboardAppConfigOptions): DashboardAppConfig {
  const pathOf = (path: string) => fileURLToPath(new URL(path, configUrl));
  const { version } = JSON.parse(readFile(pathOf('package.json'))) as { version: string };
  const gateway = command === 'serve' ? LAPTOP_GATEWAY_ORIGIN : gatewayOrigin;
  return {
    plugins: [themeBoot(), securityTxt({ host })],
    define: {
      __BQ_APP_VERSION__: JSON.stringify(version),
      __BQ_WAKE_URL__: JSON.stringify(`${gateway}/wake`),
    },
    // The first load is one chunk (about 1 MB, 320 KB gzip): split into vendor chunks it gzips
    // larger and pulls motion's lazy features into the first load. Its limit is DS-10.9's gzip
    // budget, checked by `npm run apps:budget`; Vite's own 500 kB warning only flags a chunk far
    // past today's.
    build: { target: 'es2024', sourcemap: false, chunkSizeWarningLimit: 1_200 },
    server:
      command === 'serve'
        ? {
            proxy: gatewayProxy({
              app,
              envFile: pathOf('../../backend/gateway/.env.development'),
              readFile,
            }),
          }
        : {},
  };
}
