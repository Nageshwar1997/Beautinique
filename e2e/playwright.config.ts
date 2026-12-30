import { defineConfig, devices, type Project } from '@playwright/test';

import { APP_PORTS, GATEWAY_ORIGIN, ROOT } from './harness/setup.ts';
import { APP_NAMES, accountAppOf, sessionFileOf } from './harness/staff.ts';

// The flows of docs/FLOWS.md (D-505): one spec a flow in flows/, one project an app, so CI runs each
// app in its own job (`--project=<app>`). Before an app's flows its setup project makes the app's
// account and signs in once (D-530): every test starts in that session, and one that signs in by
// itself clears it. An app that signs in with another's account (Admin, Super Admin and Support
// Desk with Master's, D-527, D-550) has its setup after that app's setup, where the account is made.
// With one worker, projects ready at the same time run in the order of APP_PORTS: Master's flows (and
// their "End all sessions") end before Admin signs in. A run of every app also waits for the flows of the apps
// before it on the same account: "My devices" signs out the account's other sessions (D-535).
// Seller's account is its own (D-551), made in its setup, which waits for Master's in every run: that
// one starts from an empty identity, and it is Master who invites the Seller Ops of FL-15 (D-553).
// Customer has no sign-in yet (D-542): no setup and no session, and its own spec files alone, which
// the dashboard apps leave out. `npm run test:e2e` builds first (harness/build.ts); the real
// containers are up (`npm run infra:up -- backend media mail`). CI refuses `.only` (RT-26) and
// retries nothing, so a flaky flow shows.
const ci = Boolean(process.env.CI);
/** A run of named apps (`--project`), as each job of CI: it waits for no other app's flows. */
const named = process.argv.some((arg) => arg.startsWith('--project'));

/** What an app's setup waits for: its account's setup, and the account's flows before it. */
function setupAfter(app: string): string[] {
  const account = accountAppOf(app);
  if (account === app) return app === 'master' ? [] : ['master-setup'];
  const apps = Object.keys(APP_PORTS);
  const before = apps
    .slice(0, apps.indexOf(app))
    .filter((other) => other !== account && accountAppOf(other) === account);
  return [`${account}-setup`, ...(named ? [] : before)];
}

/** The apps with no sign-in in the run. */
const OPEN_APPS = Object.keys(APP_PORTS).filter((app) => APP_NAMES[app] === undefined);

export default defineConfig({
  testDir: 'flows',
  forbidOnly: ci,
  retries: 0,
  workers: 1,
  timeout: 180_000,
  reporter: ci ? [['list'], ['github']] : 'list',
  outputDir: 'test-results',
  // After the servers below are up: the gateway knows each app's TEST secret.
  globalSetup: './harness/preflight.ts',
  use: { ...devices['Desktop Chrome'], trace: 'retain-on-failure' },
  projects: Object.entries(APP_PORTS).flatMap(([app, port]): Project[] => {
    const baseURL = `http://127.0.0.1:${String(port)}`;
    if (APP_NAMES[app] === undefined) {
      return [
        { name: app, testMatch: new RegExp(`fl-\\d+-${app}\\.spec\\.ts$`), use: { baseURL } },
      ];
    }
    return [
      {
        name: `${app}-setup`,
        // The app's own file alone: "super-admin" ends in "admin" too.
        testMatch: new RegExp(`fl-\\d+-${app}\\.setup\\.ts$`),
        dependencies: setupAfter(app),
        use: { baseURL },
      },
      {
        name: app,
        testMatch: '**/*.spec.ts',
        testIgnore: OPEN_APPS.map((open) => `**/*-${open}.spec.ts`),
        dependencies: [`${app}-setup`],
        use: { baseURL, storageState: sessionFileOf(app) },
      },
    ];
  }),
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
