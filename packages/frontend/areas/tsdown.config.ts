import { defineConfig } from 'tsdown';

// `unbundle` keeps every module its own file in dist, so with `sideEffects: false` an app's first
// load takes only the routes and the provider it wires, and the pages, with their table and forms,
// go to the chunk that shows them (DS-10.9), as in `frontend-components`.
export default defineConfig({
  entry: ['src/index.ts'],
  unbundle: true,
  format: 'esm',
  dts: true,
  clean: true,
});
