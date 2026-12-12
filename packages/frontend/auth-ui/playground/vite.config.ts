import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { themeBoot } from '@beautinique/frontend-app-shell/vite';

import { fakeIdentity } from './fake-identity.ts';

export default defineConfig({ plugins: [react(), tailwindcss(), themeBoot(), fakeIdentity()] });
