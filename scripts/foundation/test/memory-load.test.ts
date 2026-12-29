import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, test } from 'vitest';

import { totpCode, totpStep } from '../../../packages/backend/crypto/src/index.ts';
import { identityRoutes } from '../../../packages/shared/contracts/src/index.ts';
import {
  atRate,
  authenticator,
  CookieJar,
  EDGE_SECRET_HEADER,
  loadLine,
  loadResultOf,
  percentileOf,
  runLoad,
  send,
  setUpStaff,
  SIGN_IN_PATH,
  statsOf,
  STEADY_CYCLE,
  waitForBoot,
  type GatewayTarget,
  type Outcome,
} from '../src/memory-load.ts';

// The runner never meets a real gateway in a test: a fake one on the laptop answers as the
// gateway does, and checks what the runner sends (D-525 rule 3).
const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
});

async function listen(
  handler: (request: IncomingMessage, response: ServerResponse, body: string) => void,
): Promise<string> {
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      handler(request, response, body);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

const targetAt = (gateway: string): GatewayTarget => ({
  gateway,
  appOrigin: 'https://master.memory.invalid',
  edgeSecret: 'fake'.repeat(10),
  appVersion: '1.0.0',
  clientIp: '203.0.113.7',
});

describe('the cookie jar', () => {
  test('a cookie goes only under its own path, and Max-Age=0 takes it away', () => {
    const jar = new CookieJar();
    jar.take([
      'bq_access=a1; Path=/; HttpOnly; Secure; SameSite=Strict',
      'bq_refresh=r1; Path=/api/v1/identity/session; HttpOnly; Secure',
    ]);
    assert.equal(jar.header('/api/v1/gateway/settings'), 'bq_access=a1');
    assert.equal(jar.header('/api/v1/identity/session/refresh'), 'bq_access=a1; bq_refresh=r1');
    assert.equal(jar.header('/api/v1/identity/sessionx'), 'bq_access=a1');
    jar.take(['bq_access=; Path=/; Max-Age=0', 'bq_refresh=r2; Path=/api/v1/identity/session']);
    assert.equal(jar.header('/api/v1/identity/session/refresh'), 'bq_refresh=r2');
    assert.equal(jar.size, 1);
  });
});

describe('a call as the app site sends it', () => {
  test("an API call has the app's secret, name and version; a change its Origin; all the client IP", async () => {
    const seen: IncomingMessage[] = [];
    const gateway = await listen((request, response) => {
      seen.push(request);
      response.setHeader('set-cookie', 'bq_access=a1; Path=/');
      response.end('{}');
    });
    const target = targetAt(gateway);
    const jar = new CookieJar();
    await send(target, jar, { method: 'POST', path: SIGN_IN_PATH, kind: 'signIn', body: {} });
    await send(target, jar, { method: 'GET', path: '/api/v1/identity/me', kind: 'read' });
    await send(target, jar, { method: 'GET', path: '/health', kind: 'open' });
    await send(target, jar, { method: 'GET', path: '/wake', kind: 'open' });
    const headersOf = (index: number) => {
      const found = seen[index];
      assert.ok(found, `call ${String(index + 1)} reached the gateway`);
      return found.headers;
    };
    const [post, read, health, wake] = [headersOf(0), headersOf(1), headersOf(2), headersOf(3)];
    assert.equal(post[EDGE_SECRET_HEADER], target.edgeSecret);
    assert.equal(post['x-beautinique-app'], 'master');
    assert.equal(post['x-app-version'], '1.0.0');
    assert.equal(post.origin, target.appOrigin);
    assert.equal(post['content-type'], 'application/json');
    assert.equal(post['x-forwarded-for'], target.clientIp);
    assert.equal(read.origin, undefined);
    assert.equal(read.cookie, 'bq_access=a1');
    // The open routes need no secret, as an outside pinger or the app's /wake.
    assert.equal(health[EDGE_SECRET_HEADER], undefined);
    assert.equal(health.origin, undefined);
    assert.equal(wake.origin, target.appOrigin);
  });

  test('no answer in time is a timeout; no server is a network error', async () => {
    const gateway = await listen(() => {
      // Never answers.
    });
    const slow = await send(targetAt(gateway), new CookieJar(), STEADY_CYCLE[2] as never, 100);
    assert.equal(slow.status, 0);
    assert.equal(slow.failure, 'timeout');
    const none = await send(
      targetAt('http://127.0.0.1:1'),
      new CookieJar(),
      STEADY_CYCLE[2] as never,
    );
    assert.equal(none.failure, 'network');
  });
});

describe('the numbers of a phase', () => {
  test('the nearest-rank percentile', () => {
    const sorted = Array.from({ length: 100 }, (_, index) => index + 1);
    assert.equal(percentileOf(sorted, 95), 95);
    assert.equal(percentileOf(sorted, 50), 50);
    assert.equal(percentileOf([7], 95), 7);
    assert.equal(percentileOf([], 95), 0);
  });

  test("each class's p95, the statuses, the 503s, timeouts and network errors", () => {
    const outcome = (status: number, ms: number, failure?: Outcome['failure']): Outcome => ({
      status,
      ms,
      ...(failure === undefined ? {} : { failure }),
    });
    const samples = [
      ...Array.from({ length: 19 }, (_, index) => ({
        kind: 'read' as const,
        outcome: outcome(200, index + 1),
      })),
      { kind: 'read' as const, outcome: outcome(503, 900) },
      { kind: 'open' as const, outcome: outcome(204, 3) },
      { kind: 'open' as const, outcome: outcome(0, 30_000, 'timeout') },
      { kind: 'signIn' as const, outcome: outcome(0, 2, 'network') },
    ];
    const stats = statsOf(samples, 2);
    assert.equal(stats.requests, 23);
    assert.deepEqual(stats.byStatus, { '200': 19, '503': 1, '204': 1, '0': 2 });
    assert.deepEqual(stats.classes.read, {
      count: 20,
      p50Ms: 10,
      p95Ms: 19,
      maxMs: 900,
      refused: { '503': 1 },
    });
    assert.equal(stats.serviceUnavailable, 1);
    assert.equal(stats.timeouts, 1);
    assert.equal(stats.networkErrors, 1);
    assert.equal(stats.dropped, 2);
  });

  test('each class keeps the statuses that were no 2xx; no answer at all is not one of them', () => {
    const samples = [200, 401, 401, 304, 0].map((status) => ({
      kind: 'read' as const,
      outcome: { status, ms: 1 },
    }));
    const stats = statsOf([
      ...samples,
      { kind: 'open', outcome: { status: 429, ms: 1 } },
      { kind: 'signIn', outcome: { status: 201, ms: 1 } },
    ]);
    assert.deepEqual(stats.classes.read?.refused, { '304': 1, '401': 2 });
    assert.deepEqual(stats.classes.open?.refused, { '429': 1 });
    assert.deepEqual(stats.classes.signIn?.refused, {});
  });
});

describe('the fixed rate (an open load)', () => {
  test('each call starts at its own moment, whatever the answers take', async () => {
    let clock = 0;
    const starts: number[] = [];
    const deps = {
      now: () => clock,
      sleep: (ms: number) => {
        clock += ms;
        return Promise.resolve();
      },
    };
    const result = await atRate(
      5,
      2_000,
      () => {
        starts.push(clock);
        return Promise.resolve();
      },
      { deps },
    );
    assert.deepEqual(result, { sent: 10, dropped: 0 });
    assert.deepEqual(starts, [0, 200, 400, 600, 800, 1000, 1200, 1400, 1600, 1800]);
  });

  test('past the most in flight a call is dropped and counted', async () => {
    let clock = 0;
    const deps = {
      now: () => clock,
      sleep: (ms: number) => {
        clock += ms;
        return Promise.resolve();
      },
    };
    const hanging: (() => void)[] = [];
    const run = atRate(
      10,
      1_000,
      () =>
        new Promise<void>((resolve) => {
          hanging.push(resolve);
        }),
      { deps, maxInFlight: 3 },
    );
    await new Promise((resolve) => setImmediate(resolve));
    for (const done of hanging) done();
    assert.deepEqual(await run, { sent: 3, dropped: 7 });
  });
});

describe("the measure's authenticator", () => {
  test('never gives a step twice, and starts after an earlier phase', async () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    let clock = 1_766_221_200_000;
    const deps = {
      now: () => clock,
      sleep: (ms: number) => {
        clock += ms;
        return Promise.resolve();
      },
    };
    const now = totpStep(clock);
    const codes = authenticator(secret, now, deps);
    assert.equal(await codes.next(), totpCode(secret, now + 1));
    assert.ok(totpStep(clock) >= now + 1, 'it waited for the next step');
    assert.equal(codes.lastStep, now + 1);
    assert.equal(await codes.next(), totpCode(secret, now + 2));
  });
});

