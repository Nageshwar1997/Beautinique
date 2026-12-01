import { mergeConfig } from 'vitest/config';

import { workspaceTestConfig } from '../../../configs/vitest/workspace.ts';

// Component tests run in jsdom with jest-dom's matchers. The browser check runs in a real browser
// through Playwright (`npm run test:browser`), so Vitest's coverage leaves it out.
export default mergeConfig(workspaceTestConfig(), {
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/vitest-setup.ts'],
    coverage: { exclude: ['src/browser/**'] },
  },
});
