import { describe, expect, expectTypeOf, it } from 'vitest';
import { array, boolean, strictObject, string, unknown, ZodError } from 'zod';

import {
  ACTIVITY_HEADER,
  ApiError,
  APP_HEADER,
  APP_VERSION_HEADER,
  BACKGROUND_ACTIVITY,
  buildRequest,
  createClient,
  defineRoute,
  IDEMPOTENCY_HEADER,
  WAKE_PING_HEADER,
  type ClientRequest,
  type ClientResponse,
  type TransportContext,
} from '../src/index.ts';
import {
  approvePayoutBatch,
  catalogHome,
  getOrder,
  myOrders,
  orderRead,
  placeOrder,
} from './utils/sample-contracts.ts';

const validOrder = { addressId: 'a1', items: [{ variantId: 'v1', quantity: 2 }] };

// Built in each test that uses them, not while the file is collected: a change that makes the
// building throw then fails that test (docs/LESSONS.md §6).
const fixtures = () => {
  const search = defineRoute({
    id: 'catalog.product.search',
    method: 'GET',
    path: '/api/v1/catalog/products',
    summary: 'Search products',
    apps: ['customer'],
    permission: 'public',
    rateLimit: 'search-public',
    query: {
      q: string('q must be text.').optional(),
      tags: array(string('A tag must be text.'), 'tags must be a list.').optional(),
      inStock: boolean('inStock must be true or false.').optional(),
    },
    response: strictObject(
      { ids: array(string('An id must be text.'), 'ids must be a list.') },
      'The answer has ids only.',
    ),
  });
  return { search };
};

describe('buildRequest', () => {
  it('AC-PLATFORM-15: writes the path parts into the URL, encoded', () => {
    expect(buildRequest(getOrder, { params: { orderId: '66f0' } })).toEqual({
      method: 'GET',
      url: '/api/v1/commerce/orders/66f0',
      headers: {},
    });
    expect(buildRequest(getOrder, { params: { orderId: 'a/b c?d' } }).url).toBe(
      '/api/v1/commerce/orders/a%2Fb%20c%3Fd',
    );
  });

  it('AC-PLATFORM-15: writes the query in the order of its keys, and leaves out what is missing', () => {
    expect(buildRequest(myOrders, { query: { limit: 5, cursor: 'c1' } }).url).toBe(
      '/api/v1/commerce/orders/mine?cursor=c1&limit=5',
    );
    expect(buildRequest(myOrders, { query: {} }).url).toBe('/api/v1/commerce/orders/mine');
    expect(buildRequest(myOrders).url).toBe('/api/v1/commerce/orders/mine');
    expect(buildRequest(catalogHome).url).toBe('/api/v1/catalog/home');
  });

  it('AC-PLATFORM-15: writes a list as a repeated key, and a text, a boolean and a number as they are', () => {
    const { search } = fixtures();
    expect(
      buildRequest(search, { query: { q: 'lip stick', tags: ['a&b', 'c'], inStock: true } }).url,
    ).toBe('/api/v1/catalog/products?inStock=true&q=lip%20stick&tags=a%26b&tags=c');
  });

  it('AC-PLATFORM-15: writes the body as JSON, with its header', () => {
    const request = buildRequest(placeOrder, { body: validOrder }, { idempotencyKey: 'k1' });

    expect(request).toEqual({
      method: 'POST',
      url: '/api/v1/commerce/orders',
      headers: { [IDEMPOTENCY_HEADER]: 'k1', 'Content-Type': 'application/json' },
      body: JSON.stringify(validOrder),
    });
    expect(IDEMPOTENCY_HEADER).toBe('Idempotency-Key');
  });

  it('SR-045: a route that needs an idempotency key is not sent without one', () => {
    expect(() => buildRequest(placeOrder, { body: validOrder })).toThrow(
      'needs an idempotency key',
    );
    expect(() => buildRequest(placeOrder, { body: validOrder }, { idempotencyKey: '' })).toThrow(
      'needs an idempotency key',
    );
    expect(
      buildRequest(getOrder, { params: { orderId: '1' } }, { idempotencyKey: 'k' }).headers,
    ).toEqual({});
  });

  it('SR-036: an input that the contract does not take stops here', () => {
    const idempotencyKey = 'k1';
    expect(() => buildRequest(getOrder, { params: {} })).toThrow();
    expect(() => buildRequest(getOrder, { params: { orderId: '1', extra: 'x' } })).toThrow();
    expect(() => buildRequest(getOrder)).toThrow();
    expect(() =>
      buildRequest(placeOrder, { body: { ...validOrder, role: 'admin' } }, { idempotencyKey }),
    ).toThrow();
    expect(() =>
      buildRequest(
        placeOrder,
        { body: { addressId: 'a', items: [{ variantId: 'v', quantity: 0 }] } },
        { idempotencyKey },
      ),
    ).toThrow();
    expect(() => buildRequest(placeOrder, {}, { idempotencyKey })).toThrow();
    expect(() => buildRequest(myOrders, { query: { limit: 1000 } })).toThrow();
  });

  it('AC-PLATFORM-15: a query value that is not text, a number, a boolean or a date is refused', () => {
    const odd = defineRoute({
      id: 'catalog.product.filter',
      method: 'GET',
      path: '/api/v1/catalog/filter',
      summary: 'Filter',
      apps: ['customer'],
      permission: 'public',
      rateLimit: 'read',
      query: { when: unknown(), filter: unknown() },
      response: strictObject(
        { ok: boolean('ok must be true or false.') },
        'The answer has ok only.',
      ),
    });

    expect(
      buildRequest(odd, { query: { when: new Date('2026-11-26T09:00:00.000Z'), filter: null } })
        .url,
    ).toBe('/api/v1/catalog/filter?when=2026-11-26T09%3A00%3A00.000Z');
    expect(() => buildRequest(odd, { query: { when: 1, filter: { a: 1 } } })).toThrow(
      'query is text',
    );
  });
});

