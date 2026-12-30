// The live smoke check's part that needs no account, no secret and no data (docs/OPERATIONS.md §3
// rule 9, D-524): `npm run live:smoke` after each release. It calls the gateway on Render and each
// live app on Vercel with `GET` and `HEAD` alone, and one `POST` that the gateway's origin check
// stops before any service; it never signs in and sends no secret. The headers it wants are the
// Vercel template's own, so a changed template changes the smoke too. The parts with an account
// (sign-in, `/ready` with an app's secret, a session's personal route, the "Network" of the
// request logs, the ops inbox) stay a checklist by hand, in the same rule.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  SECURITY_REPORT_URL,
  SECURITY_TXT_PATH,
} from '../../../packages/frontend/app-shell/src/hosting.ts';
import {
  APP_HEADER,
  APP_VERSION_HEADER,
  WAKE_PING_HEADER,
} from '../../../packages/shared/contracts/src/client.ts';
import type { BlueprintService } from './production-env.ts';
import {
  type AppFamily,
  APP_HOSTING,
  appsIn,
  securityHeaders,
  VERCEL_FILE,
} from './vercel-config.ts';

/** A check's outcome: `warn` is worth a look but does not fail the smoke. */
export type Outcome = 'pass' | 'fail' | 'warn';

export interface SmokeLine {
  outcome: Outcome;
  /** `gateway`, or the app's name. */
  target: string;
  /** What was called and what it should answer, e.g. `GET /ping: 204, no-store, no body`. */
  check: string;
  /** What was wrong, or the warning. */
  detail?: string;
}

/** An app that is live: the ones with a `vercel.json` (docs/OPERATIONS.md §3 rule 3). */
export interface LiveApp {
  app: string;
  /** Its address, e.g. `https://beautinique-master.vercel.app`. */
  origin: string;
  family: AppFamily;
  /** Its `X-App-Version`: the app's own version, which the gateway still answers. */
  version: string;
}

export interface SmokeOptions {
  gatewayOrigin: string;
  apps: readonly LiveApp[];
  /** The `/wake` URL of the apps' CSP. @default the template's, live's `/wake` */
  wakeUrl?: string;
  /** The moment `security.txt`'s `Expires` is read against. @default now */
  now?: Date;
  /** @default 30 seconds */
  timeoutMs?: number;
}

export interface SmokeReport {
  /** Render answered the health check with its "asleep" 503 or Cloudflare's 429: nothing else ran. */
  asleep: boolean;
  lines: SmokeLine[];
}

/** A personal route: no session is a 401, never cached (SR-004). */
export const PERSONAL_PATH = '/api/v1/identity/me';

/** A route that changes something, refused without the app's origin before any service (SR-030). */
export const CHANGE_PATH = '/api/v1/identity/session/refresh';

/** A path with no dot, which every app answers with its page. */
export const DEEP_PATH = '/live-smoke/a-page';

/** A path with a dot that no build has: Vercel's 404. */
export const MISSING_FILE_PATH = '/live-smoke-missing.txt';

/** `security.txt`'s `Expires` this close is a warning: the next release moves it on. */
export const EXPIRES_WARN_DAYS = 30;

/** The highest `X-Beautinique-Ping` (D-523): 0 to 14 minutes, under Render's 15 of sleep. */
const PING_MINUTES_MAX = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

interface Answer {
  status: number;
  headers: Headers;
  body: string;
}

