import { defineConfig } from 'tsdown';

// One entry per export: the component test helpers, Vitest's setup file, the fake API client, the
// playground shell and the browser check (Node side, for Playwright).
export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'vitest-setup': 'src/vitest-setup.ts',
    'fake-client': 'src/fake-client.ts',
    'playground/index': 'src/playground/index.ts',
    'browser/index': 'src/browser/index.ts',
  },
  format: 'esm',
  dts: true,
  clean: true,
});
