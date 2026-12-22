import { defineConfig } from 'tsdown';

// `unbundle` keeps every module its own file in dist, so with `sideEffects: false` an app's bundler
// puts the day pickers, and the calendar with them, only in the chunk that imports them. In one file
// they went wherever the package went: into the first load, with the sign-in form (DS-10.9).
export default defineConfig({
  entry: ['src/index.ts'],
  unbundle: true,
  format: 'esm',
  dts: true,
  clean: true,
});
