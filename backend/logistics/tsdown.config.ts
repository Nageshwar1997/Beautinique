import { defineConfig } from 'tsdown';

// Two entries: the service module, which only the gateway imports, and `facade`, the one part that
// another service may import (docs/RULES.md CR-13).
export default defineConfig({
  entry: ['src/index.ts', 'src/facade.ts'],
  format: 'esm',
  dts: true,
  clean: true,
});
