import { createFakeClock } from '@beautinique/shared-clock';
import { MutationObserver, onlineManager } from '@tanstack/react-query';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import {
  createApiClient,
  createQueryClient,
  DEFAULT_STALE_TIME_MS,
  prefetch,
  resetApiState,
  serviceKey,
} from '../src/index.ts';
import { networkError } from '../src/errors.ts';
import { refreshSession, ROUTES } from './utils/routes.ts';
import { startServer, type TestServer } from './utils/server.ts';

const ORDER = { orderId: 'o1', status: 'placed' };

let server: TestServer | undefined;

afterEach(async () => {
  onlineManager.setOnline(true);
  await server?.close();
  server = undefined;
});

async function setUp() {
  server = await startServer((entry) => {
    if (entry.method === 'GET' && entry.url.startsWith('/api/v1/commerce/orders/')) {
      return { json: ORDER };
    }
    if (entry.method === 'GET') return { json: { count: 2 } };
    return { status: 201, json: ORDER };
  });
  const api = createApiClient({
    app: 'customer',
    appVersion: '1.4.0',
    routes: ROUTES,
    baseUrl: server.url,
    clock: createFakeClock(new Date('2026-12-01T10:00:00Z')),
  });
  return { api, seen: server.seen, queryClient: createQueryClient() };
}

describe('the query keys (§5 rule 13)', () => {
  it('are the service, the route and the input, the same for the same input', async () => {
    const { api } = await setUp();

    expect(api.getOrder.key({ params: { orderId: 'o1' } })).toEqual([
      'commerce',
      'commerce.order.get',
      { params: { orderId: 'o1' } },
    ]);
    expect(api.myOrders.key()).toEqual(['commerce', 'commerce.order.mine', {}]);
    expect(api.getOrder.routeKey).toEqual(['commerce', 'commerce.order.get']);
    expect(serviceKey('commerce')).toEqual(['commerce']);
    expect(api.getOrder.route).toBe(ROUTES.getOrder);
  });

  it('invalidate one route, or a whole service', async () => {
    const { api, queryClient, seen } = await setUp();
    await queryClient.query(api.getOrder.query({ params: { orderId: 'o1' } }));
    await queryClient.query(api.myOrders.query());

    await queryClient.invalidateQueries({ queryKey: api.myOrders.routeKey });
    expect(queryClient.getQueryState(api.myOrders.key())?.isInvalidated).toBe(true);
    expect(
      queryClient.getQueryState(api.getOrder.key({ params: { orderId: 'o1' } }))?.isInvalidated,
    ).toBe(false);

    await queryClient.invalidateQueries({ queryKey: serviceKey('commerce') });
    expect(
      queryClient.getQueryState(api.getOrder.key({ params: { orderId: 'o1' } }))?.isInvalidated,
    ).toBe(true);
    expect(seen.length).toBeGreaterThanOrEqual(2);
  });
});

