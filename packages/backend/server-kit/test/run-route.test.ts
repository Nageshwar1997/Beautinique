import { createFakeClock } from '@beautinique/shared-clock';
import { defineRoute } from '@beautinique/shared-contracts';
import { describe, expect, it, vi } from 'vitest';
import { number, undefined as nothing } from 'zod';

import type { Actor } from '../src/actor.ts';
import {
  AppError,
  forbidden,
  notFound,
  serviceUnavailable,
  unauthenticated,
  validationFailed,
} from '../src/errors.ts';
import {
  createMemoryIdempotencyStore,
  IDEMPOTENCY_TTL_MS,
  type IdempotencyStore,
} from '../src/idempotency.ts';
import {
  createRouteRunner,
  DENIED_REPORT_TIMEOUT_MS,
  type RouteDeps,
  type RouteRequest,
} from '../src/run-route.ts';
import {
  actorOf,
  closeOrder,
  getOrder,
  grant,
  homePage,
  hubSwitch,
  listOrders,
  NOW,
  orderPlace,
  orderRead,
  placeOrder,
  signUp,
  switchHub,
} from './utils/fixtures.ts';
import { createWaits } from './utils/wait.ts';

// Every wait of this file: at most WAIT_MS, and none once one has run out.
const { within } = createWaits();

const customer = actorOf([grant(orderRead), grant(orderPlace)]);

function setup(overrides: Partial<RouteDeps> = {}) {
  const clock = createFakeClock(NOW);
  const logger = { error: vi.fn() };
  const idempotency = createMemoryIdempotencyStore();
  return { clock, logger, idempotency, deps: { clock, logger, idempotency, ...overrides } };
}

const request = (extra: Partial<RouteRequest> = {}): RouteRequest => ({
  params: {},
  query: {},
  body: undefined,
  headers: {},
  requestId: 'req-1',
  actor: customer,
  ...extra,
});

// `null` is no Idempotency-Key header at all.
const place = (body: unknown, key: string | null = 'key-00001', actor: Actor = customer) =>
  request({
    body,
    actor,
    headers: key === null ? {} : { 'idempotency-key': key },
  });

const order = { addressId: 'a1', quantity: 2 };

