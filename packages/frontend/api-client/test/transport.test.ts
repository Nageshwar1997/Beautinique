import { createFakeClock } from '@beautinique/shared-clock';
import { ApiError, type AnyRoute } from '@beautinique/shared-contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApiClient, createServerClock, type ApiClientConfig } from '../src/index.ts';
import { sleep } from '../src/sleep.ts';
import { createAxiosTransport } from '../src/transport.ts';
import { ROUTES, refreshSession } from './utils/routes.ts';
import {
  errorBody,
  startServer,
  type Handler,
  type Reply,
  type Seen,
  type TestServer,
} from './utils/server.ts';

const ORDER = { orderId: 'o1', status: 'placed' };
const KEY = '0192f0c1-0000-7000-8000-000000000001';

let server: TestServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

async function setUp(handler: Handler, extra: Partial<ApiClientConfig<typeof ROUTES>> = {}) {
  server = await startServer(handler);
  const waits: number[] = [];
  const api = createApiClient({
    app: 'customer',
    appVersion: '1.4.0',
    routes: ROUTES,
    baseUrl: server.url,
    sleep: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
    random: () => 0.5,
    ...extra,
  });
  return { api, waits, seen: server.seen };
}

const failure = (error: unknown) => error;

describe('the headers of every call (AC-FRONTEND-KIT-7)', () => {
  it("SR-030, §5 rule 5: the custom header with the app's name and the app version", async () => {
    const { api, seen } = await setUp(() => ({ json: ORDER }));

    await expect(api.getOrder({ params: { orderId: 'o1' } })).resolves.toEqual(ORDER);
    expect(seen[0]).toMatchObject({ method: 'GET', url: '/api/v1/commerce/orders/o1' });
    expect(seen[0]?.headers).toMatchObject({
      'x-beautinique-app': 'customer',
      'x-app-version': '1.4.0',
      accept: 'application/json',
    });
    expect(seen[0]?.headers['x-activity']).toBeUndefined();
    expect(seen[0]?.headers.cookie).toBeUndefined();
  });

  it('SR-094: a background call says so', async () => {
    const { api, seen } = await setUp(() => ({ json: ORDER }));

    await api.getOrder({ params: { orderId: 'o1' } }, { background: true });
    expect(seen[0]?.headers['x-activity']).toBe('background');
  });

  it('the body goes as JSON, with the idempotency key', async () => {
    const { api, seen } = await setUp(() => ({ status: 201, json: ORDER }));

    await api.placeOrder({ body: { addressId: 'a1' } }, { idempotencyKey: KEY });
    expect(seen[0]?.body).toBe('{"addressId":"a1"}');
    expect(seen[0]?.headers).toMatchObject({
      'content-type': 'application/json',
      'idempotency-key': KEY,
    });
  });

  it('a 204 gives nothing', async () => {
    const { api } = await setUp(() => ({ status: 204 }));

    await expect(api.cancelOrder({ params: { orderId: 'o1' } })).resolves.toBeUndefined();
  });
});

