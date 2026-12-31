import { defineConfig } from 'tsdown';

// One entry: the service module, which only the gateway imports. No other service calls catalog yet,
// so it has no `facade` entry (docs/RULES.md CR-13).
export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  dts: true,
  clean: true,
});
