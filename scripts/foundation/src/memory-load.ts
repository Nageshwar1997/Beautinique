// The load of the 512 MB measure (docs/OPERATIONS.md §10 rules 2 and 3, D-525): a small runner of
// its own, with no new dependency, in a container on the measure's own network, so no network delay
// of the laptop's goes into a time. It calls the gateway as an app's Vercel site does (the app's
// secret header, its name and version, its Origin on a change, a client's IP), keeps the session's
// cookies by their path as a browser does, and sends at a fixed rate: a slow answer does not slow
// the rate down. Each phase prints one line of JSON with its numbers.
import { totpCode, totpStep } from '../../../packages/backend/crypto/src/index.ts';
import { APP_HEADER, APP_VERSION_HEADER } from '../../../packages/shared/contracts/src/client.ts';

/** The app the measure signs in to and calls as. */
export const MEASURE_APP = 'master';
/** The tag of the runner's own lines, so the laptop's command finds them in its output. */
export const LOAD_TAG = 'bq-memory-load';
/** The gateway's check of an app's secret (SR-002). */
export const EDGE_SECRET_HEADER = 'x-beautinique-edge';
/** How long one call may take before it counts as timed out. */
export const CALL_TIMEOUT_MS = 30_000;
/** The access token lasts 10 minutes (identity's tokens): the runner refreshes the session after 8. */
export const REFRESH_AFTER_MS = 8 * 60_000;
/** A refresh that failed is tried again this soon, not after another 8 minutes. */
export const REFRESH_RETRY_MS = 5_000;
/** The most calls in flight; past it a call is not sent and counts as dropped. */
export const MAX_IN_FLIGHT = 200;

/** Where the gateway is and what an app's Vercel site sends with every call. */
export interface GatewayTarget {
  /** The gateway's address on the measure's network, like `http://gateway:10000`. */
  gateway: string;
  /** The app the calls are from. @default MEASURE_APP */
  app?: string;
  /** The app's origin, as GATEWAY_APP_ORIGINS names it. */
  appOrigin: string;
  /** The app's value of GATEWAY_APP_SECRETS: what Vercel's BQ_EDGE_SECRET is live. */
  edgeSecret: string;
  appVersion: string;
  /** The client's IP, sent as the proxies in front of the gateway send it. */
  clientIp: string;
}

export type CallClass = 'open' | 'read' | 'signIn' | 'session';
export type CallMethod = 'GET' | 'HEAD' | 'POST';

/** One call of the load. `open` is one of the gateway's own routes, which need no secret. */
export interface Call {
  method: CallMethod;
  path: string;
  kind: CallClass;
  body?: unknown;
}

export interface Outcome {
  status: number;
  ms: number;
  /** Why no answer came. */
  failure?: 'timeout' | 'network';
  text?: string;
}

/**
 * The session's cookies, each sent only on the paths under its own `Path`, as a browser does: the
 * refresh token's goes to the session's routes only (SR-027). `Max-Age=0` or an empty value takes
 * a cookie away.
 */
export class CookieJar {
  readonly #cookies = new Map<string, { value: string; path: string }>();

  take(setCookies: readonly string[]): void {
    for (const line of setCookies) {
      const [pair = '', ...attributes] = line.split(';');
      const equals = pair.indexOf('=');
      if (equals <= 0) continue;
      const name = pair.slice(0, equals).trim();
      const value = pair.slice(equals + 1).trim();
      let path = '/';
      let gone = value === '';
      for (const attribute of attributes) {
        const [key = '', ...rest] = attribute.split('=');
        const lower = key.trim().toLowerCase();
        if (lower === 'path') path = rest.join('=').trim() || '/';
        if (lower === 'max-age' && Number(rest.join('=').trim()) <= 0) gone = true;
      }
      if (gone) this.#cookies.delete(name);
      else this.#cookies.set(name, { value, path });
    }
  }

  /** The `Cookie` header for a path, or undefined when no cookie goes to it. */
  header(path: string): string | undefined {
    const pairs: string[] = [];
    for (const [name, cookie] of this.#cookies) {
      const under =
        cookie.path === '/' || path === cookie.path || path.startsWith(`${cookie.path}/`);
      if (under) pairs.push(`${name}=${cookie.value}`);
    }
    return pairs.length === 0 ? undefined : pairs.join('; ');
  }

  get size(): number {
    return this.#cookies.size;
  }
}

