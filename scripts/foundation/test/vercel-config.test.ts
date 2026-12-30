import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import {
  THEME_BOOT_SCRIPT,
  THEME_BOOT_SCRIPT_HASH,
} from '../../../packages/frontend/app-shell/src/theme-boot.ts';
import { APPS } from '../../../packages/shared/contracts/src/constants/apps.ts';
import { ROOT } from '../src/constants/paths.ts';
import { keyValues, parseEnvExample, type Section } from '../src/env-files.ts';
import {
  APP_HOSTING,
  EDGE_SECRET_ENV,
  EDGE_SECRET_HEADER,
  LIVE_STORAGE_URL,
  VERCEL_FILE,
  REACT_ARIA_STYLES,
  WAKE_URL,
  appsIn,
  contentSecurityPolicy,
  cspHashOf,
  npmVersionOf,
  vercelConfig,
  vercelEnvKeys,
  vercelFileText,
  writeVercelFiles,
} from '../src/vercel-config.ts';
import { resolveRoute, vercelRoutes } from '../src/vercel-routes.ts';

const NPM = npmVersionOf(ROOT);
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

describe('the Vercel template (SR-002, SR-005, D-505)', () => {
  test('every app of the contracts, at the address of docs/OPERATIONS.md §3 rule 3', () => {
    expect(Object.keys(APP_HOSTING).sort()).toEqual([...APPS].sort());
    const operations = read('docs/OPERATIONS.md');
    for (const [app, { host }] of Object.entries(APP_HOSTING)) {
      expect(operations, app).toContain(`${app} \`https://${host}\``);
    }
  });

  test("the gateway's own header name, and the theme script's own hash", () => {
    expect(read('backend/gateway/src/edge.ts')).toContain(
      `export const EDGE_SECRET_HEADER = '${EDGE_SECRET_HEADER}';`,
    );
    const hash = createHash('sha256').update(THEME_BOOT_SCRIPT).digest('base64');
    expect(THEME_BOOT_SCRIPT_HASH).toBe(`sha256-${hash}`);
  });

  test('every app folder has its file, equal to the template (`npm run apps:vercel`)', () => {
    const apps = appsIn(ROOT);
    expect(apps).toContain('master');
    for (const app of apps) {
      expect(read(`frontend/${app}/${VERCEL_FILE}`), `run npm run apps:vercel (${app})`).toBe(
        vercelFileText(app, NPM),
      );
    }
  });

  test("installs with the npm of devEngines without the cache-dir key, builds with turbo's binary, deploys release alone", () => {
    const config = vercelConfig('master', NPM);
    expect(config.installCommand).toBe(
      `cd ../.. && unset npm_config_cache_dir NPM_CONFIG_CACHE_DIR && npm install --global "npm@${NPM}" && npm ci --include=dev --ignore-scripts`,
    );
    expect(config.buildCommand).toBe(
      'cd ../.. && unset npm_config_cache_dir NPM_CONFIG_CACHE_DIR && TURBO_PLATFORM_ENV_DISABLED=1 node_modules/.bin/turbo run build --filter=@beautinique/app-master',
    );
    expect(config.git.deploymentEnabled).toEqual({ '**': false, release: true });
  });

  test("the CSP allows its own files, the theme script, react-aria's styles and the exact /wake alone", () => {
    const csp = contentSecurityPolicy();
    expect(csp.split('; ')).toEqual([
      "default-src 'self'",
      `script-src 'self' '${THEME_BOOT_SCRIPT_HASH}'`,
      `style-src 'self' ${REACT_ARIA_STYLES.map((text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`).join(' ')}`,
      "img-src 'self'",
      "font-src 'self'",
      "connect-src 'self' https://bq-live.onrender.com/wake",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ]);
    expect(WAKE_URL).toBe('https://bq-live.onrender.com/wake');
    expect(csp).not.toMatch(/\*|unsafe/);
  });

  test('SR-005: Seller alone may send files to the bucket of the private files, and nothing else of its host', () => {
    const connectOf = (app: string) =>
      Object.values(vercelConfig(app, NPM).routes)
        .flatMap((route) => ('headers' in route ? [route.headers['Content-Security-Policy']] : []))
        .find((csp) => csp !== undefined)
        ?.split('; ')
        .find((directive) => directive.startsWith('connect-src'));
    // A path with a slash at its end is that folder; without a path it would be all of B2.
    expect(LIVE_STORAGE_URL).toMatch(/^https:\/\/s3\.[a-z0-9-]+\.backblazeb2\.com\/[a-z0-9-]+\/$/);
    expect(connectOf('seller')).toBe(`connect-src 'self' ${WAKE_URL} ${LIVE_STORAGE_URL}`);
    for (const app of Object.keys(APP_HOSTING).filter((name) => name !== 'seller')) {
      expect(connectOf(app), app).toBe(`connect-src 'self' ${WAKE_URL}`);
    }
  });

  test('react-aria still writes the two styles the CSP allows by their hash', () => {
    // Its own `<style>` texts, from the installed react-aria: a template with its constants filled.
    const written = ['interactions/usePress.mjs', 'overlays/usePreventScroll.mjs'].flatMap(
      (path) => {
        const source = read(`node_modules/react-aria/dist/private/${path}`).replaceAll(
          '\r\n',
          '\n',
        );
        const constants = new Map(
          [...source.matchAll(/const ([\w$]+) = '([^']*)';/g)].map((match) => [match[1], match[2]]),
        );
        return [...source.matchAll(/style\.textContent = `([^`]*)`\.trim\(\)/g)].map((match) =>
          (match[1] ?? '')
            .replace(/\$\{([\w$]+)\}/g, (_, name: string) => constants.get(name) ?? `<${name}>`)
            .trim(),
        );
      },
    );
    expect(written).toEqual([...REACT_ARIA_STYLES]);
    expect(cspHashOf('a')).toBe(`sha256-${createHash('sha256').update('a').digest('base64')}`);
  });

  test("the Vercel projects read the secret's env, once there is an app", () => {
    expect(vercelEnvKeys(ROOT)).toEqual([EDGE_SECRET_ENV]);
  });

  test("every app's .env.example names the secret's env for live, and leaves it empty on the laptop", () => {
    const apps = appsIn(ROOT);
    expect(apps).toContain('master');
    for (const app of apps) {
      const { sections, problems } = parseEnvExample(read(`frontend/${app}/.env.example`));
      expect(problems, app).toEqual([]);
      const valueIn = (section: Section) =>
        new Map(keyValues(sections[section])).get(EDGE_SECRET_ENV);
      expect(valueIn('PRODUCTION'), app).toMatch(/^<.+>$/);
      // On the laptop and in the E2E the app's secret is the gateway's alone: never a second copy.
      expect(valueIn('DEVELOPMENT'), app).toBe('');
      expect(valueIn('TEST'), app).toBe('');
    }
  });
});