describe('the retry (§5 rule 11, AC-FRONTEND-KIT-7)', () => {
  const busy = { status: 503, json: errorBody('SERVICE_UNAVAILABLE', 'Busy.') };

  it('a GET is tried again on a 503, twice at most, after 0.5 s and then 1.5 s', async () => {
    const { api, seen, waits } = await setUp(() => busy);

    const error = await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(error).toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
    expect(seen).toHaveLength(3);
    expect(waits).toEqual([500, 1500]);
  });

  it('a kill switch’s 503 is not tried again: the flow is paused, not busy (SR-009)', async () => {
    const paused = {
      status: 503,
      json: errorBody('MEDIA_UPLOADS_PAUSED', 'Uploads are paused right now.'),
    };
    const { api, seen, waits } = await setUp(() => paused);

    const error = await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(error).toMatchObject({ status: 503, code: 'MEDIA_UPLOADS_PAUSED' });
    expect(seen).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it('the jitter spreads the backoff by a fifth either way', async () => {
    const low = await setUp(() => busy, { random: () => 0 });
    await low.api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(low.waits).toEqual([400, 1200]);
    await server?.close();

    const high = await setUp(() => busy, { random: () => 0.999_999 });
    await high.api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(high.waits).toEqual([600, 1800]);
  });

  it('a GET that passes on the second try gives its answer', async () => {
    const { api, seen } = await setUp((_seen, all) => (all.length === 1 ? busy : { json: ORDER }));

    await expect(api.getOrder({ params: { orderId: 'o1' } })).resolves.toEqual(ORDER);
    expect(seen).toHaveLength(2);
  });

  it('a call with an idempotency key is tried again with the same key', async () => {
    const { api, seen } = await setUp((_seen, all) =>
      all.length < 3 ? busy : { status: 201, json: ORDER },
    );

    await expect(
      api.placeOrder({ body: { addressId: 'a1' } }, { idempotencyKey: KEY }),
    ).resolves.toEqual(ORDER);
    expect(seen.map((entry) => entry.headers['idempotency-key'])).toEqual([KEY, KEY, KEY]);
  });

  it('a change without an idempotency key is never sent again', async () => {
    const { api, seen, waits } = await setUp(() => busy);

    await api.cancelOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(seen).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it('a 500, a 429 and a 409 are not tried again', async () => {
    for (const reply of [
      { status: 500, json: errorBody('INTERNAL', 'Something went wrong.') },
      {
        status: 429,
        json: errorBody('RATE_LIMITED', 'Too many.'),
        headers: { 'retry-after': '3' },
      },
      { status: 409, json: errorBody('CONFLICT', 'Changed.') },
    ]) {
      const { api, seen } = await setUp(() => reply);
      await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
      expect(seen).toHaveLength(1);
      await server?.close();
    }
  });

  it("the server's Retry-After is waited for, in seconds or as a date", async () => {
    const seconds = await setUp((_seen, all) =>
      all.length === 1 ? { ...busy, headers: { 'retry-after': '2' } } : { json: ORDER },
    );
    await seconds.api.getOrder({ params: { orderId: 'o1' } });
    expect(seconds.waits).toEqual([2000]);
    await server?.close();

    // A date is the server's: read on the server's time (D-507), here a device 40 minutes ahead.
    const clock = createFakeClock(new Date('2026-12-01T10:40:00Z'));
    const date = await setUp(
      (_seen, all) =>
        all.length === 1
          ? {
              ...busy,
              headers: {
                date: 'Tue, 01 Dec 2026 10:00:00 GMT',
                'retry-after': 'Tue, 01 Dec 2026 10:00:04 GMT',
              },
            }
          : { json: ORDER },
      { clock },
    );
    await date.api.getOrder({ params: { orderId: 'o1' } });
    expect(date.waits).toEqual([4000]);
  });

  it('a Retry-After longer than 10 s is not waited for: the error comes at once', async () => {
    const { api, seen, waits } = await setUp(() => ({
      ...busy,
      headers: { 'retry-after': '11' },
    }));

    const error = await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(error).toMatchObject({ status: 503, retryAfterSeconds: 11 });
    expect(seen).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it('a GET is tried again when the connection drops, and then fails as NETWORK_ERROR', async () => {
    const { api, seen } = await setUp(() => ({ hangUp: true }));

    const error = await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    expect(seen).toHaveLength(3);
  });

  it('RT-47: a call that takes too long is stopped as TIMEOUT, and a GET is tried again', async () => {
    const { api, seen } = await setUp(() => ({ json: ORDER, delayMs: 400 }), { timeoutMs: 50 });

    const error = await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(error).toMatchObject({ status: 0, code: 'TIMEOUT' });
    expect(seen).toHaveLength(3);
  });

  it("a call's own timeout wins over the client's", async () => {
    const { api } = await setUp(() => ({ json: ORDER, delayMs: 100 }), { timeoutMs: 20 });

    await expect(api.getOrder({ params: { orderId: 'o1' } }, { timeoutMs: 2000 })).resolves.toEqual(
      ORDER,
    );
  });

  it('a stopped call is ABORTED and never tried again', async () => {
    const { api, seen } = await setUp(() => ({ json: ORDER, delayMs: 300 }));
    const controller = new AbortController();

    const call = api.getOrder({ params: { orderId: 'o1' } }, { signal: controller.signal });
    setTimeout(() => {
      controller.abort();
    }, 30);
    await expect(call).rejects.toMatchObject({ status: 0, code: 'ABORTED' });
    expect(seen).toHaveLength(1);
  });

  it('a call stopped while it waits for the next try is ABORTED', async () => {
    const controller = new AbortController();
    const { api, seen } = await setUp(() => busy, {
      sleep: (ms, signal) => {
        controller.abort();
        return sleep(ms, signal);
      },
    });

    await expect(
      api.getOrder({ params: { orderId: 'o1' } }, { signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'ABORTED' });
    expect(seen).toHaveLength(1);
  });
});

describe('the answers (RT-47, CR-2)', () => {
  it('an edge or proxy page without JSON never reaches the screen as text', async () => {
    const { api } = await setUp(() => ({ status: 502, text: '<html>Bad gateway</html>' }));

    const error = (await api.getOrder({ params: { orderId: 'o1' } }).catch(failure)) as ApiError;
    expect(error).toMatchObject({ status: 502, code: 'INTERNAL', requestId: undefined });
    expect(error.message).not.toContain('html');
  });

  it('a body that says JSON but is not, is no body', async () => {
    const { api } = await setUp(() => ({
      status: 500,
      text: '{"error":',
      headers: { 'content-type': 'application/json' },
    }));

    await expect(api.getOrder({ params: { orderId: 'o1' } })).rejects.toMatchObject({
      code: 'INTERNAL',
    });
  });

  it("an error answer keeps the server's code, message, request id and Retry-After", async () => {
    const { api } = await setUp(() => ({
      status: 429,
      json: errorBody('RATE_LIMITED', 'Too many requests.'),
      headers: { 'retry-after': '30' },
    }));

    await expect(api.getOrder({ params: { orderId: 'o1' } })).rejects.toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Too many requests.',
      requestId: 'req_rate_limited',
      retryAfterSeconds: 30,
    });
  });

  it('a success that is not what the contract says is refused', async () => {
    const { api } = await setUp(() => ({ json: { orderId: 'o1' } }));

    await expect(api.getOrder({ params: { orderId: 'o1' } })).rejects.toThrow('status');
  });

  it('a path never goes to another host, even a full URL', async () => {
    server = await startServer(() => ({ json: ORDER }));
    const transport = createAxiosTransport({
      app: 'customer',
      appVersion: '1.4.0',
      baseUrl: server.url,
      timeoutMs: 1000,
      refreshRoute: undefined,
      onSessionEnd: () => undefined,
      onAppOutdated: () => undefined,
      onServerAsleep: () => undefined,
      clock: createServerClock(createFakeClock(new Date('2026-12-01T10:00:00Z'))),
      sleep: () => Promise.resolve(),
      random: () => 0.5,
    });

    const answer = await transport(
      { method: 'GET', url: 'http://evil.example/steal', headers: {} },
      { route: ROUTES.getOrder },
    );
    expect(answer.status).toBe(200);
    expect(server.seen[0]?.url).toBe('/http://evil.example/steal');
  });
});

describe('the session (SR-028, SR-095)', () => {
  const unauthenticated = {
    status: 401,
    json: errorBody('UNAUTHENTICATED', 'Sign in to continue.'),
  };

  it('a 401 refreshes the session once, in the background, and sends the same request again', async () => {
    let refreshed = false;
    const onSessionEnd = vi.fn();
    const { api, seen } = await setUp(
      (entry) => {
        if (entry.url === refreshSession.path) {
          refreshed = true;
          return { status: 204 };
        }
        return refreshed ? { status: 201, json: ORDER } : unauthenticated;
      },
      { refreshRoute: refreshSession, onSessionEnd },
    );

    await expect(
      api.placeOrder({ body: { addressId: 'a1' } }, { idempotencyKey: KEY }),
    ).resolves.toEqual(ORDER);
    expect(seen.map((entry) => entry.url)).toEqual([
      '/api/v1/commerce/orders',
      refreshSession.path,
      '/api/v1/commerce/orders',
    ]);
    expect(seen[1]?.headers['x-activity']).toBe('background');
    expect(seen[2]?.headers['idempotency-key']).toBe(KEY);
    expect(onSessionEnd).not.toHaveBeenCalled();
  });

  it('five calls that get a 401 together wait for one refresh', async () => {
    let refreshed = false;
    const { api, seen } = await setUp(
      (entry) => {
        if (entry.url === refreshSession.path) {
          refreshed = true;
          return { status: 204, delayMs: 50 };
        }
        return refreshed ? { json: ORDER } : unauthenticated;
      },
      { refreshRoute: refreshSession },
    );

    const calls = Array.from({ length: 5 }, () => api.getOrder({ params: { orderId: 'o1' } }));
    await expect(Promise.all(calls)).resolves.toEqual(Array.from({ length: 5 }, () => ORDER));
    expect(seen.filter((entry) => entry.url === refreshSession.path)).toHaveLength(1);
  });

  it('a refused refresh ends the session once, and the calls fail as 401', async () => {
    const onSessionEnd = vi.fn();
    const { api } = await setUp(() => unauthenticated, {
      refreshRoute: refreshSession,
      onSessionEnd,
    });

    const calls = Array.from({ length: 3 }, () =>
      api.getOrder({ params: { orderId: 'o1' } }).catch(failure),
    );
    const errors = await Promise.all(calls);
    expect(errors.every((error) => (error as ApiError).status === 401)).toBe(true);
    expect(onSessionEnd).toHaveBeenCalledTimes(1);
    expect(onSessionEnd).toHaveBeenCalledWith('UNAUTHENTICATED');
  });

  it("D-535: the end of the session is told with the refused refresh's code, or none", async () => {
    const elsewhere = {
      status: 401,
      json: errorBody('IDENTITY_SIGNED_OUT_ELSEWHERE', 'You were signed out from another device.'),
    };
    for (const [refusal, args] of [
      [elsewhere, ['IDENTITY_SIGNED_OUT_ELSEWHERE']],
      // A refusal that is not the API's own shape says nothing of why.
      [{ status: 403, json: { message: 'No.' } }, [undefined]],
      [{ status: 401 }, [undefined]],
    ] as const) {
      const onSessionEnd = vi.fn();
      const { api } = await setUp(
        (entry) => (entry.url === refreshSession.path ? refusal : unauthenticated),
        { refreshRoute: refreshSession, onSessionEnd },
      );
      await expect(api.getOrder({ params: { orderId: 'o1' } })).rejects.toMatchObject({
        status: 401,
      });
      expect(onSessionEnd.mock.calls).toEqual([args]);
    }
  });

  // The 401s of o2 and o3 come only after the refresh that o1's 401 started has ended (CI saw it).
  const lateUnauthenticated = (refreshed: () => boolean, renewed: Reply) => (entry: Seen) => {
    if (refreshed()) return renewed;
    return entry.url.endsWith('/o1') ? unauthenticated : { ...unauthenticated, delayMs: 150 };
  };

  it('a 401 that comes after the refresh ended takes that refresh, and starts no other', async () => {
    let refreshed = false;
    const late = lateUnauthenticated(() => refreshed, { json: ORDER });
    const { api, seen } = await setUp(
      (entry) => {
        if (entry.url !== refreshSession.path) return late(entry);
        refreshed = true;
        return { status: 204 };
      },
      { refreshRoute: refreshSession },
    );

    const calls = ['o1', 'o2', 'o3'].map((orderId) => api.getOrder({ params: { orderId } }));
    await expect(Promise.all(calls)).resolves.toEqual([ORDER, ORDER, ORDER]);
    expect(seen.filter((entry) => entry.url === refreshSession.path)).toHaveLength(1);
  });

  it('a 401 that comes after a refused refresh fails quietly: the session ended once', async () => {
    const onSessionEnd = vi.fn();
    const late = lateUnauthenticated(() => false, unauthenticated);
    const { api, seen } = await setUp(
      (entry) => (entry.url === refreshSession.path ? unauthenticated : late(entry)),
      { refreshRoute: refreshSession, onSessionEnd },
    );

    const calls = ['o1', 'o2', 'o3'].map((orderId) =>
      api.getOrder({ params: { orderId } }).catch(failure),
    );
    const errors = await Promise.all(calls);
    expect(errors.map((error) => (error as ApiError).status)).toEqual([401, 401, 401]);
    expect(onSessionEnd).toHaveBeenCalledTimes(1);
    expect(seen.filter((entry) => entry.url === refreshSession.path)).toHaveLength(1);
  });

  it('calls sent again together after a good refresh end the session once on their 401', async () => {
    const onSessionEnd = vi.fn();
    const { api } = await setUp(
      (entry) => (entry.url === refreshSession.path ? { status: 204 } : unauthenticated),
      { refreshRoute: refreshSession, onSessionEnd },
    );

    const calls = Array.from({ length: 3 }, () =>
      api.getOrder({ params: { orderId: 'o1' } }).catch(failure),
    );
    await Promise.all(calls);
    expect(onSessionEnd).toHaveBeenCalledTimes(1);
  });

  it('a 401 again after a good refresh ends the session', async () => {
    const onSessionEnd = vi.fn();
    const { api } = await setUp(
      (entry) => (entry.url === refreshSession.path ? { status: 204 } : unauthenticated),
      { refreshRoute: refreshSession, onSessionEnd },
    );

    await expect(api.getOrder({ params: { orderId: 'o1' } })).rejects.toMatchObject({
      status: 401,
    });
    expect(onSessionEnd).toHaveBeenCalledTimes(1);
  });

  it('a refresh with no answer keeps the session, and the call fails as NETWORK_ERROR', async () => {
    const onSessionEnd = vi.fn();
    const { api } = await setUp(
      (entry) => (entry.url === refreshSession.path ? { hangUp: true } : unauthenticated),
      { refreshRoute: refreshSession, onSessionEnd },
    );

    await expect(api.getOrder({ params: { orderId: 'o1' } })).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
    expect(onSessionEnd).not.toHaveBeenCalled();
  });

  it('a busy refresh keeps the session, and the call fails as the busy answer', async () => {
    const onSessionEnd = vi.fn();
    const { api } = await setUp(
      (entry) =>
        entry.url === refreshSession.path
          ? { status: 503, json: errorBody('SERVICE_UNAVAILABLE', 'Busy.') }
          : unauthenticated,
      { refreshRoute: refreshSession, onSessionEnd },
    );

    await expect(api.getOrder({ params: { orderId: 'o1' } })).rejects.toMatchObject({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
    });
    expect(onSessionEnd).not.toHaveBeenCalled();
  });

  it('without a refresh route, a 401 ends the session', async () => {
    const onSessionEnd = vi.fn();
    const { api } = await setUp(() => unauthenticated, { onSessionEnd });

    await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(onSessionEnd).toHaveBeenCalledTimes(1);
  });

  it('a public route and the refresh route never start a refresh', async () => {
    const onSessionEnd = vi.fn();
    const routes = { ...ROUTES, refreshSession } satisfies Record<string, AnyRoute>;
    server = await startServer(() => unauthenticated);
    const api = createApiClient({
      app: 'customer',
      appVersion: '1.4.0',
      routes,
      baseUrl: server.url,
      refreshRoute: refreshSession,
      onSessionEnd,
    });

    await api.catalogHome().catch(failure);
    await api.refreshSession().catch(failure);
    expect(server.seen).toHaveLength(2);
    expect(onSessionEnd).not.toHaveBeenCalled();
  });
});

describe('a fault of the code', () => {
  it('is not taken for "no answer": it goes on as it is, and is not tried again', async () => {
    server = await startServer(() => ({ json: ORDER }));
    const transport = createAxiosTransport({
      app: 'customer',
      appVersion: '1.4.0',
      baseUrl: server.url,
      timeoutMs: 1000,
      refreshRoute: undefined,
      onSessionEnd: () => undefined,
      onAppOutdated: () => undefined,
      onServerAsleep: () => undefined,
      clock: createServerClock({
        now: () => {
          throw new TypeError('The clock is broken.');
        },
      }),
      sleep: () => Promise.resolve(),
      random: () => 0.5,
    });

    const error = await transport(
      { method: 'GET', url: '/api/v1/commerce/orders/o1', headers: {} },
      { route: ROUTES.getOrder },
    ).catch(failure);
    expect(error).not.toBeInstanceOf(ApiError);
    expect(error).toEqual(new TypeError('The clock is broken.'));
    expect(server.seen).toHaveLength(1);
  });

  it('a client without its callbacks still ends a session and meets an old app quietly', async () => {
    server = await startServer((entry) =>
      entry.url.endsWith('/o1')
        ? { status: 401, json: errorBody('UNAUTHENTICATED', 'Sign in.') }
        : { status: 426, json: errorBody('APP_VERSION_TOO_OLD', 'Update.') },
    );
    const api = createApiClient({
      app: 'customer',
      appVersion: '1.4.0',
      routes: ROUTES,
      baseUrl: server.url,
    });

    await expect(api.getOrder({ params: { orderId: 'o1' } })).rejects.toMatchObject({
      status: 401,
    });
    await expect(api.getOrder({ params: { orderId: 'o2' } })).rejects.toMatchObject({
      status: 426,
    });
  });
});

describe('a sleeping server (D-349 rule 5)', () => {
  // 502 and 504 are the rewrite's; 503 and 429 come from the host's edge while the server sleeps.
  it.each([502, 504, 503, 429])('a %i without JSON tells the app every time', async (status) => {
    const onServerAsleep = vi.fn();
    const { api } = await setUp(() => ({ status, text: '<html>Not the server</html>' }), {
      onServerAsleep,
    });

    await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(onServerAsleep).toHaveBeenCalledTimes(2);
  });

  it.each([
    [502, 'INTERNAL'],
    [504, 'INTERNAL'],
    [503, 'SERVICE_UNAVAILABLE'],
    [503, 'CHECKOUT_PAUSED'],
    [429, 'RATE_LIMITED'],
  ])("a %i with the API's own JSON is the server's answer, not sleep", async (status, code) => {
    const onServerAsleep = vi.fn();
    const { api } = await setUp(() => ({ status, json: errorBody(code, 'Not now.') }), {
      onServerAsleep,
    });

    await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(onServerAsleep).not.toHaveBeenCalled();
  });

  it('another answer without JSON is no sleep', async () => {
    const onServerAsleep = vi.fn();
    const { api } = await setUp(() => ({ status: 500, text: '<html>Broken</html>' }), {
      onServerAsleep,
    });

    await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    expect(onServerAsleep).not.toHaveBeenCalled();
  });
});

describe('an old app (§5 rule 5)', () => {
  it('a 426 tells the app once, and the call fails as APP_VERSION_TOO_OLD', async () => {
    const onAppOutdated = vi.fn();
    const { api } = await setUp(
      () => ({ status: 426, json: errorBody('APP_VERSION_TOO_OLD', 'Update the app.') }),
      { onAppOutdated },
    );

    await api.getOrder({ params: { orderId: 'o1' } }).catch(failure);
    await expect(api.getOrder({ params: { orderId: 'o1' } })).rejects.toMatchObject({
      status: 426,
      code: 'APP_VERSION_TOO_OLD',
    });
    expect(onAppOutdated).toHaveBeenCalledTimes(1);
  });
});