/** Sends one call as the app's site does, and times it. */
export async function send(
  target: GatewayTarget,
  jar: CookieJar,
  call: Call,
  timeoutMs = CALL_TIMEOUT_MS,
): Promise<Outcome> {
  const headers: Record<string, string> = { 'x-forwarded-for': target.clientIp };
  if (call.kind === 'open') {
    // A browser's `/wake` comes from the app's page, cross-origin.
    if (call.path === '/wake') headers['origin'] = target.appOrigin;
  } else {
    headers[EDGE_SECRET_HEADER] = target.edgeSecret;
    headers[APP_HEADER] = target.app ?? MEASURE_APP;
    headers[APP_VERSION_HEADER] = target.appVersion;
  }
  if (call.method === 'POST') {
    headers['origin'] = target.appOrigin;
    headers['content-type'] = 'application/json';
  }
  const cookie = jar.header(call.path);
  if (cookie !== undefined) headers['cookie'] = cookie;
  const started = performance.now();
  try {
    const response = await fetch(`${target.gateway}${call.path}`, {
      method: call.method,
      headers,
      ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    jar.take(response.headers.getSetCookie());
    const text = await response.text();
    return { status: response.status, ms: performance.now() - started, text };
  } catch (error) {
    const timeout = error instanceof DOMException && error.name === 'TimeoutError';
    return { status: 0, ms: performance.now() - started, failure: timeout ? 'timeout' : 'network' };
  }
}

/** The nearest-rank percentile of numbers already sorted from small to large. */
export function percentileOf(sorted: readonly number[], percent: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((percent / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1] ?? 0;
}

export interface ClassStats {
  count: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  /** The answers that were no 2xx, by status; a call with no answer is counted on its own. */
  refused: Record<string, number>;
}

export interface LoadStats {
  requests: number;
  /** The count of each answer's status; `0` is a call with no answer. */
  byStatus: Record<string, number>;
  classes: Partial<Record<CallClass, ClassStats>>;
  serviceUnavailable: number;
  timeouts: number;
  networkErrors: number;
  /** Calls not sent because too many were in flight. */
  dropped: number;
}

const whole = (value: number): number => Math.round(value);

/** The numbers of a phase's calls: each class's times are sorted once. */
export function statsOf(
  samples: readonly { kind: CallClass; outcome: Outcome }[],
  dropped = 0,
): LoadStats {
  const byStatus: Record<string, number> = {};
  const times = new Map<CallClass, number[]>();
  const refused = new Map<CallClass, Record<string, number>>();
  let timeouts = 0;
  let networkErrors = 0;
  for (const { kind, outcome } of samples) {
    const status = String(outcome.status);
    byStatus[status] = (byStatus[status] ?? 0) + 1;
    if (outcome.failure === 'timeout') timeouts += 1;
    if (outcome.failure === 'network') networkErrors += 1;
    const list = times.get(kind) ?? [];
    list.push(outcome.ms);
    times.set(kind, list);
    const counts = refused.get(kind) ?? {};
    if (outcome.status !== 0 && (outcome.status < 200 || outcome.status > 299)) {
      counts[status] = (counts[status] ?? 0) + 1;
    }
    refused.set(kind, counts);
  }
  const classes: Partial<Record<CallClass, ClassStats>> = {};
  for (const [kind, list] of times) {
    const sorted = list.sort((a, b) => a - b);
    classes[kind] = {
      count: sorted.length,
      p50Ms: whole(percentileOf(sorted, 50)),
      p95Ms: whole(percentileOf(sorted, 95)),
      maxMs: whole(sorted.at(-1) ?? 0),
      refused: refused.get(kind) ?? {},
    };
  }
  return {
    requests: samples.length,
    byStatus,
    classes,
    serviceUnavailable: byStatus['503'] ?? 0,
    timeouts,
    networkErrors,
    dropped,
  };
}

export interface RateDeps {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

const realRate: RateDeps = {
  now: () => performance.now(),
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

/**
 * Starts `fire(i)` at `rate` a second for `durationMs`, each at its own moment from the start, so
 * a slow answer never holds the next call back (an open load). Past `maxInFlight` a call is
 * dropped and counted. Resolves once every call sent has ended.
 */
export async function atRate(
  rate: number,
  durationMs: number,
  fire: (index: number) => Promise<void>,
  { deps = realRate, maxInFlight = MAX_IN_FLIGHT }: { deps?: RateDeps; maxInFlight?: number } = {},
): Promise<{ sent: number; dropped: number }> {
  const start = deps.now();
  const total = Math.floor((durationMs / 1000) * rate);
  const running = new Set<Promise<void>>();
  let dropped = 0;
  for (let index = 0; index < total; index += 1) {
    const due = start + (index * 1000) / rate;
    const wait = due - deps.now();
    if (wait > 0) await deps.sleep(wait);
    if (running.size >= maxInFlight) {
      dropped += 1;
      continue;
    }
    const call = fire(index).finally(() => running.delete(call));
    running.add(call);
  }
  await Promise.all(running);
  return { sent: total - dropped, dropped };
}

/**
 * An authenticator app: a code of a step after the last one taken (identity takes a step once,
 * SR-011), waiting for the clock when that step is still ahead. `after` is the last step an
 * earlier phase took, so phases in their own processes never give one step twice.
 */
export function authenticator(
  secret: string,
  after = Number.NEGATIVE_INFINITY,
  deps: RateDeps = { now: () => Date.now(), sleep: realRate.sleep },
) {
  let last = after;
  return {
    async next(): Promise<string> {
      const step = Math.max(last + 1, totpStep(deps.now()));
      while (step > totpStep(deps.now())) await deps.sleep(1_000);
      last = step;
      return totpCode(secret, step);
    },
    get lastStep(): number {
      return last;
    },
  };
}

export type Authenticator = ReturnType<typeof authenticator>;

/** The calls of the usual load, in a cycle: 7 reads of Master's pages, 3 of the open routes. */
export const STEADY_CYCLE: readonly Call[] = Object.freeze([
  { method: 'GET', path: '/api/v1/identity/me', kind: 'read' },
  { method: 'GET', path: '/api/v1/gateway/ops-status', kind: 'read' },
  { method: 'GET', path: '/health', kind: 'open' },
  { method: 'GET', path: '/api/v1/gateway/settings', kind: 'read' },
  { method: 'GET', path: '/ping', kind: 'open' },
  { method: 'GET', path: '/api/v1/identity/me', kind: 'read' },
  { method: 'GET', path: '/api/v1/gateway/kill-switches', kind: 'read' },
  { method: 'GET', path: '/wake', kind: 'open' },
  { method: 'GET', path: '/api/v1/gateway/ops-status', kind: 'read' },
  { method: 'GET', path: '/api/v1/gateway/settings', kind: 'read' },
]);

export const SIGN_IN_PATH = '/api/v1/identity/sign-in';
const SIGN_IN_CODE_PATH = '/api/v1/identity/sign-in/authenticator';
const SETUP_AUTHENTICATOR_PATH = '/api/v1/identity/setup/authenticator';
const SETUP_FINISH_PATH = '/api/v1/identity/setup/finish';
const REFRESH_PATH = '/api/v1/identity/session/refresh';

/** A phase step that must answer 2xx, or the phase stops with what came back. */
async function expectOk(target: GatewayTarget, jar: CookieJar, call: Call): Promise<Outcome> {
  const outcome = await send(target, jar, call);
  if (outcome.status < 200 || outcome.status > 299) {
    const why = outcome.failure ?? (outcome.text ?? '').slice(0, 300);
    throw new Error(`${call.method} ${call.path}: ${String(outcome.status)} ${why}`);
  }
  return outcome;
}

/** The staff account's setup (the code that the Master command gave): its authenticator's secret. */
export async function setUpStaff(
  target: GatewayTarget,
  { token, password }: { token: string; password: string },
): Promise<{ secret: string; lastStep: number }> {
  const jar = new CookieJar();
  const started = await expectOk(target, jar, {
    method: 'POST',
    path: SETUP_AUTHENTICATOR_PATH,
    kind: 'signIn',
    body: { token, app: MEASURE_APP },
  });
  const { secret } = JSON.parse(started.text ?? '{}') as { secret: string };
  const codes = authenticator(secret);
  await expectOk(target, jar, {
    method: 'POST',
    path: SETUP_FINISH_PATH,
    kind: 'signIn',
    body: { token, password, code: await codes.next(), app: MEASURE_APP },
  });
  return { secret, lastStep: codes.lastStep };
}

/** The password step of a staff sign-in: the one with argon2id, and its ticket. */
export function passwordStep(email: string, password: string): Call {
  return {
    method: 'POST',
    path: SIGN_IN_PATH,
    kind: 'signIn',
    body: { email, password, app: MEASURE_APP },
  };
}

/** A whole staff sign-in, password and code: the session's cookies in the jar. */
export async function signIn(
  target: GatewayTarget,
  jar: CookieJar,
  { email, password, codes }: { email: string; password: string; codes: Authenticator },
): Promise<Outcome[]> {
  const first = await expectOk(target, jar, passwordStep(email, password));
  const { challengeId } = JSON.parse(first.text ?? '{}') as { challengeId: string };
  const second = await expectOk(target, jar, {
    method: 'POST',
    path: SIGN_IN_CODE_PATH,
    kind: 'signIn',
    body: { challengeId, app: MEASURE_APP, code: await codes.next() },
  });
  return [first, second];
}

/** Waits for the gateway after its container starts: the first `/health` 200, then `/ready` 200. */
export async function waitForBoot(
  target: GatewayTarget,
  { timeoutMs = 300_000, everyMs = 200 }: { timeoutMs?: number; everyMs?: number } = {},
): Promise<{ healthAt: string; readyAt: string }> {
  const jar = new CookieJar();
  const until = Date.now() + timeoutMs;
  const firstOk = async (call: Call): Promise<string> => {
    while (Date.now() < until) {
      const outcome = await send(target, jar, call, everyMs * 10);
      if (outcome.status === 200) return new Date().toISOString();
      await realRate.sleep(everyMs);
    }
    throw new Error(`${call.path} gave no 200 in ${String(timeoutMs / 1000)} s`);
  };
  const healthAt = await firstOk({ method: 'GET', path: '/health', kind: 'open' });
  const readyAt = await firstOk({ method: 'GET', path: '/ready', kind: 'read' });
  return { healthAt, readyAt };
}

export interface LoadPlan {
  rate: number;
  durationMs: number;
  /** Every this many ms, `burst` password sign-ins at once on top of the load (halat 4). */
  burstEveryMs?: number;
  burst?: number;
}

/**
 * A phase of load after a sign-in: the cycle's calls at the plan's rate, the session refreshed
 * before its access token ends, and the plan's bursts of password sign-ins at once.
 */
export async function runLoad(
  target: GatewayTarget,
  credentials: { email: string; password: string; codes: Authenticator },
  plan: LoadPlan,
): Promise<LoadStats> {
  const jar = new CookieJar();
  const samples: { kind: CallClass; outcome: Outcome }[] = [];
  for (const outcome of await signIn(target, jar, credentials)) {
    samples.push({ kind: 'signIn', outcome });
  }
  let refreshAt = Date.now() + REFRESH_AFTER_MS;
  let refreshing: Promise<void> | undefined;
  const refreshed = async (): Promise<void> => {
    if (Date.now() < refreshAt) return;
    refreshing ??= send(target, jar, { method: 'POST', path: REFRESH_PATH, kind: 'session' })
      .then((outcome) => {
        samples.push({ kind: 'session', outcome });
        const renewed = outcome.status >= 200 && outcome.status < 300;
        refreshAt = Date.now() + (renewed ? REFRESH_AFTER_MS : REFRESH_RETRY_MS);
      })
      .finally(() => {
        refreshing = undefined;
      });
    await refreshing;
  };
  const bursts: Promise<void>[] = [];
  let timer: NodeJS.Timeout | undefined;
  if (plan.burstEveryMs !== undefined && (plan.burst ?? 0) > 0) {
    const burstOnce = () => {
      const calls = Array.from({ length: plan.burst ?? 0 }, async () => {
        const outcome = await send(
          target,
          new CookieJar(),
          passwordStep(credentials.email, credentials.password),
        );
        samples.push({ kind: 'signIn', outcome });
      });
      bursts.push(Promise.all(calls).then(() => undefined));
    };
    timer = setInterval(burstOnce, plan.burstEveryMs);
    burstOnce();
  }
  const { dropped } = await atRate(plan.rate, plan.durationMs, async (index) => {
    const call = STEADY_CYCLE[index % STEADY_CYCLE.length] as Call;
    if (call.kind === 'read') await refreshed();
    samples.push({ kind: call.kind, outcome: await send(target, jar, call) });
  });
  if (timer !== undefined) clearInterval(timer);
  await Promise.all(bursts);
  return statsOf(samples, dropped);
}

/** One line of a phase's result, tagged, for the laptop's command to read. */
export function loadLine(phase: string, result: unknown): string {
  return JSON.stringify({ tag: LOAD_TAG, phase, result });
}

/** The result of a phase in the runner's output; undefined when the phase printed none. */
export function loadResultOf(output: string, phase: string): unknown {
  for (const raw of output.split(/\r?\n/).reverse()) {
    if (!raw.includes(LOAD_TAG)) continue;
    try {
      const value = JSON.parse(raw.slice(raw.indexOf('{'))) as {
        tag?: string;
        phase?: string;
        result?: unknown;
      };
      if (value.tag === LOAD_TAG && value.phase === phase) return value.result;
    } catch {
      // Not one of the runner's own lines.
    }
  }
  return undefined;
}