const { setup, signIn } = identityRoutes;
const STAFF_STEPS = [setup.authenticator, setup.finish, signIn.password, signIn.authenticator];

// A fake gateway with the staff routes of the measure: setup, sign-in, the reads and refresh. It
// refuses a body that the contract does, so that a step which lags behind it fails here first.
async function fakeGateway(secret: string) {
  const calls: string[] = [];
  let signIns = 0;
  const gateway = await listen((request, response, body) => {
    const path = request.url ?? '';
    calls.push(`${request.method ?? ''} ${path}`);
    const given = body === '' ? {} : (JSON.parse(body) as Record<string, string>);
    const codeOk = given['code'] === totpCode(secret, totpStep(Date.now()));
    const step = STAFF_STEPS.find((route) => route.path === path);
    const refused = step?.body.safeParse(given).error;
    const answer = ((): [number, unknown, string?] => {
      if (refused !== undefined) return [400, refused.issues.map(({ message }) => message)];
      if (path === '/health' || path === '/ready') return [200, {}];
      if (path === '/api/v1/identity/setup/authenticator') {
        return [200, { email: 'm@example.com', secret, otpauthUri: '' }];
      }
      if (path === '/api/v1/identity/setup/finish') {
        return codeOk ? [200, { recoveryCodes: [] }] : [400, { code: 'IDENTITY_CODE_WRONG' }];
      }
      if (path === SIGN_IN_PATH) {
        signIns += 1;
        return [200, { challengeId: `c${String(signIns)}`, next: 'authenticator' }];
      }
      if (path === '/api/v1/identity/sign-in/authenticator') {
        return codeOk ? [200, { recoveryCodesLeft: 10 }, 'bq_access=a1; Path=/'] : [400, {}];
      }
      if (path.startsWith('/api/')) {
        return request.headers.cookie === 'bq_access=a1' ? [200, {}] : [401, {}];
      }
      return [204, undefined];
    })();
    const [status, value, cookie] = answer;
    response.statusCode = status;
    if (cookie !== undefined) response.setHeader('set-cookie', cookie);
    response.end(value === undefined ? undefined : JSON.stringify(value));
  });
  return { gateway, calls, signIns: () => signIns };
}

