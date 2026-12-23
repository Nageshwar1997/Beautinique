import { defineConfig } from 'tsdown';

// `unbundle` keeps every module its own file in dist, so with `sideEffects: false` the Customer
// app's first load takes the wake call alone, and axios, the contracts and zod come with the client,
// in a chunk of their own (D-542 rule 1).
export default defineConfig({
  entry: ['src/index.ts'],
  unbundle: true,
  format: 'esm',
  dts: true,
  clean: true,
});
