import { mergeConfig } from 'vitest/config';

import { workspaceTestConfig } from '../../../configs/vitest/workspace.ts';

// Component tests run in jsdom with jest-dom's matchers; the copy script's and the bundle's tests
// ask for Node in their own files. The playground runs in a real browser (`npm run test:browser`).
export default mergeConfig(workspaceTestConfig(), {
  test: {
    environment: 'jsdom',
    setupFiles: ['@beautinique/frontend-test-utils/vitest-setup'],
  },
});