describe('query(): the options for useQuery', () => {
  it('loads the answer, typed from the contract', async () => {
    const { api, queryClient } = await setUp();
    const options = api.getOrder.query({ params: { orderId: 'o1' } });

    const order = await queryClient.query(options);
    expect(order).toEqual(ORDER);
    expectTypeOf(order).toEqualTypeOf<{ orderId: string; status: string }>();
  });

  it("SR-094: the first load is the user's own; loading it again is background", async () => {
    const { api, queryClient, seen } = await setUp();
    const options = api.getOrder.query({ params: { orderId: 'o1' } });

    await queryClient.query(options);
    await queryClient.refetchQueries({ queryKey: options.queryKey });
    expect(seen.map((entry) => entry.headers['x-activity'])).toEqual([undefined, 'background']);
  });

  it('SR-094: a prefetch is background', async () => {
    const { api, queryClient, seen } = await setUp();

    await prefetch(queryClient, api.getOrder.query({ params: { orderId: 'o1' } }));
    expect(seen[0]?.headers['x-activity']).toBe('background');
    expect(queryClient.getQueryData(api.getOrder.key({ params: { orderId: 'o1' } }))).toEqual(
      ORDER,
    );
  });

  it('a prefetch that fails is quiet, and leaves no answer', async () => {
    server = await startServer(() => ({
      status: 404,
      json: { error: { code: 'NOT_FOUND', message: 'No.', details: null, requestId: 'r' } },
    }));
    const api = createApiClient({
      app: 'customer',
      appVersion: '1',
      routes: ROUTES,
      baseUrl: server.url,
    });
    const queryClient = createQueryClient();

    await expect(
      prefetch(queryClient, api.getOrder.query({ params: { orderId: 'o9' } })),
    ).resolves.toBeUndefined();
    expect(
      queryClient.getQueryData(api.getOrder.key({ params: { orderId: 'o9' } })),
    ).toBeUndefined();
  });

  it('passes the signal on, so a query that is cancelled stops its call', async () => {
    const { api } = await setUp();
    const controller = new AbortController();
    controller.abort();
    const options = api.getOrder.query({ params: { orderId: 'o1' } });

    await expect(
      options.queryFn({
        queryKey: options.queryKey,
        signal: controller.signal,
        meta: undefined,
        client: createQueryClient(),
      }),
    ).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('is only for a GET', async () => {
    const { api } = await setUp();

    expect(() => api.placeOrder.query({ body: { addressId: 'a1' } })).toThrow(
      'The route commerce.order.place is not a GET: use its mutation().',
    );
  });
});

describe('mutation(): the options for useMutation', () => {
  it('sends a new idempotency key for every mutate, a UUIDv7', async () => {
    const { api, seen } = await setUp();
    const { mutationFn, mutationKey } = api.placeOrder.mutation();

    await mutationFn({ body: { addressId: 'a1' } });
    await mutationFn({ body: { addressId: 'a1' } });
    const keys = seen.map((entry) => entry.headers['idempotency-key']);
    expect(keys[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(keys[0]).not.toBe(keys[1]);
    expect(mutationKey).toEqual(['commerce', 'commerce.order.place']);
  });

  it('keeps the key it is given, for "Try again" of the same action', async () => {
    const { api, seen } = await setUp();
    const key = '0192f0c1-0000-7000-8000-000000000001';

    await api.placeOrder.mutation().mutationFn({ body: { addressId: 'a1' }, idempotencyKey: key });
    expect(seen[0]?.headers['idempotency-key']).toBe(key);
    expect(seen[0]?.body).toBe('{"addressId":"a1"}');
  });

  it('sends no key for a route that takes none', async () => {
    server = await startServer(() => ({ status: 204 }));
    const api = createApiClient({
      app: 'customer',
      appVersion: '1',
      routes: ROUTES,
      baseUrl: server.url,
    });

    await api.cancelOrder.mutation().mutationFn({ params: { orderId: 'o1' }, idempotencyKey: 'k' });
    expect(server.seen[0]?.headers['idempotency-key']).toBeUndefined();
  });

  it('without a network fails at once, and nothing goes out once it is back (DS-6.8)', async () => {
    const { api, queryClient, seen } = await setUp();
    queryClient.mount();
    const states: string[] = [];
    const observer = new MutationObserver(queryClient, {
      ...api.placeOrder.mutation(),
      // The browser has no network: no call gets through until it is back.
      mutationFn: (variables: { body: { addressId: string } }) =>
        onlineManager.isOnline()
          ? api.placeOrder.mutation().mutationFn(variables)
          : Promise.reject(networkError()),
    });
    const stop = observer.subscribe((state) => {
      states.push(state.isPaused ? 'paused' : state.status);
    });
    onlineManager.setOnline(false);
    const pressed = observer.mutate({ body: { addressId: 'a1' } }).catch((error: unknown) => error);
    await vi.waitFor(() => {
      expect(states.at(-1)).toBe('error');
    });
    expect(await pressed).toMatchObject({ code: 'NETWORK_ERROR' });
    expect(states).not.toContain('paused');

    onlineManager.setOnline(true);
    await queryClient.resumePausedMutations();
    expect(seen).toEqual([]);
    stop();
    queryClient.unmount();
  });

  it('is not for a GET', async () => {
    const { api } = await setUp();

    expect(() => api.getOrder.mutation()).toThrow(
      'The route commerce.order.get is a GET: use its query().',
    );
  });
});

describe('createQueryClient and resetApiState (SR-095)', () => {
  it('turns off the query retry, keeps answers fresh 30 s and stops polling in a hidden tab', () => {
    const defaults = createQueryClient().getDefaultOptions();

    expect(defaults.queries).toMatchObject({
      retry: false,
      staleTime: DEFAULT_STALE_TIME_MS,
      refetchIntervalInBackground: false,
    });
    expect(DEFAULT_STALE_TIME_MS).toBe(30_000);
    expect(defaults.mutations).toMatchObject({ retry: false });
  });

  it('forgets every answer', async () => {
    const { api, queryClient } = await setUp();
    await queryClient.query(api.getOrder.query({ params: { orderId: 'o1' } }));

    await resetApiState(queryClient);
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });
});

describe('the client', () => {
  it("calls the app's own host when no origin is given: in Node there is none, a fault of the setup", async () => {
    const api = createApiClient({
      app: 'customer',
      appVersion: '1',
      routes: ROUTES,
      sleep: () => Promise.resolve(),
    });

    await expect(api.getOrder({ params: { orderId: 'o1' } })).rejects.toThrow('Invalid URL');
  });

  it('a mutate with no variables sends the route as it is', async () => {
    server = await startServer(() => ({ status: 204 }));
    const api = createApiClient({
      app: 'customer',
      appVersion: '1',
      routes: { refreshSession },
      baseUrl: server.url,
    });

    await api.refreshSession.mutation().mutationFn(undefined as never);
    expect(server.seen[0]).toMatchObject({ method: 'POST', url: refreshSession.path, body: '' });
  });

  it('is made once and cannot be changed', async () => {
    const { api } = await setUp();

    expect(Object.isFrozen(api)).toBe(true);
    expect(Object.isFrozen(api.getOrder)).toBe(true);
    expect(Object.keys(api)).toEqual(Object.keys(ROUTES));
  });
});
