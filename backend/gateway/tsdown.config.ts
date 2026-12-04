import { defineConfig } from 'tsdown';

// `main`: the process Render starts (`node dist/main.mjs`, bundle mode). `service-main`: one
// service's own process, which the gateway starts in split mode on the laptop.
export default defineConfig({
  entry: ['src/main.ts', 'src/service-main.ts'],
  format: 'esm',
  dts: false,
  clean: true,
});
