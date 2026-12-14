import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import {
  LAPTOP_GATEWAY_ORIGIN,
  LIVE_GATEWAY_ORIGIN,
  gatewayProxy,
  securityTxt,
  themeBoot,
} from '@beautinique/frontend-app-shell/vite';

import { APP, HOST } from './src/app.ts';

const { version } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as {
  version: string;
};

// The laptop's `npm run dev` sends `/api` to its gateway with this app's secret, as Vercel's rewrite
// does live (D-505). A build calls live's gateway on Render, or the one `BQ_GATEWAY_ORIGIN` names
// (the E2E's, on the laptop and in CI). `/wake` is always called on the gateway itself (SR-089).
export default defineConfig(({ command }) => {
  const gateway =
    command === 'serve'
      ? LAPTOP_GATEWAY_ORIGIN
      : (process.env.BQ_GATEWAY_ORIGIN ?? LIVE_GATEWAY_ORIGIN);
  return {
    plugins: [react(), tailwindcss(), themeBoot(), securityTxt({ host: HOST })],
    define: {
      __BQ_APP_VERSION__: JSON.stringify(version),
      __BQ_WAKE_URL__: JSON.stringify(`${gateway}/wake`),
    },
    // The first load is one chunk (about 1 MB, 320 KB gzip): split into vendor chunks it gzips
    // larger and pulls motion's lazy features into the first load. Its limit is DS-10.9's gzip
    // budget, checked by `npm run apps:budget`; Vite's own 500 kB warning only flags a chunk far
    // past today's.
    build: { target: 'es2024', sourcemap: false, chunkSizeWarningLimit: 1_200 },
    server:
      command === 'serve'
        ? {
            proxy: gatewayProxy({
              app: APP,
              envFile: fileURLToPath(
                new URL('../../backend/gateway/.env.development', import.meta.url),
              ),
            }),
          }
        : {},
  };
});
