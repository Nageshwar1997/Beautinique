import type { AddressInfo } from 'node:net';
import { connect } from 'node:net';
import { request as httpRequest, type Server } from 'node:http';
import { gzipSync } from 'node:zlib';

import { createFakeClock } from '@beautinique/shared-clock';
import {
  ApiError,
  defineRoute,
  createClient,
  type ClientRequest,
  type ClientResponse,
} from '@beautinique/shared-contracts';
import express from 'express';
import { strictObject, string, undefined as undefinedSchema } from 'zod';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Actor } from '../src/actor.ts';
import { AppError, notFound } from '../src/errors.ts';
import { createServerKit, JSON_BODY_LIMIT_BYTES, type ServerKit } from '../src/express.ts';
import type { DeniedCall } from '../src/run-route.ts';
import { createFacadeClient, defineFacade, signedHttpTransport } from '../src/facade.ts';
import { createMemoryIdempotencyStore } from '../src/idempotency.ts';
import { createVerifier, signCall, type SigningKey } from '../src/signing.ts';
import {
  actorOf,
  closeOrder,
  getOrder,
  grant,
  homePage,
  listOrders,
  NOW,
  orderPlace,
  orderRead,
  placeOrder,
} from './utils/fixtures.ts';
import { createWaits, WAIT_MS } from './utils/wait.ts';

// Every wait of this file: at most WAIT_MS, and none once one has run out.
const { fetchWithin, within } = createWaits();

const accounts: Record<string, Actor> = {
  'token-1': actorOf([grant(orderRead), grant(orderPlace)]),
  'token-2': actorOf([grant(orderRead), grant(orderPlace)], { accountId: 'acc-2' }),
  // A session with no grant: its calls are 403.
  'token-3': actorOf([], { accountId: 'acc-3' }),
};

const logger = { error: vi.fn() };
const seenQueries: unknown[] = [];
const closed: string[] = [];
const placed: string[] = [];
const denied: DeniedCall[] = [];

// The facade of commerce is served in split mode, with this key.
const key: SigningKey = { id: 'k1', secret: 'a-test-secret-of-the-test-only' };

// The kit of the service, its routes, the facade and the server. They are made as the file loads,
// so a change in them runs every test here, but inside a promise that each test awaits first: a
// change that breaks them fails each test, where a throw while the file loads, or in a `beforeAll`,
// fails none (docs/LESSONS.md §6).
async function serve() {
  const kit = createServerKit({
    clock: createFakeClock(NOW),
    logger,
    idempotency: createMemoryIdempotencyStore(),
    onDenied: (call) => {
      denied.push(call);
      return Promise.resolve();
    },
    actorOf: (request) => {
      const token = request.get('authorization');
      if (token === 'explode') throw new Error('the session store is out of reach');
      return token === undefined ? undefined : accounts[token];
    },
  });

  const commerceRoutes = [
    kit.route(getOrder, (ctx) => {
      ctx.authorize({ ownerId: ctx.params.orderId.startsWith('acc-2') ? 'acc-2' : 'acc-1' });
      return Promise.resolve({ orderId: ctx.params.orderId, status: 'open' });
    }),
    kit.route(listOrders, (ctx) => {
      seenQueries.push(ctx.query);
      return Promise.resolve({ items: [] });
    }),
    kit.route(placeOrder, (ctx) => {
      if (ctx.body.quantity > 5) {
        return Promise.reject(
          new AppError({
            status: 409,
            code: 'COMMERCE_STOCK_UNAVAILABLE',
            message: 'There is not enough stock.',
          }),
        );
      }
      placed.push(ctx.body.addressId);
      return Promise.resolve({ orderId: `order-${String(placed.length)}`, status: 'placed' });
    }),
    kit.route(closeOrder, (ctx) => {
      closed.push(ctx.params.orderId);
      return Promise.resolve();
    }),
  ];

  const commerceFacade = defineFacade('commerce', {
    getOrder: {
      input: strictObject(
        { orderId: string('orderId is required.') },
        'The input takes orderId only.',
      ),
      output: strictObject(
        { status: string('status is required.') },
        'The answer has status only.',
      ),
    },
  });

  const app = express();
  app.use(kit.router('commerce', commerceRoutes));
  app.use(
    kit.router('catalog', [kit.route(homePage, () => Promise.resolve({ banners: ['spring'] }))]),
  );
  app.use(
    kit.facadeRouter(
      commerceFacade,
      {
        getOrder: (input) =>
          input.orderId === 'gone'
            ? Promise.reject(notFound())
            : Promise.resolve({ status: 'open' }),
      },
      { verifier: createVerifier([key], createFakeClock(NOW)), logger },
    ),
  );
  app.use((request, response) => {
    kit.notFound(request, response);
  });
  const server = await new Promise<Server>((resolve) => {
    const started = app.listen(0, '127.0.0.1', () => {
      resolve(started);
    });
  });
  return {
    kit,
    commerceFacade,
    server,
    base: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
  };
}