/** An answer, or why there was none. Redirects are answers too, never followed. */
async function call(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Answer | { error: string }> {
  try {
    const response = await fetch(url, {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: response.status, headers: response.headers, body: await response.text() };
  } catch (thrown) {
    return { error: thrown instanceof Error ? thrown.message : String(thrown) };
  }
}

/** A check of one call: a list of what is wrong, empty when right. */
type Expect = (answer: Answer) => string[];

const status =
  (wanted: number): Expect =>
  ({ status: got }) =>
    got === wanted ? [] : [`status ${String(got)}, not ${String(wanted)}`];

const noBody: Expect = ({ body }) =>
  body === '' ? [] : [`a body of ${String(body.length)} characters`];

const header =
  (name: string, test: (value: string | null) => boolean, wanted: string): Expect =>
  ({ headers }) => {
    const value = headers.get(name);
    return test(value)
      ? []
      : [`${name} ${value === null ? 'missing' : `"${value}"`}, not ${wanted}`];
  };

const headerIs = (name: string, wanted: string): Expect =>
  header(name, (value) => value === wanted, `"${wanted}"`);

const headerHas = (name: string, part: string): Expect =>
  header(name, (value) => value?.toLowerCase().includes(part) === true, `with "${part}"`);

const noHeader = (name: string): Expect => header(name, (value) => value === null, 'none');

/** Every security header of the template, exactly (SR-005), and no `X-Robots-Tag` it leaves out. */
function templateHeaders(app: string, family: AppFamily, wakeUrl: string | undefined): Expect {
  const wanted: Record<string, string> = securityHeaders(
    family,
    wakeUrl,
    APP_HOSTING[app]?.connect,
  );
  const checks = Object.entries(wanted).map(([name, value]) => headerIs(name, value));
  if (!('X-Robots-Tag' in wanted)) checks.push(noHeader('X-Robots-Tag'));
  return (answer) => checks.flatMap((check) => check(answer));
}

const html: Expect = headerHas('content-type', 'text/html');

/** A field of `security.txt`, or `undefined`. */
function fieldOf(text: string, name: string): string | undefined {
  return text
    .split('\n')
    .find((line) => line.startsWith(`${name}: `))
    ?.slice(name.length + 2)
    .trim();
}

const expiresOf = (text: string) => fieldOf(text, 'Expires');

/** `security.txt` (SR-103, RFC 9116): the report address, the app's own `Canonical`, an `Expires` ahead. */
function securityTxt(origin: string, now: Date): Expect {
  return ({ body }) => {
    const problems: string[] = [];
    const contact = fieldOf(body, 'Contact');
    if (contact !== SECURITY_REPORT_URL) problems.push(`Contact "${contact ?? 'none'}"`);
    const canonical = fieldOf(body, 'Canonical');
    if (canonical !== `${origin}${SECURITY_TXT_PATH}`)
      problems.push(`Canonical "${canonical ?? 'none'}"`);
    const expires = expiresOf(body);
    const at = Date.parse(expires ?? '');
    if (Number.isNaN(at)) problems.push(`Expires "${expires ?? 'none'}"`);
    else if (at <= now.getTime()) problems.push(`Expires ${expires ?? ''} has passed`);
    return problems;
  };
}

/** The first `/assets/` file the page loads, for the cache check. */
export function firstAssetOf(page: string): string | undefined {
  return /(?:src|href)="(\/assets\/[^"]+)"/.exec(page)?.[1];
}

