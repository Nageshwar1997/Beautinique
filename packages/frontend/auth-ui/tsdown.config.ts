import { defineConfig } from 'tsdown';

// The sign-up is an entry of its own: only the apps that have one load it (D-551 rule 7).
export default defineConfig({
  entry: { index: 'src/index.ts', 'sign-up/index': 'src/sign-up/index.ts' },
  format: 'esm',
  dts: true,
  clean: true,
});
