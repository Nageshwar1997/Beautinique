import { defineConfig } from 'tsdown';

// One entry: the service module, which only the gateway imports. A `facade` entry joins when another
// service calls logistics (docs/RULES.md CR-13).
export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  dts: true,
  clean: true,
});
