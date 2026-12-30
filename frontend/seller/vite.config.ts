import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { dashboardAppConfig } from '@beautinique/frontend-app-shell/vite';

import { APP, HOST } from './src/app.ts';

// The config every dashboard app shares (D-505, D-551), with this app's plugins.
export default defineConfig(({ command }) => {
  const shared = dashboardAppConfig({ app: APP, host: HOST, configUrl: import.meta.url, command });
  return { ...shared, plugins: [react(), tailwindcss(), ...shared.plugins] };
});
