import { defineConfig } from 'tsdown';

// `unbundle` keeps every module its own file in dist, so with `sideEffects: false` an app's first
// load takes only the parts it uses: the Customer app has the root and its own layout there, and not
// the staff layout, the permissions or the API client (D-542 rule 1).
export default defineConfig({
  entry: ['src/index.ts', 'src/vite.ts'],
  unbundle: true,
  format: 'esm',
  dts: true,
  clean: true,
});