/** The live smoke's lines, in order: the gateway first, then each app. */
export async function liveSmoke(options: SmokeOptions): Promise<SmokeReport> {
  const { gatewayOrigin, apps, wakeUrl, now = new Date(), timeoutMs = 30_000 } = options;
  const lines: SmokeLine[] = [];

  async function check(
    target: string,
    what: string,
    url: string,
    init: RequestInit,
    expects: Expect[],
  ): Promise<Answer | undefined> {
    const answer = await call(url, init, timeoutMs);
    if ('error' in answer) {
      lines.push({ outcome: 'fail', target, check: what, detail: `no answer: ${answer.error}` });
      return undefined;
    }
    const problems = expects.flatMap((expect) => expect(answer));
    lines.push(
      problems.length === 0
        ? { outcome: 'pass', target, check: what }
        : { outcome: 'fail', target, check: what, detail: problems.join('; ') },
    );
    return answer;
  }

  const gateway = (path: string) => `${gatewayOrigin}${path}`;

  // Render keeps a sleeping free service asleep for a client with no browser (§5 rule 2): a 503
  // "Application loading" page, or Cloudflare's 429. Then nothing else can be checked.
  const health = await check('gateway', 'GET /health: 200', gateway('/health'), {}, [status(200)]);
  if (health !== undefined && (health.status === 503 || health.status === 429)) {
    const last = lines.at(-1);
    if (last !== undefined) {
      last.detail = `status ${String(health.status)}: the server is asleep. Open Master in a browser, wait for its screen, then run the smoke again.`;
    }
    return { asleep: true, lines };
  }
  await check('gateway', 'HEAD /health: 200', gateway('/health'), { method: 'HEAD' }, [
    status(200),
  ]);

  // The pingers' route (D-523 rule 5): 204, no body, never cached; any other method is closed.
  const pingRight = [status(204), noBody, headerIs('cache-control', 'no-store')];
  await check('gateway', 'GET /ping: 204, no body, no-store', gateway('/ping'), {}, pingRight);
  await check('gateway', 'HEAD /ping: 204, no-store', gateway('/ping'), { method: 'HEAD' }, [
    status(204),
    headerIs('cache-control', 'no-store'),
  ]);
  await check('gateway', 'POST /ping: 403', gateway('/ping'), { method: 'POST' }, [
    status(403),
    noBody,
  ]);

  // `/wake` (SR-089, D-523): the ping's interval, and CORS for an app's exact origin only.
  const pingMinutes = header(
    WAKE_PING_HEADER,
    (value) => value !== null && /^\d+$/.test(value) && Number(value) <= PING_MINUTES_MAX,
    `whole minutes from 0 to ${String(PING_MINUTES_MAX)}`,
  );
  const appOrigin = apps[0]?.origin;
  if (appOrigin !== undefined) {
    await check(
      'gateway',
      `GET /wake from ${appOrigin}: 204, ping minutes, CORS for it`,
      gateway('/wake'),
      { headers: { origin: appOrigin } },
      [
        status(204),
        noBody,
        headerIs('cache-control', 'no-store'),
        pingMinutes,
        headerIs('access-control-allow-origin', appOrigin),
        headerHas('access-control-expose-headers', WAKE_PING_HEADER.toLowerCase()),
        noHeader('access-control-allow-credentials'),
        noHeader('set-cookie'),
      ],
    );
  }
  await check(
    'gateway',
    'GET /wake from another origin: 204, no CORS',
    gateway('/wake'),
    { headers: { origin: 'https://example.com' } },
    [status(204), pingMinutes, noHeader('access-control-allow-origin')],
  );

  // Without an app's secret, everything else is a 403 with no body (SR-002).
  for (const path of [PERSONAL_PATH, '/ready', '/']) {
    await check('gateway', `GET ${path} with no secret: 403, no body`, gateway(path), {}, [
      status(403),
      noBody,
      headerIs('cache-control', 'no-store'),
    ]);
  }

  for (const live of apps) {
    const { app, origin, family, version } = live;
    const page = (path: string) => `${origin}${path}`;
    const security = templateHeaders(app, family, wakeUrl);

    // The app's headers on its page, a deep path, its files, and a missing file (SR-005).
    const home = await check(app, 'GET /: 200, HTML, the template headers', page('/'), {}, [
      status(200),
      html,
      security,
    ]);
    await check(app, `GET ${DEEP_PATH}: 200, the app's page`, page(DEEP_PATH), {}, [
      status(200),
      html,
      security,
    ]);
    const txt = await check(
      app,
      `GET ${SECURITY_TXT_PATH}: Contact, Canonical, Expires`,
      page(SECURITY_TXT_PATH),
      {},
      [status(200), security, securityTxt(origin, now)],
    );
    const daysLeft = (Date.parse(expiresOf(txt?.body ?? '') ?? '') - now.getTime()) / DAY_MS;
    if (daysLeft > 0 && daysLeft < EXPIRES_WARN_DAYS) {
      lines.push({
        outcome: 'warn',
        target: app,
        check: `${SECURITY_TXT_PATH}: Expires`,
        detail: `${String(Math.floor(daysLeft))} days left; the next release moves it on`,
      });
    }
    await check(app, 'GET /manifest.webmanifest: 200', page('/manifest.webmanifest'), {}, [
      status(200),
      security,
    ]);
    const asset = home === undefined ? undefined : firstAssetOf(home.body);
    if (asset === undefined) {
      lines.push({
        outcome: 'fail',
        target: app,
        check: 'GET /assets/: immutable',
        detail: 'the page names no /assets/ file',
      });
    } else {
      await check(app, `GET ${asset}: immutable`, page(asset), {}, [
        status(200),
        headerHas('cache-control', 'immutable'),
        security,
      ]);
    }
    await check(app, `GET ${MISSING_FILE_PATH}: 404`, page(MISSING_FILE_PATH), {}, [status(404)]);

    // `/api` through the app: its secret goes on to the gateway, and the gateway's checks answer
    // in their order (SR-035, 426, SR-004, SR-030).
    const apiHeaders = { [APP_HEADER]: app, [APP_VERSION_HEADER]: version };
    await check(app, `GET ${PERSONAL_PATH} with no app header: 403`, page(PERSONAL_PATH), {}, [
      status(403),
    ]);
    await check(
      app,
      `GET ${PERSONAL_PATH} with no version: 426`,
      page(PERSONAL_PATH),
      { headers: { [APP_HEADER]: app } },
      [status(426)],
    );
    await check(
      app,
      `GET ${PERSONAL_PATH} with no session: 401, private, not from the CDN`,
      page(PERSONAL_PATH),
      { headers: apiHeaders },
      [
        status(401),
        headerHas('cache-control', 'private'),
        headerHas('cache-control', 'no-store'),
        header(
          'x-vercel-cache',
          (value) => value === null || !['HIT', 'STALE', 'PRERENDER'].includes(value),
          'a CDN miss',
        ),
      ],
    );
    await check(
      app,
      `POST ${CHANGE_PATH} with no Origin: 403`,
      page(CHANGE_PATH),
      { method: 'POST', headers: apiHeaders },
      [status(403)],
    );
  }

  return { asleep: false, lines };
}