describe('the phases against a fake gateway', () => {
  test('boot waits for /health, then /ready', async () => {
    let healthCalls = 0;
    const gateway = await listen((request, response) => {
      if (request.url === '/health') healthCalls += 1;
      response.statusCode = request.url === '/health' && healthCalls < 3 ? 503 : 200;
      response.end();
    });
    const boot = await waitForBoot(targetAt(gateway), { everyMs: 10 });
    assert.ok(Date.parse(boot.readyAt) >= Date.parse(boot.healthAt));
    assert.equal(healthCalls, 3);
  });

  test("setup gives the authenticator's secret; the load signs in and reads with the cookie", async () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const fake = await fakeGateway(secret);
    const target = targetAt(fake.gateway);
    const setup = await setUpStaff(target, { token: 't', password: 'p' });
    assert.equal(setup.secret, secret);
    const stats = await runLoad(
      target,
      { email: 'm@example.com', password: 'p', codes: authenticator(secret) },
      { rate: 20, durationMs: 1_000, burstEveryMs: 400, burst: 2 },
    );
    assert.equal(stats.byStatus['401'], undefined, 'every read had the session');
    assert.equal(stats.classes.read?.count, 14);
    assert.equal(stats.classes.open?.count, 6);
    // The sign-in's two steps, then 2 password sign-ins at the start and one burst each 400 ms.
    assert.ok((stats.classes.signIn?.count ?? 0) >= 2 + 2 * 3);
    assert.ok(fake.signIns() >= 1 + 2 * 3);
  });
});

describe("the runner's lines", () => {
  test('a phase result is found by its tag and phase, the last one first', () => {
    const output = [
      'npm notice something',
      loadLine('boot', { healthAt: 'a' }),
      '{"tag":"other"}',
      loadLine('boot', { healthAt: 'b' }),
    ].join('\n');
    assert.deepEqual(loadResultOf(output, 'boot'), { healthAt: 'b' });
    assert.equal(loadResultOf(output, 'steady'), undefined);
  });
});
