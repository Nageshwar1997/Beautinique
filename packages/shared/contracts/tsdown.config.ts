import { defineConfig } from 'tsdown';

// A file for each module (`unbundle`), so an app's bundle leaves out the services it does not use: in
// one file, the definitions of every service count as used (docs/DESIGN.md DS-10.9, D-506).
export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  dts: true,
  clean: true,
  unbundle: true,
});
