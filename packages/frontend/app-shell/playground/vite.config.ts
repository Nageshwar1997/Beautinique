import type { IncomingMessage, ServerResponse } from 'node:http';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

import { themeBoot } from '../src/vite.ts';

// A mock of Render's `/wake` for the playground: `/wake?delay=<ms>` answers after that long (the
// first load shows the wake screen with `?slow` on the page), and `POST /wake/sleep` makes the next
// answer slow, as a server that fell asleep.
function wakeMock(): Plugin {
  let sleepyUntilAnswered = false;
  const handle = (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const url = new URL(request.url ?? '/', 'http://playground');
    if (url.pathname === '/wake/sleep' && request.method === 'POST') {
      sleepyUntilAnswered = true;
      response.statusCode = 204;
      response.end();
      return;
    }
    if (url.pathname !== '/wake') {
      next();
      return;
    }
    const asked = Number(url.searchParams.get('delay') ?? '0');
    const delay = sleepyUntilAnswered ? 4000 : Number.isFinite(asked) ? Math.min(asked, 10_000) : 0;
    sleepyUntilAnswered = false;
    setTimeout(() => {
      response.statusCode = 200;
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Content-Type', 'text/plain');
      response.end('awake');
    }, delay);
  };
  return {
    name: 'wake-mock',
    configureServer(server) {
      server.middlewares.use(handle);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handle);
    },
  };
}

export default defineConfig({ plugins: [react(), tailwindcss(), themeBoot(), wakeMock()] });
