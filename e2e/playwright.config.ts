import { defineConfig, devices } from '@playwright/test';

import { APP_PORTS, GATEWAY_ORIGIN, ROOT } from './harness/setup.ts';

// The flows of docs/FLOWS.md (D-505): one spec a flow in flows/, one project an app, so CI runs each
// app in its own job (`--project=<app>`). `npm run test:e2e` builds first (harness/build.ts); the
// real containers are up (`npm run infra:up -- backend media`). CI refuses `.only` (RT-26) and
// retries nothing, so a flaky flow shows.
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'flows',
  testMatch: '**/*.spec.ts',
  forbidOnly: ci,
  retries: 0,
  workers: 1,
  timeout: 180_000,
  reporter: ci ? [['list'], ['github']] : 'list',
  outputDir: 'test-results',
  // After the servers below are up: the gateway knows each app's TEST secret.
  globalSetup: './harness/preflight.ts',
  use: { ...devices['Desktop Chrome'], trace: 'retain-on-failure' },
  projects: Object.entries(APP_PORTS).map(([app, port]) => ({
    name: app,
    use: { baseURL: `http://127.0.0.1:${String(port)}` },
  })),
  webServer: [
    {
      // Live's own command (docs/OPERATIONS.md §3 rule 2), on the TEST env.
      command: 'node --max-old-space-size=256 backend/gateway/dist/main.mjs',
      cwd: ROOT,
      env: { NODE_ENV: 'test' },
      url: `${GATEWAY_ORIGIN}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    ...Object.entries(APP_PORTS).map(([app, port]) => ({
      command: `node e2e/harness/serve-app.ts ${app}`,
      cwd: ROOT,
      url: `http://127.0.0.1:${String(port)}/.well-known/security.txt`,
      reuseExistingServer: false,
      timeout: 30_000,
    })),
  ],
});
