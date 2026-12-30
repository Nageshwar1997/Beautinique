import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, test } from 'vitest';

import {
  SECURITY_REPORT_URL,
  SECURITY_TXT_PATH,
} from '../../../packages/frontend/app-shell/src/hosting.ts';
import { ROOT } from '../src/constants/paths.ts';
import {
  CHANGE_PATH,
  DEEP_PATH,
  expectedGatewayCommit,
  firstAssetOf,
  gatewayCommitText,
  liveAppsIn,
  liveSmoke,
  type LiveApp,
  PERSONAL_PATH,
  type SmokeLine,
  smokeLineText,
} from '../src/live-smoke.ts';
import { readBlueprint } from '../src/memory-measure.ts';
import { APP_HOSTING, LIVE_STORAGE_URL, WAKE_URL, securityHeaders } from '../src/vercel-config.ts';

// The smoke never calls live in a test: a fake gateway and a fake app on the laptop answer as
// live does (docs/OPERATIONS.md §3 rule 9, D-524), and each fault turns one answer wrong.
type Fault =
  | 'asleep'
  | 'pingBody'
  | 'pingPostOpen'
  | 'wakeCorsAny'
  | 'wakeNoPing'
  | 'readyOpen'
  | 'noFrameOptions'
  | 'otherCsp'
  | 'noRobotsTag'
  | 'canonicalWrong'
  | 'expiresSoon'
  | 'expired'
  | 'notImmutable'
  | 'noAsset'
  | 'apiCached'
  | 'noOriginCheck';

