import type { IncomingMessage, ServerResponse } from 'node:http';

import type { Plugin } from 'vite';

import { LOG_PATH, type LoggedRequest } from './scenarios.ts';

// A fake API for the playground, in the dev server and in `vite preview` alike: each scenario of
// `scenarios.ts` answers its own way, and the log tells the page what the server saw of a run.

const REFRESH_PATH = '/api/v1/identity/sessions/refresh';
const DEMO_PATH = /^\/api\/v1\/(catalog|commerce)\/demo\/([a-z-]+)$/;

const logs = new Map<string, LoggedRequest[]>();
const waitingForRefresh = new Set<string>();
const refreshed = new Set<string>();

const error = (code: string, message: string, details: unknown = null) => ({
  error: { code, message, details, requestId: `req_demo_${code.toLowerCase()}` },
});

function send(
  response: ServerResponse,
  status: number,
  body?: unknown,
  headers: Record<string, string> = {},
): void {
  if (body === undefined) {
    response.writeHead(status, headers);
    response.end();
    return;
  }
  response.writeHead(status, { 'content-type': 'application/json', ...headers });
  response.end(JSON.stringify(body));
}

const header = (request: IncomingMessage, name: string): string | null => {
  const value = request.headers[name];
  return typeof value === 'string' ? value : null;
};

function answer(scenario: string, run: string, tries: number, response: ServerResponse): void {
  const busy = () => {
    send(
      response,
      503,
      error('SERVICE_UNAVAILABLE', 'The service is busy. Try again in a moment.'),
      {
        'retry-after': '1',
      },
    );
  };
  switch (scenario) {
    case 'ok':
      send(response, 200, { value: 'Here is the answer.' });
      return;
    case 'busy-once':
      if (tries === 1) busy();
      else send(response, 200, { value: 'Answered on the second try.' });
      return;
    case 'busy':
      busy();
      return;
    case 'expired':
      if (refreshed.has(run)) {
        send(response, 200, { value: 'Answered after the refresh.' });
        return;
      }
      waitingForRefresh.add(run);
      send(response, 401, error('UNAUTHENTICATED', 'Sign in to continue.'));
      return;
    case 'limited':
      send(
        response,
        429,
        error('RATE_LIMITED', 'Too many requests. Try again in a little while.'),
        {
          'retry-after': '30',
        },
      );
      return;
    case 'outdated':
      send(response, 426, error('APP_VERSION_TOO_OLD', 'This version of the app is too old.'));
      return;
    case 'slow':
      setTimeout(() => {
        send(response, 200, { value: 'Too late.' });
      }, 3000).unref();
      return;
    case 'down':
      response.socket?.destroy();
      return;
    case 'proxy':
      response.writeHead(502, { 'content-type': 'text/html' });
      response.end('<html><body>502 Bad Gateway</body></html>');
      return;
    case 'invalid':
      send(
        response,
        400,
        error('VALIDATION_FAILED', 'The request is not valid.', {
          issues: [{ path: 'body.note', message: 'note must not be empty.' }],
        }),
      );
      return;
    case 'order-busy-once':
      if (tries === 1) busy();
      else send(response, 201, { value: 'Order placed once, with the same key.' });
      return;
    default:
      send(response, 404, error('NOT_FOUND', 'This was not found.'));
  }
}

function handle(request: IncomingMessage, response: ServerResponse, next: () => void): void {
  const url = new URL(request.url ?? '/', 'http://playground');
  const run = url.searchParams.get('run') ?? '';
  if (url.pathname === LOG_PATH) {
    send(response, 200, logs.get(run) ?? []);
    return;
  }
  if (url.pathname === REFRESH_PATH) {
    // The refresh carries no run: it renews the session of every run that got a 401.
    for (const waiting of waitingForRefresh) {
      refreshed.add(waiting);
      logs.get(waiting)?.push(logOf(request, url.pathname));
    }
    waitingForRefresh.clear();
    send(response, 204);
    return;
  }
  const match = DEMO_PATH.exec(url.pathname);
  if (match === null) {
    next();
    return;
  }
  const entries = logs.get(run) ?? [];
  entries.push(logOf(request, url.pathname));
  logs.set(run, entries);
  const tries = entries.filter((entry) => entry.path === url.pathname).length;
  // Read the body to its end before answering, as a real server does.
  request.resume();
  request.on('end', () => {
    answer(match[2] ?? '', run, tries, response);
  });
}

function logOf(request: IncomingMessage, path: string): LoggedRequest {
  return {
    method: request.method ?? '',
    path,
    app: header(request, 'x-beautinique-app'),
    appVersion: header(request, 'x-app-version'),
    activity: header(request, 'x-activity'),
    idempotencyKey: header(request, 'idempotency-key'),
  };
}

export function fakeServer(): Plugin {
  return {
    name: 'beautinique-fake-api',
    configureServer(server) {
      server.middlewares.use(handle);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handle);
    },
  };
}