function transportOf(response: ClientResponse) {
  const sent: ClientRequest[] = [];
  const transport = (request: ClientRequest) => {
    sent.push(request);
    return Promise.resolve(response);
  };
  return { sent, transport };
}

describe('createClient', () => {
  const order = { orderId: 'o1', status: 'placed' };

  it('AC-PLATFORM-15: one function per route, which sends the request and gives the checked answer', async () => {
    const { sent, transport } = transportOf({ status: 200, body: order });
    const client = createClient({ getOrder, myOrders }, transport);

    await expect(client.getOrder({ params: { orderId: 'o1' } })).resolves.toEqual(order);
    expect(sent).toEqual([{ method: 'GET', url: '/api/v1/commerce/orders/o1', headers: {} }]);
  });

  it('AC-PLATFORM-15: the idempotency key goes with the options', async () => {
    const { sent, transport } = transportOf({ status: 201, body: order });
    const client = createClient({ placeOrder }, transport);

    await client.placeOrder({ body: validOrder }, { idempotencyKey: 'k9' });
    expect(sent[0]?.headers[IDEMPOTENCY_HEADER]).toBe('k9');
    await expect(client.placeOrder({ body: validOrder })).rejects.toThrow(
      'needs an idempotency key',
    );
  });

  it('AC-PLATFORM-15: a 204 gives nothing', async () => {
    const { transport } = transportOf({ status: 204, body: undefined });
    const client = createClient({ approvePayoutBatch }, transport);

    await expect(
      client.approvePayoutBatch(
        { params: { batchId: 'b1' }, body: { confirm: true } },
        { idempotencyKey: 'k' },
      ),
    ).resolves.toBeUndefined();
  });

  it('CR-18: an error answer becomes an ApiError with the code, the status and the request id', async () => {
    const { transport } = transportOf({
      status: 409,
      body: {
        error: {
          code: 'COMMERCE_STOCK_UNAVAILABLE',
          message: 'Out of stock.',
          details: { variantId: 'v1' },
          requestId: 'req_7',
        },
      },
    });
    const client = createClient({ placeOrder }, transport);

    const error = await client
      .placeOrder({ body: validOrder }, { idempotencyKey: 'k' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      name: 'ApiError',
      status: 409,
      code: 'COMMERCE_STOCK_UNAVAILABLE',
      message: 'Out of stock.',
      details: { variantId: 'v1' },
      requestId: 'req_7',
    });
  });

  it('CR-18: an error answer that is not in the one shape is an INTERNAL ApiError, with nothing of the body', async () => {
    const { transport } = transportOf({ status: 502, body: '<html>Bad gateway</html>' });
    const client = createClient({ getOrder }, transport);

    const error = await client.getOrder({ params: { orderId: 'o1' } }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 502,
      code: 'INTERNAL',
      requestId: undefined,
      details: undefined,
    });
    expect((error as ApiError).message).not.toContain('html');
  });

  it('CR-12: a success that is not what the contract says is refused', async () => {
    const { transport } = transportOf({ status: 200, body: { orderId: 'o1' } });
    const client = createClient({ getOrder }, transport);

    await expect(client.getOrder({ params: { orderId: 'o1' } })).rejects.toThrow();
  });

  it('§5 rule 4: a field that the server only added is dropped, at any depth, and the rest is read', async () => {
    const body = {
      items: [{ ...order, eta: { day: '2026-12-30' } }, order, { ...order, gift: true, by: 'x' }],
      nextCursor: 'c2',
      total: 3,
    };
    const { transport } = transportOf({ status: 200, body });
    const before = structuredClone(body);

    await expect(createClient({ myOrders }, transport).myOrders()).resolves.toEqual({
      items: [order, order, order],
      nextCursor: 'c2',
    });
    // The answer itself is the transport's: it is read, not changed.
    expect(body).toEqual(before);
  });

  it('CR-12: with a field added, one that is missing or of another kind is still refused, by its own name', async () => {
    const refusals = [
      { item: { orderId: 'o1', eta: 1 }, path: ['items', 0, 'status'] },
      { item: { ...order, status: 7, eta: 1 }, path: ['items', 0, 'status'] },
    ];
    for (const { item, path } of refusals) {
      const { transport } = transportOf({ status: 200, body: { items: [item], total: 1 } });
      const error: unknown = await createClient({ myOrders }, transport)
        .myOrders()
        .catch((thrown: unknown) => thrown);

      expect(error).toBeInstanceOf(ZodError);
      expect((error as ZodError).issues).toContainEqual(
        expect.objectContaining({ code: 'invalid_type', path }),
      );
    }
  });

  it('AC-PLATFORM-15: a wrong input never reaches the transport', async () => {
    const { sent, transport } = transportOf({ status: 200, body: order });
    const client = createClient({ getOrder }, transport);

    await expect(client.getOrder({ params: {} } as never)).rejects.toThrow();
    expect(sent).toEqual([]);
  });

  it('AC-PLATFORM-15: the client is made once and cannot be changed', () => {
    const client = createClient({ getOrder }, () => Promise.resolve({ status: 200, body: order }));

    expect(Object.isFrozen(client)).toBe(true);
    expect(Object.keys(client)).toEqual(['getOrder']);
  });
});

