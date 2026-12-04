import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';

export interface PlaygroundConfigOptions {
  /** The port the playground's preview serves on; one per package, so packages run side by side. */
  port: number;
}

/**
 * The Playwright config of a frontend package's `test:browser` (D-475): the playground is built
 * and served by `vite preview`, and the specs in `browser/` run in Playwright's own Chromium. CI
 * refuses `.only` (RT-26) and retries nothing, so a flaky check shows.
 */
export function playgroundConfig({ port }: PlaygroundConfigOptions): PlaywrightTestConfig {
  const url = `http://127.0.0.1:${String(port)}`;
  const ci = Boolean(process.env.CI);
  return defineConfig({
    testDir: 'browser',
    testMatch: '**/*.spec.ts',
    forbidOnly: ci,
    retries: 0,
    workers: 1,
    timeout: 300_000,
    reporter: ci ? [['list'], ['github']] : 'list',
    outputDir: 'test-results',
    use: { ...devices['Desktop Chrome'], baseURL: url },
    webServer: {
      command: `vite build playground && vite preview playground --host 127.0.0.1 --port ${String(port)} --strictPort`,
      url,
      reuseExistingServer: !ci,
      timeout: 120_000,
    },
  });
}