const NOW = new Date('2026-12-20T09:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const ASSET = '/assets/index-Ab12.js';
const servers: Server[] = [];
const calls: string[] = [];

afterEach(async () => {
  calls.length = 0;
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
});

async function listen(
  handler: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<string> {
  const server = createServer((request, response) => {
    calls.push(`${request.method ?? ''} ${request.url ?? ''}`);
    handler(request, response);
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

const end = (response: ServerResponse, status: number, headers: Record<string, string> = {}) => {
  response.writeHead(status, headers);
  response.end();
};

/** The gateway as live answers: open routes, `/wake` with CORS for the app, a 403 for the rest. */
function fakeGateway(faults: ReadonlySet<Fault>, appOrigin: string) {
  return (request: IncomingMessage, response: ServerResponse) => {
    const path = request.url ?? '/';
    if (faults.has('asleep')) {
      end(response, 503, { 'content-type': 'text/html' });
      return;
    }
    if (path === '/health') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(request.method === 'HEAD' ? undefined : '{"status":"ok"}');
      return;
    }
    const open = request.method === 'GET' || request.method === 'HEAD';
    if (path === '/ping' && faults.has('pingBody') && request.method === 'GET') {
      response.writeHead(200, { 'cache-control': 'no-store' });
      response.end('ok');
      return;
    }
    if (path === '/ping' && faults.has('pingPostOpen') && request.method === 'POST') {
      end(response, 200, { 'cache-control': 'no-store' });
      return;
    }
    if (path === '/ping' && open) {
      end(response, 204, { 'cache-control': 'no-store' });
      return;
    }
    if (path === '/wake' && request.method === 'GET') {
      const headers: Record<string, string> = { 'cache-control': 'no-store', vary: 'Origin' };
      if (!faults.has('wakeNoPing')) headers['x-beautinique-ping'] = '10';
      const origin = request.headers.origin;
      if (origin === appOrigin || (faults.has('wakeCorsAny') && origin !== undefined)) {
        headers['access-control-allow-origin'] = origin;
        headers['access-control-expose-headers'] = 'X-Beautinique-Ping';
      }
      end(response, 204, headers);
      return;
    }
    if (path === '/ready' && faults.has('readyOpen')) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"status":"ok"}');
      return;
    }
    end(response, 403, { 'cache-control': 'no-store' });
  };
}

/** The app as Vercel answers: the template's headers, its files, and `/api` through the gateway's checks. */
function fakeApp(
  faults: ReadonlySet<Fault>,
  family: LiveApp['family'],
  connect: readonly string[] | undefined,
  origin: () => string,
) {
  return (request: IncomingMessage, response: ServerResponse) => {
    const path = request.url ?? '/';
    const headers: Record<string, string> = { ...securityHeaders(family, WAKE_URL, connect) };
    if (faults.has('noFrameOptions')) delete headers['X-Frame-Options'];
    if (faults.has('otherCsp')) headers['Content-Security-Policy'] = "default-src 'self'";
    if (faults.has('noRobotsTag')) delete headers['X-Robots-Tag'];
    if (path.startsWith('/api/')) {
      const app = request.headers['x-beautinique-app'];
      if (app === undefined) {
        end(response, 403, { 'cache-control': 'private, no-store' });
        return;
      }
      if (request.method === 'POST' && request.headers.origin === undefined) {
        if (!faults.has('noOriginCheck')) {
          end(response, 403);
          return;
        }
      }
      if (request.headers['x-app-version'] === undefined) {
        end(response, 426);
        return;
      }
      end(response, 401, {
        'cache-control': faults.has('apiCached') ? 'public, max-age=60' : 'private, no-store',
        'x-vercel-cache': faults.has('apiCached') ? 'HIT' : 'MISS',
      });
      return;
    }
    if (path === SECURITY_TXT_PATH) {
      const days = faults.has('expired') ? -1 : faults.has('expiresSoon') ? 10 : 364;
      const canonical = faults.has('canonicalWrong')
        ? 'https://elsewhere.example/.well-known/security.txt'
        : `${origin()}${SECURITY_TXT_PATH}`;
      response.writeHead(200, { ...headers, 'content-type': 'text/plain' });
      response.end(
        `Contact: ${SECURITY_REPORT_URL}\nExpires: ${new Date(NOW.getTime() + days * DAY_MS).toISOString()}\nCanonical: ${canonical}\n`,
      );
      return;
    }
    if (path === '/manifest.webmanifest') {
      response.writeHead(200, { ...headers, 'content-type': 'application/manifest+json' });
      response.end('{"name":"BQ"}');
      return;
    }
    if (path === ASSET) {
      const cache = faults.has('notImmutable')
        ? 'public, max-age=0'
        : 'public, max-age=31536000, immutable';
      response.writeHead(200, { ...headers, 'cache-control': cache });
      response.end('export {};');
      return;
    }
    if (path.includes('.')) {
      end(response, 404, headers);
      return;
    }
    response.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' });
    response.end(
      `<!doctype html><html><head>${faults.has('noAsset') ? '' : `<script type="module" src="${ASSET}"></script>`}</head><body></body></html>`,
    );
  };
}

async function smoke(
  faults: Fault[] = [],
  family: LiveApp['family'] = 'staff',
  app = 'master',
  connect = APP_HOSTING[app]?.connect,
) {
  const set = new Set(faults);
  let appOrigin = '';
  appOrigin = await listen(fakeApp(set, family, connect, () => appOrigin));
  const gatewayOrigin = await listen(fakeGateway(set, appOrigin));
  const apps: LiveApp[] = [{ app, origin: appOrigin, family, version: '1.0.0' }];
  return { ...(await liveSmoke({ gatewayOrigin, apps, now: NOW, timeoutMs: 5_000 })), appOrigin };
}

/** The Fail lines, as `check | detail`, of one target or of all. */
const failed = (lines: SmokeLine[], target?: string) =>
  lines
    .filter((line) => line.outcome === 'fail' && (target === undefined || line.target === target))
    .map(({ check, detail }) => `${check} | ${detail ?? ''}`);

describe('live smoke (docs/OPERATIONS.md §3 rule 9, D-524)', () => {
  test('a live that answers rightly passes every line, the gateway first and then the app', async () => {
    const { asleep, lines } = await smoke();
    assert.equal(asleep, false);
    assert.deepEqual(failed(lines), []);
    assert.equal(lines.filter(({ outcome }) => outcome === 'warn').length, 0);
    assert.deepEqual(
      lines.map(({ target }) => target),
      [
        ...Array.from({ length: 10 }, () => 'gateway'),
        ...Array.from({ length: 10 }, () => 'master'),
      ],
    );
    assert.ok(lines.some(({ check }) => check === `GET ${ASSET}: immutable`));
    // Only reads, and the one POST the gateway's own checks refuse.
    assert.deepEqual(
      calls.filter((call) => !call.startsWith('GET ') && !call.startsWith('HEAD ')),
      ['POST /ping', `POST ${CHANGE_PATH}`],
    );
  });

  test('a customer app says noindex till it has products, and one that does not fails', async () => {
    assert.deepEqual(failed((await smoke([], 'customer')).lines), []);
    const wrong = failed((await smoke(['noRobotsTag'], 'customer')).lines);
    assert.equal(wrong.length, 5);
    assert.ok(
      wrong.every((line) => line.includes('X-Robots-Tag missing, not "noindex, nofollow"')),
    );
  });

  test("SR-005: Seller's CSP has the bucket it uploads to, and without it every page fails", async () => {
    assert.deepEqual(failed((await smoke([], 'partner', 'seller')).lines), []);
    const wrong = failed((await smoke([], 'partner', 'seller', [])).lines, 'seller');
    assert.ok(wrong[0]?.includes(LIVE_STORAGE_URL));
    // Nobody else's has it.
    const more = failed((await smoke([], 'staff', 'master', [LIVE_STORAGE_URL])).lines, 'master');
    assert.ok(more[0]?.startsWith('GET /: 200, HTML, the template headers | Content-Security'));
  });

  test("a sleeping server (Render's 503) stops the smoke after the health check, with what to do", async () => {
    const { asleep, lines } = await smoke(['asleep']);
    assert.equal(asleep, true);
    assert.equal(lines.length, 1);
    assert.equal(lines[0]?.outcome, 'fail');
    assert.match(lines[0].detail ?? '', /status 503: the server is asleep\. Open Master/);
    assert.deepEqual(calls, ['GET /health']);
  });

  test('each wrong answer of the gateway is its own Fail, with what was wrong', async () => {
    const { lines, appOrigin } = await smoke([
      'pingBody',
      'pingPostOpen',
      'wakeCorsAny',
      'wakeNoPing',
      'readyOpen',
    ]);
    assert.deepEqual(failed(lines), [
      'GET /ping: 204, no body, no-store | status 200, not 204; a body of 2 characters',
      'POST /ping: 403 | status 200, not 403',
      `GET /wake from ${appOrigin}: 204, ping minutes, CORS for it | X-Beautinique-Ping missing, not whole minutes from 0 to 14`,
      'GET /wake from another origin: 204, no CORS | X-Beautinique-Ping missing, not whole minutes from 0 to 14; access-control-allow-origin "https://example.com", not none',
      'GET /ready with no secret: 403, no body | status 200, not 403; a body of 15 characters; cache-control missing, not "no-store"',
    ]);
  });

  test("each wrong answer of an app is caught: headers, the CSP, security.txt, the assets' cache, /api", async () => {
    const { lines } = await smoke([
      'noFrameOptions',
      'otherCsp',
      'canonicalWrong',
      'notImmutable',
      'apiCached',
      'noOriginCheck',
    ]);
    assert.deepEqual(failed(lines, 'gateway'), []);
    const app = failed(lines, 'master');
    assert.equal(app.length, 7);
    assert.ok(
      app[0]?.startsWith('GET /: 200, HTML, the template headers | Content-Security-Policy'),
    );
    assert.ok(app[0]?.includes('X-Frame-Options missing, not "DENY"'));
    assert.ok(app[2]?.includes('Canonical "https://elsewhere.example/.well-known/security.txt"'));
    assert.ok(app[4]?.includes('cache-control "public, max-age=0", not with "immutable"'));
    assert.ok(
      app[5]?.startsWith(`GET ${PERSONAL_PATH} with no session: 401, private, not from the CDN |`),
    );
    assert.ok(app[5]?.includes('x-vercel-cache "HIT", not a CDN miss'));
    assert.equal(app[6], `POST ${CHANGE_PATH} with no Origin: 403 | status 401, not 403`);
  });

  test("security.txt's Expires: past is a Fail, under 30 days a Warn", async () => {
    const soon = (await smoke(['expiresSoon'])).lines;
    assert.deepEqual(failed(soon), []);
    assert.deepEqual(
      soon.filter(({ outcome }) => outcome === 'warn').map(({ detail }) => detail),
      ['10 days left; the next release moves it on'],
    );
    const gone = failed((await smoke(['expired'])).lines);
    assert.equal(gone.length, 1);
    assert.match(gone[0] ?? '', /Expires .* has passed/);
  });

  test('a page with no /assets/ file fails the cache check', async () => {
    assert.deepEqual(failed((await smoke(['noAsset'])).lines), [
      'GET /assets/: immutable | the page names no /assets/ file',
    ]);
  });

  test('no answer at all is a Fail with the reason, and the smoke goes on', async () => {
    const closed = await listen(() => undefined);
    await new Promise((done) => servers.pop()?.close(done));
    const { asleep, lines } = await liveSmoke({
      gatewayOrigin: closed,
      apps: [],
      now: NOW,
      timeoutMs: 2_000,
    });
    assert.equal(asleep, false);
    assert.equal(lines.length, 9);
    assert.ok(
      lines.every(({ outcome, detail }) => outcome === 'fail' && detail?.startsWith('no answer: ')),
    );
  });
});

describe('what the smoke calls', () => {
  test('the live apps are those with a vercel.json, at their Vercel address and own version', () => {
    const versionOf = (app: string) =>
      (
        JSON.parse(readFileSync(join(ROOT, 'frontend', app, 'package.json'), 'utf8')) as {
          version: string;
        }
      ).version;
    assert.deepEqual(liveAppsIn(ROOT), [
      {
        app: 'admin',
        origin: 'https://beautinique-admin.vercel.app',
        family: 'staff',
        version: versionOf('admin'),
      },
      {
        app: 'customer',
        origin: 'https://beautinique-customer.vercel.app',
        family: 'customer',
        version: versionOf('customer'),
      },
      {
        app: 'master',
        origin: 'https://beautinique-master.vercel.app',
        family: 'staff',
        version: versionOf('master'),
      },
      {
        app: 'seller',
        origin: 'https://beautinique-seller.vercel.app',
        family: 'partner',
        version: versionOf('seller'),
      },
      {
        app: 'super-admin',
        origin: 'https://beautinique-super-admin.vercel.app',
        family: 'staff',
        version: versionOf('super-admin'),
      },
      {
        app: 'support-desk',
        origin: 'https://beautinique-support-desk.vercel.app',
        family: 'staff',
        version: versionOf('support-desk'),
      },
    ]);
  });

  test('the first /assets/ file of a page, by src or href; a deep path has no dot', () => {
    assert.equal(
      firstAssetOf(`<link href="/assets/a.css"><script src="${ASSET}">`),
      '/assets/a.css',
    );
    assert.equal(firstAssetOf('<script src="/main.js"></script>'), undefined);
    assert.ok(!DEEP_PATH.includes('.'));
  });

  test('a line as the terminal shows it', () => {
    assert.equal(
      smokeLineText({ outcome: 'pass', target: 'gateway', check: 'GET /health: 200' }),
      'Pass  gateway  GET /health: 200',
    );
    assert.equal(
      smokeLineText({
        outcome: 'fail',
        target: 'master',
        check: 'GET /: 200',
        detail: 'status 500, not 200',
      }),
      'Fail  master   GET /: 200\n      status 500, not 200',
    );
  });
});

describe('the commit the gateway should run (OPERATIONS §3 rule 9)', () => {
  const [web] = (readBlueprint().services ?? []).filter(({ type }) => type === 'web');
  const filter = web?.buildFilter;
  let root = '';
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  // A repository of its own: `release` gets each change by a merge, as the release pull request does.
  function repo() {
    root = mkdtempSync(join(tmpdir(), 'live-smoke-'));
    const git = (args: string[]): string => {
      const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];
      const options = ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=no-hooks'];
      const result = spawnSync('git', [...identity, ...options, ...args], {
        cwd: root,
        encoding: 'utf8',
      });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    };
    git(['init', '-q', '-b', 'release']);
    git(['commit', '-q', '--allow-empty', '-m', 'start']);
    git(['branch', 'prerelease']);
    let count = 0;
    const release = (...files: string[]): string => {
      count += 1;
      git(['switch', '-q', 'prerelease']);
      for (const file of files) {
        mkdirSync(dirname(join(root, file)), { recursive: true });
        writeFileSync(join(root, file), `${String(count)}\n`);
      }
      git(['add', ...files]);
      git(['commit', '-q', '-m', files.join(', ')]);
      git(['switch', '-q', 'release']);
      git(['merge', '-q', '--no-ff', '-m', 'release', 'prerelease']);
      return git(['rev-parse', 'HEAD']);
    };
    return { git, release };
  }

  test('a release of the server is its own merge; one that Render does not build leaves the earlier', () => {
    const { git, release } = repo();
    const first = release('backend/gateway/src/app.ts', 'frontend/master/src/a.ts');
    assert.equal(expectedGatewayCommit(filter, git), first);
    for (const files of [
      ['frontend/master/src/b.ts'],
      ['docs/OPERATIONS.md', 'scripts/foundation/src/x.ts'],
      ['backend/README.md', 'packages/shared/contracts/test/a.test.ts'],
    ]) {
      assert.notEqual(release(...files), first);
      assert.equal(expectedGatewayCommit(filter, git), first, files.join(', '));
    }
    for (const file of ['packages/shared/contracts/src/a.ts', 'package-lock.json', 'render.yaml']) {
      const merge = release('frontend/master/src/c.ts', file);
      assert.equal(expectedGatewayCommit(filter, git), merge, file);
    }
    // About 50 git processes: seconds on Windows, more while the laptop is busy.
  }, 60_000);

  test('without a filter Render builds each commit; with no commit of the paths there is none', () => {
    const { git, release } = repo();
    const head = release('docs/a.md');
    assert.equal(expectedGatewayCommit(undefined, git), head);
    assert.equal(expectedGatewayCommit(filter, git), undefined);
  });

  test('the line names both commits as the Ops page shows them', () => {
    const text = gatewayCommitText('a'.repeat(40), 'b'.repeat(40));
    assert.match(
      text,
      /^This checkout is aaaaaaa\. The gateway should run bbbbbbb \(or a later commit\)/,
    );
    assert.match(text, /Ops page/);
    assert.match(
      gatewayCommitText('a'.repeat(40), undefined),
      /^This checkout is aaaaaaa\. .*not known/,
    );
  });
});