describe("the app's headers, the signal and Retry-After (D-477)", () => {
  const order = { orderId: 'o1', status: 'placed' };

  it('SR-030, SR-094: the names of the headers the app sends are one of a kind', () => {
    expect([APP_HEADER, APP_VERSION_HEADER, ACTIVITY_HEADER, BACKGROUND_ACTIVITY]).toEqual([
      'X-Beautinique-App',
      'X-App-Version',
      'X-Activity',
      'background',
    ]);
  });

  it("D-523: the header of /wake's answer that sets the background ping", () => {
    expect(WAKE_PING_HEADER).toBe('X-Beautinique-Ping');
  });

  it('SR-094: a background call says so, and a call of the user does not', () => {
    const input = { params: { orderId: 'o1' } };

    expect(buildRequest(getOrder, input, { background: true }).headers).toEqual({
      [ACTIVITY_HEADER]: BACKGROUND_ACTIVITY,
    });
    expect(buildRequest(getOrder, input, { background: false }).headers).toEqual({});
    expect(buildRequest(getOrder, input).headers).toEqual({});
  });

  it('AC-FRONTEND-KIT-7: the transport gets the route, the signal and the timeout of the call', async () => {
    const contexts: TransportContext[] = [];
    const client = createClient({ getOrder }, (_request, context) => {
      contexts.push(context);
      return Promise.resolve({ status: 200, body: order });
    });
    const controller = new AbortController();

    await client.getOrder(
      { params: { orderId: 'o1' } },
      { signal: controller.signal, timeoutMs: 60_000 },
    );
    await client.getOrder({ params: { orderId: 'o1' } });

    expect(contexts[0]).toEqual({ route: getOrder, signal: controller.signal, timeoutMs: 60_000 });
    expect(contexts[1]).toEqual({ route: getOrder });
    expect(Object.keys(contexts[1] as TransportContext)).toEqual(['route']);
  });

  it("DS-6.6: an error answer keeps the answer's Retry-After, shaped or not", async () => {
    const busy = {
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Busy.', details: null, requestId: 'r1' },
    };
    const shaped = createClient({ getOrder }, () =>
      Promise.resolve({ status: 503, body: busy, retryAfterSeconds: 7 }),
    );
    const unshaped = createClient({ getOrder }, () =>
      Promise.resolve({ status: 503, body: 'Busy', retryAfterSeconds: 4 }),
    );
    const without = createClient({ getOrder }, () => Promise.resolve({ status: 503, body: busy }));
    const input = { params: { orderId: 'o1' } };

    await expect(shaped.getOrder(input)).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      retryAfterSeconds: 7,
    });
    await expect(unshaped.getOrder(input)).rejects.toMatchObject({
      code: 'INTERNAL',
      retryAfterSeconds: 4,
    });
    await expect(without.getOrder(input)).rejects.toMatchObject({ retryAfterSeconds: undefined });
  });

  it('CR-18: an ApiError made without a Retry-After has none', () => {
    expect(new ApiError(0, 'NETWORK_ERROR', 'No answer.', undefined).retryAfterSeconds).toBe(
      undefined,
    );
  });
});