describe('what Vercel runs, by its own routing library', () => {
  const routes = vercelRoutes(vercelConfig('master', NPM));
  const files = new Set(['/index.html', '/assets/index-abc.js', '/.well-known/security.txt']);
  const get = (pathname: string, search = '') =>
    resolveRoute(routes, { pathname, search }, (path) => files.has(path), {
      [EDGE_SECRET_ENV]: 'the-master-secret',
    });

  test('/api goes to the gateway first, with the secret header set over any the browser sent', () => {
    expect(get('/api/v1/identity/me', '?a=1')).toEqual({
      kind: 'proxy',
      url: 'https://bq-live.onrender.com/api/v1/identity/me?a=1',
      requestHeaders: { [EDGE_SECRET_HEADER]: 'the-master-secret' },
      headers: {},
    });
  });

  test('every page is the app, with the security headers', () => {
    for (const path of ['/', '/sign-in', '/account/security', '/help']) {
      const result = get(path);
      expect(result.kind, path).toBe('file');
      if (result.kind !== 'file') continue;
      expect(result.path).toBe('/index.html');
      expect(result.headers['content-security-policy']).toBe(contentSecurityPolicy());
      expect(result.headers['x-frame-options']).toBe('DENY');
      expect(result.headers['x-robots-tag']).toBe('noindex, nofollow');
      expect(result.headers['strict-transport-security']).toMatch(/^max-age=\d+/);
      expect(result.headers['cache-control']).toBeUndefined();
    }
  });

  test('a file of the build is itself; a hashed asset is kept for a year', () => {
    expect(get('/.well-known/security.txt')).toMatchObject({
      kind: 'file',
      path: '/.well-known/security.txt',
    });
    expect(get('/assets/index-abc.js')).toMatchObject({
      kind: 'file',
      headers: { 'cache-control': 'public, max-age=31536000, immutable' },
    });
  });

  test('a path with a dot is a file: a missing one is 404, never the app in its place', () => {
    expect(get('/assets/gone.js')).toMatchObject({ kind: 'status', status: 404 });
    expect(get('/.well-known/other')).toMatchObject({ kind: 'status', status: 404 });
    expect(get('/favicon.ico')).toMatchObject({ kind: 'status', status: 404 });
    expect(get('/assets/index-abc.js').headers['content-security-policy']).toBe(
      contentSecurityPolicy(),
    );
  });

  test("no app's pages are for search engines yet, Customer's too (D-542 rule 5)", () => {
    const customer = resolveRoute(
      vercelRoutes(vercelConfig('customer', NPM)),
      { pathname: '/' },
      (path) => path === '/index.html',
    );
    expect(customer.headers['x-robots-tag']).toBe('noindex, nofollow');
  });

  test('Vercel would refuse routes with the newer keys, or a bad pattern', () => {
    expect(() => vercelRoutes({ routes: [], headers: [] })).toThrow(/routes cannot be used/);
    expect(() => vercelRoutes({ routes: [{ src: '/(' }] })).toThrow();
    expect(() => vercelRoutes({ routes: [{ handle: 'filesystem' } as never] })).toThrow(/handle/);
    expect(() => vercelConfig('nope', NPM)).toThrow(/not an app/);
  });
});

