import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { themeBoot } from '@beautinique/frontend-app-shell/vite';

export default defineConfig({ plugins: [react(), tailwindcss(), themeBoot()] });