describe('the types of the client', () => {
  // Built in each test that uses them, not while the file is collected: a change that makes the
  // building throw then fails that test (docs/LESSONS.md §6).
  const clientFixtures = () => {
    const client = createClient(
      { getOrder, myOrders, placeOrder, catalogHome, search: fixtures().search },
      () => Promise.resolve({ status: 200, body: undefined }),
    );
    return { client };
  };

  it('AC-PLATFORM-15: take the input and give the answer as the contract says, without a cast', () => {
    const { client } = clientFixtures();
    expectTypeOf(client.getOrder).toBeCallableWith({ params: { orderId: '1' } });
    expectTypeOf(client.placeOrder).toBeCallableWith({ body: validOrder }, { idempotencyKey: 'k' });
    expectTypeOf(client.getOrder).returns.resolves.toEqualTypeOf<{
      orderId: string;
      status: string;
    }>();
    expectTypeOf(client.catalogHome).returns.resolves.toEqualTypeOf<{ banners: string[] }>();
    expectTypeOf(client.search).returns.resolves.toEqualTypeOf<{ ids: string[] }>();
  });

  it('AC-PLATFORM-15: a route with no part, or whose parts may all be left out, is called without an input', () => {
    const { client } = clientFixtures();
    expectTypeOf(client.catalogHome).toBeCallableWith();
    expectTypeOf(client.myOrders).toBeCallableWith();
    expectTypeOf(client.myOrders).toBeCallableWith({ query: { limit: 5 } });
    expectTypeOf(client.search).toBeCallableWith();
    expectTypeOf(client.search).toBeCallableWith({ query: { tags: ['a'], inStock: true } });
  });

  it('SR-036: a call that the contract does not allow does not compile', () => {
    const { client } = clientFixtures();
    // @ts-expect-error getOrder needs its params
    expect(() => client.getOrder()).toBeDefined();
    // @ts-expect-error a part that the route does not have
    expect(() => client.getOrder({ params: { orderId: '1' }, body: {} })).toBeDefined();
    // @ts-expect-error orderId is text
    expect(() => client.getOrder({ params: { orderId: 1 } })).toBeDefined();
    // @ts-expect-error the route has no such field
    expect(() => client.placeOrder({ body: { ...validOrder, role: 'admin' } })).toBeDefined();
    // @ts-expect-error placeOrder needs its body
    expect(() => client.placeOrder()).toBeDefined();
    // @ts-expect-error a query field that the route does not have
    expect(() => client.myOrders({ query: { page: 2 } })).toBeDefined();
    expect(orderRead.name).toBe('commerce.order.read');
  });
});

describe('createClient and buildRequest: the edges (RULES RT-22)', () => {
  // Built in each test that uses them, not while the file is collected: a change that makes the
  // building throw then fails that test (docs/LESSONS.md §6).
  const looseFixtures = () => {
    const loose = defineRoute({
      id: 'catalog.product.filter',
      method: 'GET',
      path: '/api/v1/catalog/filter',
      summary: 'Filter',
      apps: ['customer'],
      permission: 'public',
      rateLimit: 'read',
      query: { filter: unknown() },
      response: strictObject(
        { ok: boolean('ok must be true or false.') },
        'The answer has ok only.',
      ),
    });
    return { loose };
  };

  it('AC-PLATFORM-15: a missing item of a list is left out, like a missing value', () => {
    const { loose } = looseFixtures();
    expect(buildRequest(loose, { query: { filter: [undefined, 'x', null] } }).url).toBe(
      '/api/v1/catalog/filter?filter=x',
    );
  });

  it('CR-18: a 400 is an error answer too, the first status that is one', async () => {
    const { transport } = transportOf({
      status: 400,
      body: {
        error: { code: 'VALIDATION_FAILED', message: 'Wrong.', details: null, requestId: 'r1' },
      },
    });
    const client = createClient({ getOrder }, transport);
    await expect(client.getOrder({ params: { orderId: 'o1' } })).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
    });
  });

  it('AC-PLATFORM-15: a 204 gives nothing, whatever body came with it', async () => {
    const { transport } = transportOf({ status: 204, body: 'unexpected' });
    const client = createClient({ approvePayoutBatch }, transport);
    await expect(
      client.approvePayoutBatch(
        { params: { batchId: 'b1' }, body: { confirm: true } },
        { idempotencyKey: 'k' },
      ),
    ).resolves.toBeUndefined();
  });

  it('CR-18: an error answer that is not in the one shape says the server answered with something unexpected', async () => {
    const { transport } = transportOf({ status: 502, body: '<html>Bad gateway</html>' });
    const client = createClient({ getOrder }, transport);
    await expect(client.getOrder({ params: { orderId: 'o1' } })).rejects.toThrow(
      'The server answered with something unexpected.',
    );
  });
});
