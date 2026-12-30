// `node e2e/harness/serve-app.ts <app>`: the app's E2E build, served as Vercel serves it (D-505).
// The app's own `vercel.json` goes through Vercel's routing library (`vercelRoutes`), and each
// request gets what those routes say: `/api` to the gateway with the app's secret header, the
// security headers, the build's files, the app's page. Only Render's address becomes the laptop's
// gateway, in the proxy and in the CSP's `connect-src`, and B2's bucket the local one.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer, request, type IncomingHttpHeaders } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

import {
  EDGE_SECRET_ENV,
  LIVE_STORAGE_URL,
  VERCEL_FILE,
} from '../../scripts/foundation/src/vercel-config.ts';
import { resolveRoute, vercelRoutes } from '../../scripts/foundation/src/vercel-routes.ts';
import { LIVE_GATEWAY_ORIGIN } from '../../packages/frontend/app-shell/src/hosting.ts';
import { APP_PORTS, GATEWAY_ORIGIN, ROOT, STORAGE_URL, buildOf, edgeSecretOf } from './setup.ts';

const app = process.argv[2] ?? '';
const port = APP_PORTS[app];
if (port === undefined)
  throw new Error(`Usage: node e2e/harness/serve-app.ts <${Object.keys(APP_PORTS).join('|')}>`);

const build = buildOf(app);
const routes = vercelRoutes(
  JSON.parse(readFileSync(join(ROOT, 'frontend', app, VERCEL_FILE), 'utf8')) as Record<
    string,
    unknown
  >,
);
const env = { [EDGE_SECRET_ENV]: edgeSecretOf(app) };
const local = (text: string) =>
  text.replaceAll(LIVE_GATEWAY_ORIGIN, GATEWAY_ORIGIN).replaceAll(LIVE_STORAGE_URL, STORAGE_URL);

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

/** The file of the build at a URL path, never outside it. */
function fileOf(path: string): string | undefined {
  const file = normalize(join(build, path));
  if (!file.startsWith(build + sep)) return undefined;
  try {
    return statSync(file).isFile() ? file : undefined;
  } catch {
    return undefined;
  }
}

// What a proxy never passes on (RFC 9110 §7.6.1).
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host']);
const forwardable = (headers: IncomingHttpHeaders) =>
  Object.fromEntries(Object.entries(headers).filter(([name]) => !HOP_BY_HOP.has(name)));

createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${String(port)}`);
  const result = resolveRoute(routes, url, (path) => fileOf(path) !== undefined, env);
  const headers = Object.fromEntries(
    Object.entries(result.headers).map(([name, value]) => [name, local(value)]),
  );
  if (result.kind === 'proxy') {
    const target = new URL(local(result.url));
    const upstream = request(
      target,
      { method: req.method, headers: { ...forwardable(req.headers), ...result.requestHeaders } },
      (answer) => {
        res.writeHead(answer.statusCode ?? 502, { ...forwardable(answer.headers), ...headers });
        answer.pipe(res);
      },
    );
    upstream.on('error', () => {
      res.writeHead(502, headers).end();
    });
    req.pipe(upstream);
    return;
  }
  if (result.kind === 'status') {
    res.writeHead(result.status, { ...headers, 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const file = fileOf(result.path) ?? '';
  res.writeHead(200, {
    ...headers,
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => {
  console.log(`${app}: http://127.0.0.1:${String(port)} (${build})`);
});