describe('createRouteRunner: who may call (SR-032, SR-035)', () => {
  it('SR-032: a route that is not public is 401 without an actor', async () => {
    const { deps } = setup();
    const run = createRouteRunner(listOrders, () => Promise.resolve({ items: [] }), deps);

    const answer = await run(request({ actor: undefined }));

    expect(answer.status).toBe(401);
    expect(answer.body).toMatchObject({ error: { code: 'UNAUTHENTICATED', requestId: 'req-1' } });
  });

  it('SR-035: the token of another app is 403, even with the permission', async () => {
    const { deps } = setup();
    const run = createRouteRunner(listOrders, () => Promise.resolve({ items: [] }), deps);

    const answer = await run(request({ actor: { ...customer, app: 'seller' } }));

    expect(answer.status).toBe(403);
    expect(answer.body).toMatchObject({ error: { code: 'FORBIDDEN' } });
  });

  it('SR-032: no grant of the permission is 403', async () => {
    const { deps } = setup();
    const run = createRouteRunner(listOrders, () => Promise.resolve({ items: [] }), deps);

    expect((await run(request({ actor: actorOf([grant(orderPlace)]) }))).status).toBe(403);
  });

  it('D-185: a step-up route is 403 STEP_UP_REQUIRED until the code is fresh', async () => {
    const { deps, clock } = setup();
    const handler = vi.fn().mockResolvedValue(undefined);
    const run = createRouteRunner(switchHub, handler, deps);
    const staff = (stepUpUntil?: number): Actor =>
      actorOf([grant(hubSwitch, { type: 'hub', id: 'hub-1' })], {
        app: 'logistics-ops',
        authenticator: true,
        ...(stepUpUntil === undefined ? {} : { stepUpUntil }),
      });
    const call = (actor: Actor) => run(request({ params: { hubId: 'hub-1' }, actor }));

    const asked = await call(staff());
    expect(asked.status).toBe(403);
    expect(asked.body).toMatchObject({ error: { code: 'STEP_UP_REQUIRED' } });
    expect(handler).not.toHaveBeenCalled();

    expect((await call(staff(clock.now().getTime() + 1000))).status).toBe(204);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('SR-033: ctx.authorize is 404 for a thing outside the scope, the same as one that is not there', async () => {
    const { deps } = setup();
    const run = createRouteRunner(
      getOrder,
      (ctx) => {
        ctx.authorize({ ownerId: ctx.params.orderId === 'mine' ? 'acc-1' : 'acc-2' });
        return Promise.resolve({ orderId: ctx.params.orderId, status: 'open' });
      },
      deps,
    );

    expect((await run(request({ params: { orderId: 'mine' } }))).status).toBe(200);
    const other = await run(request({ params: { orderId: 'theirs' } }));
    expect(other.status).toBe(404);
    expect(other.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });

  it('SR-033: the handler is given the scopes of the actor, to filter by', async () => {
    const { deps } = setup();
    const seen: unknown[] = [];
    const run = createRouteRunner(
      listOrders,
      (ctx) => {
        seen.push(ctx.scopes, ctx.actor?.accountId, ctx.requestId);
        return Promise.resolve({ items: [] });
      },
      deps,
    );

    await run(request());
    expect(seen).toEqual([[{ type: 'self' }], 'acc-1', 'req-1']);
  });

  it("D-486: the handler is given the client's address and browser, or null without them", async () => {
    const { deps } = setup();
    const seen: unknown[] = [];
    const run = createRouteRunner(
      listOrders,
      (ctx) => {
        seen.push([ctx.ip, ctx.userAgent]);
        return Promise.resolve({ items: [] });
      },
      deps,
    );

    await run(
      request({
        headers: { 'x-beautinique-client-ip': '203.0.113.7', 'user-agent': 'Mozilla/5.0' },
      }),
    );
    await run(request());
    expect(seen).toEqual([
      ['203.0.113.7', 'Mozilla/5.0'],
      [null, null],
    ]);
  });

  it('SR-035: the handler is given the app of the request, only when it is one of the list', async () => {
    const { deps } = setup();
    const seen: unknown[] = [];
    const run = createRouteRunner(
      listOrders,
      (ctx) => {
        seen.push(ctx.app);
        return Promise.resolve({ items: [] });
      },
      deps,
    );

    await run(request({ headers: { 'x-beautinique-app': 'customer' } }));
    await run(request({ headers: { 'x-beautinique-app': 'nobody' } }));
    await run(request());
    expect(seen).toEqual(['customer', null, null]);
  });

  it('SR-032: a public route needs no actor, and has nothing to authorize', async () => {
    const { deps, logger } = setup();
    const scopes: unknown[] = [];
    const run = createRouteRunner(
      homePage,
      (ctx) => {
        scopes.push(ctx.scopes);
        return Promise.resolve({ banners: ['a'] });
      },
      deps,
    );
    expect((await run(request({ actor: undefined }))).body).toEqual({ banners: ['a'] });
    expect(scopes).toEqual([[]]);

    const careless = createRouteRunner(
      homePage,
      (ctx) => {
        ctx.authorize({});
        return Promise.resolve({ banners: [] });
      },
      deps,
    );
    expect((await careless(request({ actor: undefined }))).status).toBe(500);
    expect(logger.error).toHaveBeenCalledTimes(1);
    // The log says which route was careless, so the mistake is found in the logs.
    expect(logger.error.mock.calls[0]).toEqual([
      {
        err: new TypeError(`The route ${homePage.id} is public, so it has nothing to authorize.`),
        routeId: homePage.id,
        requestId: 'req-1',
      },
      'A route failed.',
    ]);
  });

  it('D-492: the handler is given the request’s signal, and one that never aborts without it', async () => {
    const { deps } = setup();
    const seen: AbortSignal[] = [];
    const run = createRouteRunner(
      homePage,
      (ctx) => {
        seen.push(ctx.signal);
        return Promise.resolve({ banners: [] });
      },
      deps,
    );
    const gone = new AbortController();
    gone.abort();
    await run(request({ actor: undefined, signal: gone.signal }));
    await run(request({ actor: undefined }));
    expect(seen[0]).toBe(gone.signal);
    expect(seen[1]?.aborted).toBe(false);
    expect(seen[1]).not.toBe(gone.signal);
  });
});

describe('createRouteRunner: cookies (SR-027, D-489)', () => {
  const session = {
    name: '__Host-bq_access',
    value: 'abc',
    path: '/',
    maxAgeSeconds: 600,
    sameSite: 'Lax',
  } as const;

  it("SR-027: the handler is given the request's cookies, and none without the header", async () => {
    const { deps } = setup();
    const seen: unknown[] = [];
    const run = createRouteRunner(
      homePage,
      (ctx) => {
        seen.push(ctx.cookies);
        return Promise.resolve({ banners: [] });
      },
      deps,
    );
    await run(request({ actor: undefined, headers: { cookie: 'a=1; __Host-bq_device=d.2' } }));
    await run(request({ actor: undefined }));
    expect(seen).toEqual([{ a: '1', '__Host-bq_device': 'd.2' }, {}]);
  });

  it('SR-027: the cookies a handler sets go out with its answer, in order, and none without them', async () => {
    const { deps } = setup();
    const run = createRouteRunner(
      homePage,
      (ctx) => {
        ctx.setCookie(session);
        ctx.setCookie({
          ...session,
          name: '__Secure-bq_refresh',
          path: '/api',
          sameSite: 'Strict',
        });
        return Promise.resolve({ banners: [] });
      },
      deps,
    );
    const answer = await run(request({ actor: undefined, requestId: 'req-c1' }));
    expect(answer.headers).toEqual({
      'x-request-id': 'req-c1',
      'cache-control': 'private, no-store',
      'set-cookie': [
        '__Host-bq_access=abc; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax',
        '__Secure-bq_refresh=abc; Path=/api; Max-Age=600; HttpOnly; Secure; SameSite=Strict',
      ],
    });
    const plain = createRouteRunner(homePage, () => Promise.resolve({ banners: [] }), deps);
    expect((await plain(request({ actor: undefined, requestId: 'req-c2' }))).headers).toEqual({
      'x-request-id': 'req-c2',
      'cache-control': 'public, max-age=60',
    });
  });

  it('SR-027: an answer with a cookie is never kept by a shared cache, though its route is cached', async () => {
    const { deps } = setup();
    const run = createRouteRunner(
      homePage,
      (ctx) => {
        ctx.setCookie(session);
        return Promise.resolve({ banners: [] });
      },
      deps,
    );
    const answer = await run(request({ actor: undefined }));
    expect([answer.status, answer.headers['cache-control']]).toEqual([200, 'private, no-store']);
  });

  it('D-489: a cookie set before an error goes out with the error, so a 401 clears a session', async () => {
    const { deps } = setup();
    const run = createRouteRunner(
      homePage,
      (ctx) => {
        ctx.setCookie({ ...session, value: '', maxAgeSeconds: 0 });
        throw unauthenticated();
      },
      deps,
    );
    const answer = await run(request({ actor: undefined }));
    expect(answer.status).toBe(401);
    expect(answer.headers['set-cookie']).toEqual([
      '__Host-bq_access=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
    ]);
  });

  it('SR-027: a cookie outside the rules is a 500 that sends no cookie', async () => {
    const { deps, logger } = setup();
    const run = createRouteRunner(
      homePage,
      (ctx) => {
        ctx.setCookie({ ...session, name: 'session' });
        return Promise.resolve({ banners: [] });
      },
      deps,
    );
    const answer = await run(request({ actor: undefined }));
    expect(answer.status).toBe(500);
    expect(answer.headers).not.toHaveProperty('set-cookie');
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});

describe('createRouteRunner: what comes in (SR-036, SR-007)', () => {
  it('SR-036: the query is read from its text into the types of the contract', async () => {
    const { deps } = setup();
    const seen: unknown[] = [];
    const run = createRouteRunner(
      listOrders,
      (ctx) => {
        seen.push(ctx.query);
        return Promise.resolve({ items: [] });
      },
      deps,
    );

    await run(
      request({
        query: { limit: '20', open: 'false', since: '2026-11-26T00:00:00.000Z', ids: ['1', '2'] },
      }),
    );
    expect(seen).toEqual([
      { limit: 20, open: false, since: new Date('2026-11-26T00:00:00.000Z'), ids: [1, 2] },
    ]);
  });

  it('SR-036: a field that is not named, or does not fit, is 400 with the place of each, all in one answer', async () => {
    const { deps } = setup();
    const handler = vi.fn();
    const run = createRouteRunner(placeOrder, handler, deps);

    const answer = await run(place({ addressId: 'a1', quantity: 'many', role: 'admin' }));

    expect(answer.status).toBe(400);
    expect(answer.body).toMatchObject({
      error: { code: 'VALIDATION_FAILED', requestId: 'req-1' },
    });
    const { issues } = (answer.body as { error: { details: { issues: unknown[] } } }).error.details;
    expect(issues.length).toBeGreaterThan(0);
    expect(handler).not.toHaveBeenCalled();
    expect(JSON.stringify(answer.body)).not.toContain('many');
  });

  it('SR-036: the path, the query and the body are all checked, and their issues come together', async () => {
    const { deps } = setup();
    const run = createRouteRunner(listOrders, vi.fn(), deps);

    const answer = await run(request({ query: { limit: 'x', nope: '1' } }));
    const { issues } = (answer.body as { error: { details: { issues: { path: string }[] } } }).error
      .details;

    expect(answer.status).toBe(400);
    expect(issues.map((issue) => issue.path)).toEqual(['query.limit', 'query']);
    const limit = await run(request({ query: { limit: 'x' } }));
    expect(limit.body).toMatchObject({
      error: { details: { issues: [{ path: 'query.limit', message: 'limit must be a number.' }] } },
    });
  });

  it('SR-007: an answer about a refused request is as long as its first issues, not as the request', async () => {
    const { deps } = setup();
    const run = createRouteRunner(listOrders, vi.fn(), deps);

    // 100 items, 5 times the issues of an answer: the big input is decode's own test (CR-40). Each
    // item is a step of the code that reads the list, and Stryker ends a mutant whose steps run past
    // 100 times those of the plain run (its hit limit) as a timeout, even when a test caught it.
    const answer = await run(request({ query: { ids: Array.from({ length: 100 }, () => 'x') } }));
    const { issues } = (answer.body as { error: { details: { issues: unknown[] } } }).error.details;

    expect(issues).toHaveLength(20);
  });
});

describe('createRouteRunner: what goes out (SR-036, SR-077)', () => {
  it('SR-036: a field that the contract does not name never leaves, and the answer is a 500', async () => {
    const { deps, logger } = setup();
    const run = createRouteRunner(
      getOrder,
      (ctx) =>
        Promise.resolve({
          orderId: ctx.params.orderId,
          status: 'open',
          customerPhone: '+919876543210',
        } as never),
      deps,
    );

    const answer = await run(request({ params: { orderId: 'o1' } }));

    expect(answer.status).toBe(500);
    expect(JSON.stringify(answer.body)).not.toContain('9876543210');
    expect(answer.body).toMatchObject({
      error: { code: 'INTERNAL', message: 'Something went wrong.' },
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('9876543210');
  });

  it('SR-036: the answer is what the schema read, with the status of the contract and the request id', async () => {
    const { deps } = setup();
    const run = createRouteRunner(
      getOrder,
      (ctx) => Promise.resolve({ orderId: ctx.params.orderId, status: 'open' }),
      deps,
    );

    const answer = await run(request({ params: { orderId: 'o1' }, requestId: 'req-77' }));

    expect(answer).toEqual({
      status: 200,
      headers: { 'x-request-id': 'req-77', 'cache-control': 'private, no-store' },
      body: { orderId: 'o1', status: 'open' },
    });
  });

  it('SR-004: only a public route with a cache is cached, and an error is never cached', async () => {
    const { deps } = setup();
    let fail = false;
    const run = createRouteRunner(
      homePage,
      () => (fail ? Promise.reject(notFound()) : Promise.resolve({ banners: [] })),
      deps,
    );

    expect((await run(request({ actor: undefined }))).headers['cache-control']).toBe(
      'public, max-age=60',
    );
    fail = true;
    expect((await run(request({ actor: undefined }))).headers['cache-control']).toBe(
      'private, no-store',
    );
  });

  it('CR-18: a 204 has no body', async () => {
    const { deps } = setup();
    const run = createRouteRunner(closeOrder, () => Promise.resolve(), deps);

    const answer = await run(request({ params: { orderId: 'o1' } }));

    expect(answer.status).toBe(204);
    expect(answer.body).toBeUndefined();
  });
});

describe('createRouteRunner: errors (docs/ARCHITECTURE.md §5 rules 8 and 9)', () => {
  // Built in each test that uses them, not while the file is collected: a change that makes the
  // building throw then fails that test (docs/LESSONS.md §6).
  const fixtures = () => {
    const closed = new AppError({
      status: 422,
      code: 'COMMERCE_ORDER_CLOSED',
      message: 'The order is closed.',
    });
    return { closed };
  };

  it('CR-18: an error that the contract lists answers with its own status, code and message', async () => {
    const { closed } = fixtures();
    const { deps, logger } = setup();
    const run = createRouteRunner(getOrder, () => Promise.reject(closed), deps);

    const answer = await run(request({ params: { orderId: 'o1' } }));

    expect(answer.status).toBe(422);
    expect(answer.body).toEqual({
      error: {
        code: 'COMMERCE_ORDER_CLOSED',
        message: 'The order is closed.',
        details: null,
        requestId: 'req-1',
      },
    });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('CR-18: a common error may always be thrown', async () => {
    const { deps } = setup();
    const run = createRouteRunner(getOrder, () => Promise.reject(notFound()), deps);

    expect((await run(request({ params: { orderId: 'o1' } }))).status).toBe(404);
  });

  it('CR-18: an error that the contract does not list, or lists with another status, is a 500', async () => {
    const { deps, logger } = setup();
    const unlisted = new AppError({
      status: 409,
      code: 'COMMERCE_STOCK_UNAVAILABLE',
      message: 'No stock.',
    });
    const wrongStatus = new AppError({
      status: 409,
      code: 'COMMERCE_ORDER_CLOSED',
      message: 'Closed.',
    });

    for (const error of [unlisted, wrongStatus]) {
      const run = createRouteRunner(getOrder, () => Promise.reject(error), deps);
      const answer = await run(request({ params: { orderId: 'o1' } }));
      expect(answer.status).toBe(500);
      expect(answer.body).toMatchObject({ error: { code: 'INTERNAL' } });
    }
    expect(logger.error).toHaveBeenCalledTimes(2);
  });

  it('SR-077: what is not an AppError is a 500 that says nothing of itself, and is logged with its request', async () => {
    const { deps, logger } = setup();
    const boom = new Error('E11000 duplicate key { email: "a@b.in" } at db.users');
    const run = createRouteRunner(getOrder, () => Promise.reject(boom), deps);

    const answer = await run(request({ params: { orderId: 'o1' } }));

    expect(answer.status).toBe(500);
    expect(JSON.stringify(answer.body)).not.toContain('E11000');
    expect(JSON.stringify(answer.body)).not.toContain('a@b.in');
    expect(logger.error).toHaveBeenCalledWith(
      { err: boom, routeId: 'commerce.order.get', requestId: 'req-1' },
      'A route failed.',
    );
  });

  it('SR-077: a read of a database that does not answer is a 503 with Retry-After, and is logged', async () => {
    const { deps, logger } = setup();
    const away = Object.assign(new Error('connection 3 to 10.0.0.5:27017 timed out'), {
      name: 'MongoNetworkTimeoutError',
    });
    const run = createRouteRunner(getOrder, () => Promise.reject(away), deps);

    const answer = await run(request({ params: { orderId: 'o1' } }));

    expect(answer.status).toBe(503);
    expect(answer.headers).toMatchObject({
      'retry-after': '5',
      'cache-control': 'private, no-store',
    });
    expect(answer.body).toMatchObject({ error: { code: 'SERVICE_UNAVAILABLE' } });
    expect(JSON.stringify(answer.body)).not.toContain('27017');
    expect(logger.error).toHaveBeenCalledWith(
      { err: away, routeId: 'commerce.order.get', requestId: 'req-1' },
      'A route failed.',
    );
  });

  it('SR-008: a 503 or a 429 that the handler throws carries Retry-After', async () => {
    const { deps } = setup();
    const run = createRouteRunner(getOrder, () => Promise.reject(serviceUnavailable(9)), deps);

    const answer = await run(request({ params: { orderId: 'o1' } }));

    expect(answer.status).toBe(503);
    expect(answer.headers['retry-after']).toBe('9');
  });
});

describe('createRouteRunner: idempotency (AC-PLATFORM-8, SR-045)', () => {
  const placed = { orderId: 'o1', status: 'placed' };
  // Built in each test that uses them, not while the file is collected: a change that makes the
  // building throw then fails that test (docs/LESSONS.md §6).
  const fixtures = () => {
    const outOfStock = new AppError({
      status: 409,
      code: 'COMMERCE_STOCK_UNAVAILABLE',
      message: 'No stock.',
    });
    return { outOfStock };
  };

  it('AC-PLATFORM-8: a route that asks for a key and a caller refuses to boot without a store, or as a public route', () => {
    const { deps } = setup();

    expect(() =>
      createRouteRunner(placeOrder, vi.fn(), { ...deps, idempotency: undefined }),
    ).toThrow(
      'The route commerce.order.place asks for an idempotency key, so the kit needs an idempotency store.',
    );
    expect(() => createRouteRunner(signUp, vi.fn(), deps)).toThrow(
      'The route commerce.order.sign_up is public and asks for an idempotency key, which needs a caller.',
    );
  });

  it('AC-PLATFORM-8: no key, or a key that is not 8 to 128 safe characters, is 400, and the handler does not run', async () => {
    const { deps } = setup();
    const handler = vi.fn();
    const run = createRouteRunner(placeOrder, handler, deps);

    for (const key of [null, '', 'short', 'has space in it', 'x'.repeat(129), 'quote"quote']) {
      const answer = await run(place(order, key));
      expect(answer.status, String(key)).toBe(400);
      expect(answer.body).toMatchObject({
        error: { details: { issues: [{ path: 'headers.Idempotency-Key' }] } },
      });
    }
    expect(handler).not.toHaveBeenCalled();
    expect(
      (
        await createRouteRunner(
          placeOrder,
          () => Promise.resolve(placed),
          deps,
        )(place(order, 'a'.repeat(128)))
      ).status,
    ).toBe(201);
  });

  it('AC-PLATFORM-8: the same key and body gives the first answer, and the handler runs once', async () => {
    const { deps } = setup();
    const handler = vi.fn().mockResolvedValue(placed);
    const run = createRouteRunner(placeOrder, handler, deps);

    const first = await run(place(order));
    const second = await run(place({ quantity: 2, addressId: 'a1' }));

    expect(first.status).toBe(201);
    expect(second).toMatchObject({ status: 201, body: placed });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('AC-PLATFORM-8: another body with the same key is 422 and does not run', async () => {
    const { deps } = setup();
    const handler = vi.fn().mockResolvedValue(placed);
    const run = createRouteRunner(placeOrder, handler, deps);
    await run(place(order));

    const answer = await run(place({ addressId: 'a1', quantity: 3 }));

    expect(answer.status).toBe(422);
    expect(answer.body).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REUSED' } });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('AC-PLATFORM-8: the same key while the first still runs is 409, and after it ends, its answer', async () => {
    const { deps } = setup();
    let finish: (value: typeof placed) => void = () => undefined;
    const handler = vi.fn(() => new Promise<typeof placed>((resolve) => (finish = resolve)));
    const run = createRouteRunner(placeOrder, handler, deps);

    const first = run(place(order));
    await vi.waitFor(() => {
      expect(handler).toHaveBeenCalledTimes(1);
    });
    const during = await run(place(order));
    finish(placed);

    expect(during.status).toBe(409);
    expect(during.body).toMatchObject({ error: { code: 'IDEMPOTENCY_IN_PROGRESS' } });
    expect((await first).status).toBe(201);
    expect(await run(place(order))).toMatchObject({ status: 201, body: placed });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('AC-PLATFORM-8: a 4xx is remembered: the same request gets the same refusal, and does not run again', async () => {
    const { outOfStock } = fixtures();
    const { deps } = setup();
    const handler = vi.fn().mockRejectedValue(outOfStock);
    const run = createRouteRunner(placeOrder, handler, deps);

    const first = await run(place(order));
    const second = await run(place(order));

    expect(first.status).toBe(409);
    expect(second).toMatchObject({ status: 409, body: first.body });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('AC-PLATFORM-8: a 5xx is not remembered: the same key can try again', async () => {
    const { deps } = setup();
    const handler = vi
      .fn()
      .mockRejectedValueOnce(new Error('the database went away'))
      .mockResolvedValue(placed);
    const run = createRouteRunner(placeOrder, handler, deps);

    expect((await run(place(order))).status).toBe(500);
    expect((await run(place(order))).status).toBe(201);
    expect((await run(place(order))).status).toBe(201);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('AC-PLATFORM-8: a record is kept about 48 hours', async () => {
    const { deps, clock } = setup();
    const handler = vi.fn().mockResolvedValue(placed);
    const run = createRouteRunner(placeOrder, handler, deps);
    await run(place(order));

    clock.advance(IDEMPOTENCY_TTL_MS - 1);
    expect((await run(place({ ...order, quantity: 3 }))).status).toBe(422);
    clock.advance(1);
    expect((await run(place({ ...order, quantity: 3 }))).status).toBe(201);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('SR-045: the key is of the caller: another account with the same key is another request', async () => {
    const { deps } = setup();
    const handler = vi.fn().mockResolvedValue(placed);
    const run = createRouteRunner(placeOrder, handler, deps);
    const other = { ...customer, accountId: 'acc-2' };

    await run(place(order));
    const answer = await run(place(order, 'key-00001', other));

    expect(answer.status).toBe(201);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('SR-045: a request that is refused for who it is or what it holds does not use the key', async () => {
    const { deps, idempotency } = setup();
    const begin = vi.spyOn(idempotency, 'begin');
    const run = createRouteRunner(placeOrder, vi.fn().mockResolvedValue(placed), deps);

    expect((await run(place(order, 'key-00001', { ...customer, app: 'seller' }))).status).toBe(403);
    expect((await run({ ...place(order), actor: undefined })).status).toBe(401);
    expect((await run(place({ addressId: 'a1' }))).status).toBe(400);
    expect(begin).not.toHaveBeenCalled();
    // And the key still works for the right request.
    expect((await run(place(order))).status).toBe(201);
  });

  it('SR-045: when the store cannot say whether it has run, the request does not run: 503', async () => {
    const { deps, logger } = setup();
    const broken: IdempotencyStore = {
      begin: () => Promise.reject(new Error('mongo is out of reach')),
      complete: () => Promise.resolve(),
      release: () => Promise.resolve(),
    };
    const handler = vi.fn().mockResolvedValue(placed);
    const run = createRouteRunner(placeOrder, handler, { ...deps, idempotency: broken });

    const answer = await run(place(order));

    expect(answer.status).toBe(503);
    expect(answer.headers['retry-after']).toBe('5');
    expect(handler).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('SR-045: when the store cannot keep the answer, the answer is still sent', async () => {
    const { deps, logger } = setup();
    const memory = createMemoryIdempotencyStore();
    const failing: IdempotencyStore = {
      begin: (...args) => memory.begin(...args),
      complete: () => Promise.reject(new Error('mongo is out of reach')),
      release: () => Promise.reject(new Error('mongo is out of reach')),
    };
    const handler = vi.fn().mockResolvedValueOnce(placed).mockRejectedValueOnce(new Error('boom'));
    const run = createRouteRunner(placeOrder, handler, { ...deps, idempotency: failing });

    expect((await run(place(order, 'key-00001'))).status).toBe(201);
    expect((await run(place(order, 'key-00002'))).status).toBe(500);
    expect(logger.error).toHaveBeenCalledTimes(3);
  });
});

describe('createRouteRunner: the edges (RULES RT-22)', () => {
  it('SR-004: a 400 of a cached route is not cached either', async () => {
    const { deps } = setup();
    const run = createRouteRunner(
      homePage,
      () => Promise.reject(validationFailed([{ path: 'query.q', message: 'q is wrong.' }])),
      deps,
    );
    const answer = await run(request({ actor: undefined }));
    expect([answer.status, answer.headers['cache-control']]).toEqual([400, 'private, no-store']);
  });

  it('SR-077: an error that the contract does not list is logged with its code and status', async () => {
    const { deps, logger } = setup();
    const unlisted = new AppError({ status: 409, code: 'COMMERCE_NOT_LISTED', message: 'm' });
    const run = createRouteRunner(getOrder, () => Promise.reject(unlisted), deps);
    await run(request({ params: { orderId: 'acc-1-o1' } }));
    expect(logger.error).toHaveBeenCalledWith(
      {
        routeId: 'commerce.order.get',
        requestId: 'req-1',
        code: 'COMMERCE_NOT_LISTED',
        status: 409,
      },
      'A route answered with an error that its contract does not list.',
    );
  });

  it('SR-077: an answer the contract does not allow is logged by its first 20 places, never its values', async () => {
    const { deps, logger } = setup();
    const items = Array.from({ length: 25 }, (_, index) => index);
    const run = createRouteRunner(listOrders, () => Promise.resolve({ items } as never), deps);
    expect((await run(request())).status).toBe(500);
    expect(logger.error).toHaveBeenCalledWith(
      {
        routeId: 'commerce.order.list',
        requestId: 'req-1',
        issues: Array.from({ length: 20 }, (_, index) => `items.${String(index)}`),
      },
      'A route answered with something that its contract does not allow.',
    );
  });

  it('SR-036: a path part that does not fit is named under path', async () => {
    const { deps } = setup();
    const byNumber = defineRoute({
      ...getOrder,
      id: 'commerce.number.get',
      path: '/api/v1/commerce/numbers/:orderId',
      params: { orderId: number('orderId must be a number.') },
    } as never);
    const run = createRouteRunner(byNumber, () => Promise.resolve({}), deps);
    expect((await run(request({ params: { orderId: 'abc' } }))).body).toMatchObject({
      error: {
        details: { issues: [{ path: 'path.orderId', message: 'orderId must be a number.' }] },
      },
    });
  });

  it('SR-007: the issues of the path, the query and the key together are 20 at most', async () => {
    const { deps } = setup();
    const fields = Object.fromEntries(
      Array.from({ length: 20 }, (_, index) => [
        `f${String(index)}`,
        number(`f${String(index)} must be a number.`),
      ]),
    );
    const wide = defineRoute({
      id: 'commerce.order.wide',
      method: 'POST',
      path: '/api/v1/commerce/wide/:orderId',
      summary: 'Wide',
      apps: ['customer'],
      permission: orderPlace,
      rateLimit: 'write',
      idempotency: 'required',
      params: { orderId: number('orderId must be a number.') },
      query: fields,
      response: nothing('The answer has no body.'),
      status: 204,
    });
    const run = createRouteRunner(wide, () => Promise.resolve(), deps);
    const query = Object.fromEntries(Object.keys(fields).map((name) => [name, 'x']));
    const answer = await run(request({ params: { orderId: 'x' }, query }));
    const issues = (answer.body as { error: { details: { issues: unknown[] } } }).error.details
      .issues;
    expect([answer.status, issues.length]).toEqual([400, 20]);
  });

  it('AC-PLATFORM-8: a key that is missing says what a key is', async () => {
    const { deps } = setup();
    const run = createRouteRunner(
      placeOrder,
      () => Promise.resolve({ orderId: 'o1', status: 'placed' }),
      deps,
    );
    expect((await run(place(order, null))).body).toMatchObject({
      error: {
        details: {
          issues: [
            {
              path: 'headers.Idempotency-Key',
              message: 'The Idempotency-Key header is required: 8 to 128 letters, digits, - or _.',
            },
          ],
        },
      },
    });
  });

  it('AC-PLATFORM-8: a route that needs no key runs every time, even when a key is sent', async () => {
    const { deps } = setup();
    const handler = vi.fn().mockResolvedValue({ orderId: 'acc-1-o1', status: 'open' });
    const run = createRouteRunner(getOrder, handler, deps);
    const read = request({
      params: { orderId: 'acc-1-o1' },
      headers: { 'idempotency-key': 'key-00001' },
    });
    await run(read);
    await run(read);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('SR-077: a store that fails is logged with the route and the request', async () => {
    const broken: IdempotencyStore = {
      begin: () => Promise.reject(new Error('store down')),
      complete: () => Promise.reject(new Error('store down')),
      release: () => Promise.reject(new Error('store down')),
    };
    const { deps, logger } = setup({ idempotency: broken });
    const run = createRouteRunner(
      placeOrder,
      () => Promise.resolve({ orderId: 'o1', status: 'placed' }),
      deps,
    );
    await run(place(order));
    expect(logger.error).toHaveBeenCalledWith(
      { err: expect.any(Error) as unknown, routeId: 'commerce.order.place', requestId: 'req-1' },
      'The idempotency store failed.',
    );

    const keeps = createMemoryIdempotencyStore();
    const failsAfter: IdempotencyStore = {
      ...keeps,
      complete: () => Promise.reject(new Error('store down')),
    };
    const after = setup({ idempotency: failsAfter });
    const runAfter = createRouteRunner(
      placeOrder,
      () => Promise.resolve({ orderId: 'o1', status: 'placed' }),
      after.deps,
    );
    expect((await runAfter(place(order))).status).toBe(201);
    expect(after.logger.error).toHaveBeenCalledWith(
      { err: expect.any(Error) as unknown, routeId: 'commerce.order.place', requestId: 'req-1' },
      'The idempotency store failed.',
    );
  });
});

describe('createRouteRunner: the grants and a denied call (AC-AUDIT-2, D-486)', () => {
  const browser = 'Mozilla/5.0 (test)';
  const seen = (status: number, code?: string): unknown =>
    expect.objectContaining({
      status,
      ...(code === undefined
        ? {}
        : {
            body: expect.objectContaining({
              error: expect.objectContaining({ code }) as unknown,
            }) as unknown,
          }),
    }) as unknown;

  it('D-486: the handler has the grants that hold the permission, and authorize gives those that reach the thing', async () => {
    const { deps } = setup();
    const own = grant(orderRead, { type: 'self' }, { role: 'customer' });
    const given: unknown[] = [];
    const run = createRouteRunner(
      getOrder,
      (ctx) => {
        given.push(ctx.grants, ctx.authorize({ ownerId: 'acc-1' }));
        return Promise.resolve({ orderId: ctx.params.orderId, status: 'open' });
      },
      deps,
    );

    await run(request({ params: { orderId: 'mine' }, actor: actorOf([own]) }));
    expect(given).toEqual([[own], [own]]);
  });

  it('D-486: a public route holds no grant', async () => {
    const { deps } = setup();
    const given: unknown[] = [];
    const run = createRouteRunner(
      homePage,
      (ctx) => {
        given.push(ctx.grants, ctx.scopes);
        return Promise.resolve({ banners: [] });
      },
      deps,
    );

    await run(request({ actor: undefined }));
    expect(given).toEqual([[], []]);
  });

  it('AC-AUDIT-2: a 403 FORBIDDEN of an actor is told, with the request, before the answer goes', async () => {
    const order: string[] = [];
    const onDenied = vi.fn(() => {
      order.push('told');
      return Promise.resolve();
    });
    const { deps, clock } = setup({ onDenied });
    const run = createRouteRunner(listOrders, () => Promise.resolve({ items: [] }), deps);
    const actor = actorOf([grant(orderPlace)]);

    // The hook is waited for: were it never waited for right, the answer would never come.
    const answer = await within(
      run(
        request({
          actor,
          headers: { 'x-beautinique-client-ip': '203.0.113.7', 'user-agent': browser },
        }),
      ),
      'The answer',
    );
    order.push('answered');

    expect(answer).toEqual(seen(403, 'FORBIDDEN'));
    expect(order).toEqual(['told', 'answered']);
    expect(onDenied).toHaveBeenCalledWith({
      routeId: listOrders.id,
      permission: orderRead.name,
      actor,
      requestId: 'req-1',
      ip: '203.0.113.7',
      userAgent: browser,
      at: clock.now(),
    });
  });

  it('AC-AUDIT-2: the token of another app, and a 403 that the handler throws, are told too; without headers ip and browser are null', async () => {
    const onDenied = vi.fn(() => Promise.resolve());
    const { deps } = setup({ onDenied });
    const other = createRouteRunner(listOrders, () => Promise.resolve({ items: [] }), deps);
    const thrown = createRouteRunner(listOrders, () => Promise.reject(forbidden()), deps);

    expect(
      await within(
        other(request({ actor: actorOf([grant(orderRead)], { app: 'seller' }) })),
        'The answer',
      ),
    ).toEqual(seen(403, 'FORBIDDEN'));
    expect(await within(thrown(request()), 'The answer')).toEqual(seen(403, 'FORBIDDEN'));
    expect(onDenied).toHaveBeenCalledTimes(2);
    expect(onDenied).toHaveBeenLastCalledWith(
      expect.objectContaining({ ip: null, userAgent: null, permission: orderRead.name }),
    );
  });

  it('D-486: a 401, a step-up, a 404, a 200 and a 403 of a public route without an actor are not told', async () => {
    const onDenied = vi.fn(() => Promise.resolve());
    const { deps } = setup({ onDenied });
    const list = createRouteRunner(listOrders, () => Promise.resolve({ items: [] }), deps);
    const get = createRouteRunner(getOrder, () => Promise.reject(notFound()), deps);
    const step = createRouteRunner(switchHub, () => Promise.resolve(undefined), deps);
    const open = createRouteRunner(homePage, () => Promise.reject(forbidden()), deps);
    const staff = actorOf([grant(hubSwitch, { type: 'hub', id: 'hub-1' })], {
      app: 'logistics-ops',
      authenticator: true,
    });

    expect(await list(request({ actor: undefined }))).toEqual(seen(401));
    expect(await step(request({ params: { hubId: 'hub-1' }, actor: staff }))).toEqual(
      seen(403, 'STEP_UP_REQUIRED'),
    );
    expect(await get(request({ params: { orderId: 'x' } }))).toEqual(seen(404));
    expect(await list(request())).toEqual(seen(200));
    expect(await open(request({ actor: undefined }))).toEqual(seen(403, 'FORBIDDEN'));
    expect(onDenied).not.toHaveBeenCalled();
  });

  it('D-486: with no hook, a 403 of an actor is only answered, and nothing is logged', async () => {
    const { deps, logger } = setup();
    const run = createRouteRunner(listOrders, () => Promise.resolve({ items: [] }), deps);

    expect(await run(request({ actor: actorOf() }))).toEqual(seen(403, 'FORBIDDEN'));
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('D-486: a public route that throws 403 with an actor tells it without a permission', async () => {
    const onDenied = vi.fn(() => Promise.resolve());
    const { deps } = setup({ onDenied });
    const open = createRouteRunner(homePage, () => Promise.reject(forbidden()), deps);

    await within(open(request()), 'The answer');
    expect(onDenied).toHaveBeenCalledWith(expect.objectContaining({ permission: null }));
  });

  it('D-486: a hook that fails, or does not answer in time, is logged, and the 403 still goes', async () => {
    vi.useFakeTimers();
    try {
      const failing = setup({ onDenied: () => Promise.reject(new Error('audit down')) });
      const run = createRouteRunner(listOrders, () => Promise.resolve({ items: [] }), failing.deps);
      expect(await within(run(request({ actor: actorOf() })), 'The answer')).toEqual(
        seen(403, 'FORBIDDEN'),
      );
      expect(failing.logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ routeId: listOrders.id, requestId: 'req-1' }),
        'A denied call could not be recorded.',
      );
      // The hook's answer stops its clock: no timer is left behind.
      expect(vi.getTimerCount()).toBe(0);

      const hanging = setup({ onDenied: () => new Promise<void>(() => undefined) });
      const slow = createRouteRunner(
        listOrders,
        () => Promise.resolve({ items: [] }),
        hanging.deps,
      );
      const answer = slow(request({ actor: actorOf() }));
      await vi.advanceTimersByTimeAsync(DENIED_REPORT_TIMEOUT_MS - 1);
      expect(hanging.logger.error).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(await within(answer, 'The late answer')).toEqual(seen(403, 'FORBIDDEN'));
      expect(hanging.logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          err: expect.objectContaining({
            message: 'The denied call was not recorded in 2000 ms.',
          }) as unknown,
        }),
        'A denied call could not be recorded.',
      );
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
