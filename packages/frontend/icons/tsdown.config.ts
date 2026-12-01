import { defineConfig } from 'tsdown';

// Two entries, the icons and the credits. `unbundle` keeps every icon in its own module in dist, so
// with `sideEffects: false` an app's bundler takes only the icons the app imports (D-350, D-476).
// The copy script (src/copy) is reached from neither entry and stays out of dist. The sets' license
// notices travel with the icons as dist/THIRD_PARTY_NOTICES.md (and inside the credits module).
export default defineConfig({
  entry: { index: 'src/index.ts', 'credits/index': 'src/credits/index.ts' },
  unbundle: true,
  copy: ['THIRD_PARTY_NOTICES.md'],
  format: 'esm',
  dts: true,
  clean: true,
});
