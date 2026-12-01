import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { fakeServer } from './fake-server.ts';

export default defineConfig({ plugins: [react(), tailwindcss(), fakeServer()] });
