import { mergeConfig } from 'vitest/config';

import { workspaceTestConfig } from '../../configs/vitest/workspace.ts';

// The app's own parts in jsdom; the whole app, built, against the real gateway in `e2e/`.
export default mergeConfig(workspaceTestConfig(), {
  test: {
    environment: 'jsdom',
    setupFiles: ['@beautinique/frontend-test-utils/vitest-setup'],
    // main.tsx only wires the parts and renders: the E2E runs it.
    coverage: { exclude: ['src/main.tsx', 'src/env.d.ts'] },
  },
});
