import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  EDGE_SECRET_HEADER,
  LAPTOP_GATEWAY_ORIGIN,
  LIVE_GATEWAY_ORIGIN,
  dashboardAppConfig,
} from '../src/vite.ts';

// The repository's shape: the app in `frontend/<app>`, the gateway's env in `backend/gateway`.
const ROOT = new URL('file:///C:/repo/');
const CONFIG_URL = new URL('frontend/admin/vite.config.ts', ROOT).href;
const PACKAGE = fileURLToPath(new URL('frontend/admin/package.json', ROOT));
const GATEWAY_ENV = fileURLToPath(new URL('backend/gateway/.env.development', ROOT));

function configOf(command: 'build' | 'serve', gatewayOrigin?: string) {
  const files = new Map([
    [PACKAGE, JSON.stringify({ version: '1.2.3' })],
    [GATEWAY_ENV, 'GATEWAY_APP_SECRETS=master=not-this,admin=a-test-value\n'],
  ]);
  const read: string[] = [];
  const config = dashboardAppConfig({
    app: 'admin',
    host: 'beautinique-admin.vercel.app',
    configUrl: CONFIG_URL,
    command,
    ...(gatewayOrigin === undefined ? {} : { gatewayOrigin }),
    readFile: (path) => {
      read.push(path);
      const text = files.get(path);
      if (text === undefined) throw new Error(`The test has no file ${path}.`);
      return text;
    },
  });
  return { config, read };
}

describe('dashboardAppConfig, the Vite config of every staff app (D-505, D-550)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("a build carries the app's version and live's /wake, and reads no env file", () => {
    vi.stubEnv('BQ_GATEWAY_ORIGIN', undefined);
    const { config, read } = configOf('build');
    expect(config.define).toEqual({
      __BQ_APP_VERSION__: '"1.2.3"',
      __BQ_WAKE_URL__: JSON.stringify(`${LIVE_GATEWAY_ORIGIN}/wake`),
    });
    expect(config.server).toEqual({});
    expect(read).toEqual([PACKAGE]);
  });

  it("a build of the E2E calls the gateway that the environment names, or the caller's own", () => {
    vi.stubEnv('BQ_GATEWAY_ORIGIN', 'http://127.0.0.1:8000');
    expect(configOf('build').config.define.__BQ_WAKE_URL__).toBe('"http://127.0.0.1:8000/wake"');
    expect(configOf('build', 'http://127.0.0.1:9000').config.define.__BQ_WAKE_URL__).toBe(
      '"http://127.0.0.1:9000/wake"',
    );
  });

  it("the dev server is on the laptop's gateway, with the app's own secret, whatever a build is told", () => {
    vi.stubEnv('BQ_GATEWAY_ORIGIN', 'http://127.0.0.1:9000');
    const { config } = configOf('serve');
    expect(config.define.__BQ_WAKE_URL__).toBe(JSON.stringify(`${LAPTOP_GATEWAY_ORIGIN}/wake`));
    expect(config.server.proxy).toEqual({
      '/api': {
        target: LAPTOP_GATEWAY_ORIGIN,
        changeOrigin: false,
        headers: { [EDGE_SECRET_HEADER]: 'a-test-value' },
      },
    });
  });

  it('has the theme before the first paint and security.txt, and no source maps', () => {
    const { config } = configOf('build');
    expect(config.plugins.map((plugin) => plugin.name)).toEqual([
      'beautinique-theme-boot',
      'beautinique-security-txt',
    ]);
    const emitFile = vi.fn<(file: { source: string }) => string>(() => 'id');
    config.plugins[1].generateBundle.call({ emitFile });
    expect(emitFile.mock.calls[0]?.[0].source).toContain(
      'Canonical: https://beautinique-admin.vercel.app/.well-known/security.txt',
    );
    expect(config.build).toMatchObject({ target: 'es2024', sourcemap: false });
  });
});