/** The apps that are live: each app folder with its `vercel.json`, at its Vercel address. */
export function liveAppsIn(root: string): LiveApp[] {
  return appsIn(root)
    .filter((app) => existsSync(join(root, 'frontend', app, VERCEL_FILE)))
    .map((app) => {
      const { host, family } = APP_HOSTING[app] as (typeof APP_HOSTING)[string];
      const { version } = JSON.parse(
        readFileSync(join(root, 'frontend', app, 'package.json'), 'utf8'),
      ) as { version: string };
      return { app, origin: `https://${host}`, family, version };
    });
}

/** One line of the report, as the terminal shows it. */
export function smokeLineText({ outcome, target, check, detail }: SmokeLine): string {
  const mark = { pass: 'Pass', fail: 'Fail', warn: 'Warn' }[outcome];
  return `${mark}  ${target.padEnd(8)} ${check}${detail === undefined ? '' : `\n      ${detail}`}`;
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : [];

/**
 * The commit that the gateway should run at this checkout: Render builds a release only when it
 * changed a path of render.yaml's `buildFilter`, so it is the newest such one, often an earlier one
 * than the release. `undefined` when no commit changed one of the paths.
 */
export function expectedGatewayCommit(
  filter: BlueprintService['buildFilter'],
  git: (args: string[]) => string,
): string | undefined {
  const commit = git([
    'log',
    '-1',
    '--first-parent',
    '--format=%H',
    'HEAD',
    '--',
    ...strings(filter?.paths).map((path) => `:(top,glob)${path}`),
    ...strings(filter?.ignoredPaths).map((path) => `:(top,exclude,glob)${path}`),
  ]).trim();
  return commit === '' ? undefined : commit;
}

/** What to compare by eye: no open route of the gateway says its commit, Master's Ops page does. */
export function gatewayCommitText(checkout: string, expected: string | undefined): string {
  const short = (commit: string): string => commit.slice(0, 7);
  const here = `This checkout is ${short(checkout)}.`;
  if (expected === undefined) return `${here} The commit the gateway should run is not known.`;
  return `${here} The gateway should run ${short(expected)} (or a later commit): the newest wake on Master's Ops page says it.
An older one there: the deploy is not live yet, run the smoke again after it.`;
}
