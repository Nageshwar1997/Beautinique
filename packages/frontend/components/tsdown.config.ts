import { defineConfig } from 'tsdown';

// Two entries, every component and the date pickers on their own (D-517). `unbundle` keeps every
// module its own file in dist, so with `sideEffects: false` an app's bundler puts the calendar only
// in the chunk that imports it. In one file (or in one shared chunk, as code splitting made it) the
// calendar went wherever the package went, the first load too.
export default defineConfig({
  entry: { index: 'src/index.ts', 'date-picker/index': 'src/date-picker/index.ts' },
  unbundle: true,
  format: 'esm',
  dts: true,
  clean: true,
});
