import { mergeConfig } from 'vitest/config';

import { workspaceTestConfig } from '../../../configs/vitest/workspace.ts';

// Component tests run in jsdom with jest-dom's matchers. The playground runs in a real browser
// (`npm run test:browser`).
export default mergeConfig(workspaceTestConfig(), {
  test: {
    environment: 'jsdom',
    setupFiles: ['@beautinique/frontend-test-utils/vitest-setup'],
  },
});