describe('writeVercelFiles', () => {
  let root: string | undefined;
  afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true });
  });

  test('writes the file of each app folder, and leaves a file that is the same', () => {
    root = mkdtempSync(join(tmpdir(), 'bq-vercel-'));
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ devEngines: { packageManager: { version: '>=12.2.3 <13' } } }),
    );
    mkdirSync(join(root, 'frontend', 'master'), { recursive: true });
    writeFileSync(join(root, 'frontend', 'master', 'package.json'), '{}');
    mkdirSync(join(root, 'frontend', 'not-an-app'), { recursive: true });
    expect(writeVercelFiles(root)).toEqual([{ app: 'master', changed: true }]);
    expect(writeVercelFiles(root)).toEqual([{ app: 'master', changed: false }]);
    const written = readFileSync(join(root, 'frontend', 'master', VERCEL_FILE), 'utf8');
    expect(written).toBe(vercelFileText('master', '>=12.2.3 <13'));
    // The range reaches the shell quoted, or `>` and `<` would be redirects.
    const { installCommand } = JSON.parse(written) as { installCommand: string };
    expect(installCommand).toContain('npm install --global "npm@>=12.2.3 <13"');
  });

  test('a root with no app has no Vercel key, and package.json must name its npm', () => {
    root = mkdtempSync(join(tmpdir(), 'bq-vercel-'));
    writeFileSync(join(root, 'package.json'), '{}');
    expect(vercelEnvKeys(root)).toEqual([]);
    expect(() => npmVersionOf(root ?? '')).toThrow(/devEngines/);
  });
});