const serving = serve();
// Each test meets the error of `serve` itself; this only keeps the promise from being a rejection
// that no one handles until then.
serving.catch(() => undefined);

let kit: ServerKit;
let commerceFacade: Awaited<typeof serving>['commerceFacade'];
let base = '';

beforeEach(async () => {
  ({ kit, commerceFacade, base } = await serving);
});

afterAll(async () => {
  const served = await serving.catch(() => undefined);
  if (served !== undefined) await new Promise((resolve) => served.server.close(resolve));
});

// `null` is no session at all.
const call = (
  path: string,
  init: Omit<RequestInit, 'headers'> & { headers?: Record<string, string> } = {},
  token: string | null = 'token-1',
) =>
  fetchWithin(`${base}${path}`, {
    ...init,
    headers: { ...(token === null ? {} : { authorization: token }), ...init.headers },
  });

describe('the router of a service (AC-PLATFORM-15, SR-032)', () => {
  it('SR-032: a route answers JSON with the request id, and its own thing is its owner’s', async () => {
    const answer = await call('/api/v1/commerce/orders/o-1', {
      headers: { 'x-request-id': 'req-77' },
    });

    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ orderId: 'o-1', status: 'open' });
    expect(answer.headers.get('x-request-id')).toBe('req-77');
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    expect(answer.headers.get('content-type')).toMatch(/application\/json/);
  });

  it('SR-033: a thing of another customer is 404, the same body as a thing that is not there', async () => {
    const theirs = await call('/api/v1/commerce/orders/acc-2-order');
    const nowhere = await call('/api/v1/commerce/nowhere');

    expect(theirs.status).toBe(404);
    const body = (await theirs.json()) as { error: { code: string; message: string } };
    const absent = (await nowhere.json()) as { error: { code: string; message: string } };
    expect(body.error).toMatchObject({ code: 'NOT_FOUND', message: absent.error.message });
  });

  it('AC-AUDIT-2: the kit gives its hook the 403 of an actor (D-486)', async () => {
    const answer = await call('/api/v1/commerce/orders', {}, 'token-3');

    expect(answer.status).toBe(403);
    expect(denied).toContainEqual(
      expect.objectContaining({ routeId: listOrders.id, actor: accounts['token-3'] }),
    );
  });

  it('SR-032: no session is 401 and a session that cannot be checked is 503, not 401 (SR-031)', async () => {
    const none = await call('/api/v1/commerce/orders/o-1', {}, null);
    const broken = await call('/api/v1/commerce/orders/o-1', {}, 'explode');

    expect(none.status).toBe(401);
    expect(broken.status).toBe(503);
    expect(broken.headers.get('retry-after')).toBe('5');
    expect(await broken.json()).toMatchObject({ error: { code: 'SERVICE_UNAVAILABLE' } });
  });

  it('SR-004: a public route needs no session, and is cached for its time', async () => {
    const answer = await call('/api/v1/catalog/home', {}, null);

    expect(answer.status).toBe(200);
    expect(answer.headers.get('cache-control')).toBe('public, max-age=60');
    expect(answer.headers.get('set-cookie')).toBeNull();
  });

  it('CR-12: what no contract names is 404 in the one shape, and a path is exact', async () => {
    for (const path of [
      '/api/v1/commerce/orders/',
      '/API/v1/commerce/orders',
      '/api/v1/commerce/orders/o-1/lines',
      '/api/v1/commerce/carts',
      '/',
    ]) {
      const answer = await call(path);
      expect(answer.status, path).toBe(404);
      expect(await answer.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    }
    expect((await call('/api/v1/commerce/orders/o-1', { method: 'DELETE' })).status).toBe(404);
  });

  it('SR-077: a request id from outside is kept only when it is safe', async () => {
    const answer = await call('/api/v1/commerce/orders/o-1', {
      headers: { 'x-request-id': 'a b\tc' },
    });

    expect(answer.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('the typed client of the contracts against the kit (AC-PLATFORM-15, SR-036, SR-045)', () => {
  const transport = async (request: ClientRequest): Promise<ClientResponse> => {
    const answer = await fetchWithin(`${base}${request.url}`, {
      method: request.method,
      headers: { authorization: 'token-1', ...request.headers },
      ...(request.body === undefined ? {} : { body: request.body }),
    });
    const text = await answer.text();
    return { status: answer.status, body: text === '' ? undefined : (JSON.parse(text) as unknown) };
  };
  const client = createClient({ getOrder, listOrders, placeOrder, closeOrder }, transport);

  it('SR-036: a number, a boolean, a date and a list of the query come to the handler as they were sent', async () => {
    seenQueries.length = 0;
    const since = new Date('2026-11-26T04:30:00.000Z');

    await client.listOrders({
      query: { limit: 20, open: true, since, ids: [3, 1, 2], cursor: 'c 1&x=y' },
    });

    expect(seenQueries).toEqual([
      { limit: 20, open: true, since, ids: [3, 1, 2], cursor: 'c 1&x=y' },
    ]);
  });

  it('SR-036: a list of one item in the query comes to the handler as a list', async () => {
    seenQueries.length = 0;

    await client.listOrders({ query: { ids: [7] } });

    expect(seenQueries).toEqual([{ ids: [7] }]);
  });

  it('SR-036: a path part with characters that need escaping comes back as it was', async () => {
    await expect(client.getOrder({ params: { orderId: 'o 1/é' } })).resolves.toEqual({
      orderId: 'o 1/é',
      status: 'open',
    });
  });

  it('SR-045: the same idempotency key and body gives the first order, a new key a new one', async () => {
    placed.length = 0;
    const body = { addressId: 'a1', quantity: 2 };

    const first = await client.placeOrder({ body }, { idempotencyKey: 'key-round-1' });
    const again = await client.placeOrder({ body }, { idempotencyKey: 'key-round-1' });
    const other = await client.placeOrder({ body }, { idempotencyKey: 'key-round-2' });

    expect(again).toEqual(first);
    expect(other).not.toEqual(first);
    expect(placed).toHaveLength(2);
  });

  it('SR-045: another body with the key is a 422 that the client reads as an ApiError', async () => {
    await client.placeOrder(
      { body: { addressId: 'a1', quantity: 1 } },
      { idempotencyKey: 'key-round-3' },
    );

    const error = await client
      .placeOrder({ body: { addressId: 'a1', quantity: 2 } }, { idempotencyKey: 'key-round-3' })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 422, code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('CR-18: an error of the route is an ApiError with its code and message, and the request id', async () => {
    const error = (await client
      .placeOrder({ body: { addressId: 'a1', quantity: 9 } }, { idempotencyKey: 'key-round-4' })
      .catch((thrown: unknown) => thrown)) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      code: 'COMMERCE_STOCK_UNAVAILABLE',
      message: 'There is not enough stock.',
    });
    expect(error.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('CR-18: a route that answers 204 gives nothing', async () => {
    closed.length = 0;

    await expect(client.closeOrder({ params: { orderId: 'o-9' } })).resolves.toBeUndefined();
    expect(closed).toEqual(['o-9']);
  });
});

describe('the body (SR-007, SR-036)', () => {
  const post = (body: string, type = 'application/json', key = 'key-body-01') =>
    call('/api/v1/commerce/orders', {
      method: 'POST',
      headers: { 'content-type': type, 'idempotency-key': key },
      body,
    });

  it('SR-007: a JSON body over 100 KB is 413', async () => {
    const big = JSON.stringify({ addressId: 'x'.repeat(JSON_BODY_LIMIT_BYTES), quantity: 1 });

    const answer = await post(big);

    expect(answer.status).toBe(413);
    expect(await answer.json()).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
  });

  it("SR-099: a route's own smaller limit of the body is used, and never more than 100 KB", () => {
    const json = vi.spyOn(express, 'json');
    const small = (bodyLimitBytes: number) =>
      defineRoute({
        id: 'logs.client_errors.create',
        method: 'POST',
        path: '/api/v1/logs/client-errors',
        summary: 'An error.',
        apps: ['customer'],
        permission: 'public',
        rateLimit: 'write',
        body: { message: string() },
        bodyLimitBytes,
        response: undefinedSchema(),
        status: 204,
      });
    try {
      kit.router('logs', [kit.route(small(4096), () => Promise.resolve(undefined))]);
      kit.router('logs', [
        kit.route(small(JSON_BODY_LIMIT_BYTES * 2), () => Promise.resolve(undefined)),
      ]);
      expect(json).toHaveBeenCalledWith({ limit: 4096 });
      expect(json).toHaveBeenCalledWith({ limit: JSON_BODY_LIMIT_BYTES });
      expect(json).not.toHaveBeenCalledWith({ limit: JSON_BODY_LIMIT_BYTES * 2 });
    } finally {
      json.mockRestore();
    }
  });

  it("SR-007: the limit of a body is the contract's own, not Express's default (the same 100 KB today)", () => {
    const json = vi.spyOn(express, 'json');
    try {
      kit.router('commerce', []);
      expect(json).toHaveBeenCalledWith({ limit: JSON_BODY_LIMIT_BYTES });
    } finally {
      json.mockRestore();
    }
  });

  it('SR-036: a body that is not JSON, or is not sent as JSON, is 400, and says nothing of what it held', async () => {
    const broken = await post('{"addressId": "a1", secret-token-777');
    const plain = await post('{"addressId":"a1","quantity":1}', 'text/plain');
    const array = await post('[1,2,3]');

    for (const answer of [broken, plain, array]) expect(answer.status).toBe(400);
    expect(JSON.stringify(await broken.json())).not.toContain('secret-token-777');
    expect(await plain.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
  });

  it('SR-036: a body in a charset that is not UTF-8 is 400', async () => {
    const answer = await post(
      '{"addressId":"a1","quantity":1}',
      'application/json; charset=utf-16',
    );

    expect(answer.status).toBe(400);
  });

  it('SR-036: a request that is cut off in the middle of its body is no fault of the service, and does not crash it', async () => {
    logger.error.mockClear();
    const letGo = new Promise<void>((resolve, reject) => {
      const socket = connect(Number(new URL(base).port), '127.0.0.1', () => {
        socket.write(
          'POST /api/v1/commerce/orders HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 500\r\n\r\n{"a"',
        );
        socket.end();
      });
      socket.resume();
      socket.once('error', reject);
      socket.once('close', () => {
        resolve();
      });
    });
    await within(letGo, 'The end of the request that was cut off');

    expect((await call('/api/v1/commerce/orders/o-1')).status).toBe(200);
    expect(logger.error).not.toHaveBeenCalled();
  });
});

describe('createServerKit: the routes of a service are checked when it boots (CR-12)', () => {
  it('CR-12: a route of another service, two with one id, and two at one place are refused', () => {
    const home = kit.route(homePage, () => Promise.resolve({ banners: [] }));
    const order = kit.route(getOrder, () => Promise.resolve({ orderId: 'x', status: 'y' }));

    expect(() => kit.router('commerce', [home])).toThrow(
      'The route catalog.home.get is of catalog, not of commerce.',
    );
    expect(() => kit.router('commerce', [order, order])).toThrow(
      'Two routes have the id commerce.order.get.',
    );
    const sameOrder = kit.route(
      { ...getOrder, id: 'commerce.order.read_again', path: '/api/v1/commerce/orders/:id' },
      () => Promise.resolve({ orderId: 'x', status: 'y' }),
    );
    expect(() => kit.router('commerce', [order, sameOrder])).toThrow(
      'Two routes are at GET /api/v1/commerce/orders/:.',
    );
  });
});

describe('the facade in split mode, over real HTTP (SR-071)', () => {
  const send = (path: string, init: RequestInit) => fetchWithin(`${base}${path}`, init);
  const clientOf = (secret: string) =>
    createFacadeClient(
      commerceFacade,
      signedHttpTransport({
        baseUrl: base,
        key: { id: 'k1', secret },
        clock: createFakeClock(NOW),
        send: fetchWithin,
      }),
    );
  const context = { actor: actorOf([grant(orderRead)]), requestId: 'req-1' };

  it('SR-071: a signed call is answered, and an error of the owner is the same AppError', async () => {
    const client = clientOf('a-test-secret-of-the-test-only');

    await expect(client.getOrder({ orderId: 'o1' }, context)).resolves.toEqual({ status: 'open' });
    await expect(client.getOrder({ orderId: 'gone' }, context)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
  });

  it('SR-071: a call signed with another secret is 401', async () => {
    await expect(
      clientOf('another-secret').getOrder({ orderId: 'o1' }, context),
    ).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  });

  it('SR-007: a call that is too big, or is not JSON, is turned away before it is read', async () => {
    const big = await send('/internal/commerce/getOrder', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ input: 'x'.repeat(300 * 1024) }),
    });
    const plain = await send('/internal/commerce/getOrder', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'hello',
    });

    expect(big.status).toBe(413);
    expect(plain.status).toBe(401);
  });
});

describe('the server kit over HTTP: the edges (RULES RT-22)', () => {
  const issuesOf = async (answer: Response) =>
    ((await answer.json()) as { error: { details: { issues: unknown[] } } }).error.details.issues;
  const postOrder = (body: string | Buffer<ArrayBuffer>, headers: Record<string, string>) =>
    call('/api/v1/commerce/orders', {
      method: 'POST',
      headers: { 'idempotency-key': 'key-edges-01', ...headers },
      body,
    });

  it('SR-031, SR-077: a session that cannot be checked is logged, and its 503 is never cached', async () => {
    logger.error.mockClear();
    const broken = await call(
      '/api/v1/commerce/orders/o-1',
      { headers: { 'x-request-id': 'req-55' } },
      'explode',
    );
    expect(broken.headers.get('cache-control')).toBe('private, no-store');
    expect(logger.error).toHaveBeenCalledWith(
      { err: expect.any(Error) as unknown, requestId: 'req-55' },
      'The session could not be checked.',
    );
  });

  it('CR-18: a 204 has no body and no content type', async () => {
    const answer = await call('/api/v1/commerce/orders/o-7/close', { method: 'POST' });
    expect([answer.status, answer.headers.get('content-type'), await answer.text()]).toEqual([
      204,
      null,
      '',
    ]);
  });

  it('SR-036: a body that is not JSON, or not in UTF-8, or in an encoding that is not known, says which', async () => {
    expect(
      await issuesOf(await postOrder('{"addressId": "a1"', { 'content-type': 'application/json' })),
    ).toEqual([{ path: 'body', message: 'The body must be JSON.' }]);
    for (const headers of [
      { 'content-type': 'application/json; charset=latin1' },
      { 'content-type': 'application/json', 'content-encoding': 'x-unknown' },
    ]) {
      expect(await issuesOf(await postOrder('{}', headers)), JSON.stringify(headers)).toEqual([
        { path: 'body', message: 'The body must be JSON in UTF-8.' },
      ]);
    }
  });

  it('SR-036, SR-071: a path that cannot be decoded is a 400 in the one shape, and no error in the logs', async () => {
    logger.error.mockClear();
    for (const text of ['%zg', '%FF', '%', 'o-1%C3']) {
      for (const [method, path] of [
        ['GET', `/api/v1/commerce/orders/${text}`],
        ['POST', `/internal/commerce/${text}`],
      ] as const) {
        const answer = await call(path, { method });
        expect(answer.status, path).toBe(400);
        expect(await answer.json(), path).toMatchObject({
          error: {
            code: 'VALIDATION_FAILED',
            details: { issues: [{ path: 'path', message: 'The address is not right.' }] },
          },
        });
      }
    }
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('SR-036: a body that does not unzip, or is cut off in its gzip, is a 400 in the one shape, and no error in the logs', async () => {
    logger.error.mockClear();
    const whole = gzipSync(JSON.stringify({ addressId: 'a1', items: 'x'.repeat(1_000) }));
    for (const body of [Buffer.from('this is not gzip'), whole.subarray(0, whole.length - 12)]) {
      const answer = await postOrder(body, {
        'content-type': 'application/json',
        'content-encoding': 'gzip',
      });
      expect(answer.status).toBe(400);
      expect(answer.headers.get('cache-control')).toBe('private, no-store');
      expect(await issuesOf(answer)).toEqual([
        { path: 'body', message: 'The body could not be read.' },
      ]);
    }
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('SR-077: a body that fails for a fault of the service is a 500 in the one shape, and is logged', async () => {
    logger.error.mockClear();
    const app = express();
    // The parser takes only bytes: a stream made text before it is the service's own mistake.
    app.use((request, _response, next) => {
      request.setEncoding('utf8');
      next();
    });
    app.use(
      kit.router('commerce', [
        kit.route(placeOrder, () => Promise.resolve({ orderId: 'o-1', status: 'open' })),
      ]),
    );
    const server = await new Promise<Server>((resolve) => {
      const started = app.listen(0, '127.0.0.1', () => {
        resolve(started);
      });
    });
    try {
      const { port } = server.address() as AddressInfo;
      const answer = await fetchWithin(`http://127.0.0.1:${String(port)}/api/v1/commerce/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      expect(answer.status).toBe(500);
      expect(await answer.json()).toMatchObject({ error: { code: 'INTERNAL' } });
      expect(answer.headers.get('cache-control')).toBe('private, no-store');
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ err: expect.anything() as unknown }),
        'A request failed before its route.',
      );
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('SR-036: a route with no body does not read one, even a broken one', async () => {
    const answer = await new Promise<number>((resolve, reject) => {
      const sent = httpRequest(
        `${base}/api/v1/commerce/orders/o-1`,
        {
          method: 'GET',
          // A GET is sent with no length of its own: without one, its body reads as the next request.
          headers: {
            authorization: 'token-1',
            'content-type': 'application/json',
            'content-length': '9',
          },
        },
        (response) => {
          response.resume();
          resolve(response.statusCode ?? 0);
        },
      );
      sent.setTimeout(WAIT_MS, () => {
        sent.destroy(new Error(`No answer in ${String(WAIT_MS)} ms.`));
      });
      sent.on('error', reject);
      sent.end('{not json');
    });
    expect(answer).toBe(200);
  });

  it('SR-071: a signed call that is not sent as JSON reads as an empty body, and is refused as not JSON', async () => {
    const answer = await fetchWithin(`${base}/internal/commerce/getOrder`, {
      method: 'POST',
      headers: {
        'content-type': 'text/plain',
        ...signCall(key, 'commerce.getOrder', '', NOW, 'n-empty'),
      },
      body: 'hello',
    });
    expect([answer.status, await answer.json()]).toMatchObject([
      400,
      { error: { details: { issues: [{ path: 'body', message: 'The body must be JSON.' }] } } },
    ]);
  });

  it('SR-071: the path of a signed call is exact too', async () => {
    for (const path of ['/Internal/commerce/getOrder', '/internal/commerce/getOrder/']) {
      const answer = await fetchWithin(`${base}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      expect(answer.status, path).toBe(404);
      expect(await answer.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    }
  });

  it('SR-007, SR-077: a signed call that is too big is 413 in the one shape; one that fails otherwise is a logged 500', async () => {
    logger.error.mockClear();
    const big = await fetchWithin(`${base}/internal/commerce/getOrder`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ input: 'x'.repeat(300 * 1024) }),
    });
    expect([big.status, await big.json()]).toMatchObject([
      413,
      { error: { code: 'PAYLOAD_TOO_LARGE' } },
    ]);
    // A body that is too big is told, not logged.
    expect(logger.error).not.toHaveBeenCalled();
    expect(big.headers.get('retry-after')).toBeNull();

    const broken = await fetchWithin(`${base}/internal/commerce/getOrder`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' },
      body: 'this is not gzip',
    });
    expect([broken.status, await broken.json()]).toMatchObject([
      500,
      { error: { code: 'INTERNAL' } },
    ]);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.anything() as unknown }),
      'A call failed before its route.',
    );
  });
});

describe('an answer that comes too late (D-480)', () => {
  it('SR-007: once the gateway has answered (its 30 s deadline), the late answer of a route is dropped, not an error', async () => {
    let finished: () => void = () => undefined;
    const handled = new Promise<void>((resolve) => {
      finished = resolve;
    });
    const errors: unknown[] = [];
    const app = express();
    app.use((_request, response, next) => {
      response.status(503).end();
      next();
    });
    app.use(
      kit.router('catalog', [
        kit.route(homePage, () => {
          setImmediate(finished);
          return Promise.resolve({ banners: ['late'] });
        }),
      ]),
    );
    app.use(
      (
        error: unknown,
        _request: express.Request,
        _response: express.Response,
        next: express.NextFunction,
      ) => {
        errors.push(error);
        next();
      },
    );
    const lateServer = await new Promise<Server>((resolve) => {
      const started = app.listen(0, '127.0.0.1', () => {
        resolve(started);
      });
    });
    try {
      const { port } = lateServer.address() as AddressInfo;
      const answer = await fetchWithin(`http://127.0.0.1:${String(port)}/api/v1/catalog/home`);
      expect([answer.status, await answer.text()]).toEqual([503, '']);
      await within(handled, 'The late answer of the route');
      await new Promise((resolve) => setImmediate(resolve));
      expect(errors).toEqual([]);
    } finally {
      lateServer.closeAllConnections();
      await new Promise((resolve) => lateServer.close(resolve));
    }
  });
});

describe('the signal of a request (D-492)', () => {
  it('SR-007: a caller that goes away aborts the handler’s signal; an answered request never does', async () => {
    let entered: () => void = () => undefined;
    const inside = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let left: () => void = () => undefined;
    const aborted = new Promise<void>((resolve) => {
      left = resolve;
    });
    const signals: AbortSignal[] = [];
    const app = express();
    app.use(
      kit.router('catalog', [
        kit.route(homePage, (ctx) => {
          signals.push(ctx.signal);
          if (signals.length === 1) return Promise.resolve({ banners: ['quick'] });
          ctx.signal.addEventListener('abort', left);
          entered();
          return new Promise(() => undefined);
        }),
      ]),
    );
    const server = await new Promise<Server>((resolve) => {
      const started = app.listen(0, '127.0.0.1', () => {
        resolve(started);
      });
    });
    try {
      const { port } = server.address() as AddressInfo;
      const answer = await fetchWithin(`http://127.0.0.1:${String(port)}/api/v1/catalog/home`);
      expect(answer.status).toBe(200);
      await answer.text();
      // The answer went out, so its signal stays as it was.
      await new Promise((resolve) => setImmediate(resolve));
      expect(signals[0]?.aborted).toBe(false);

      const socket = connect(port, '127.0.0.1');
      socket.write(`GET /api/v1/catalog/home HTTP/1.1\r\nHost: 127.0.0.1:${String(port)}\r\n\r\n`);
      await within(inside, 'The slow route to start');
      socket.destroy();
      await within(aborted, 'The signal of the request that was left');
      expect(signals[1]?.aborted).toBe(true);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
