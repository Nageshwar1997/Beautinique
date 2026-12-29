// The shared Vitest config of an app: `export default appTestConfig()` in its vitest.config.ts. The
// app's own parts run in jsdom; the whole app, built, against the real gateway in `e2e/`.
import { mergeConfig } from 'vitest/config';

import { workspaceTestConfig } from './workspace.ts';

export function appTestConfig() {
  return mergeConfig(workspaceTestConfig(), {
    test: {
      environment: 'jsdom',
      setupFiles: ['@beautinique/frontend-test-utils/vitest-setup'],
      // main.tsx only wires the parts and renders: the E2E runs it.
      coverage: { exclude: ['src/main.tsx', 'src/env.d.ts'] },
    },
  });
}
