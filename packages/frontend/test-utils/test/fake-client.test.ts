import { describe, expect, it } from 'vitest';

import { fakeApiClient } from '../src/fake-client.ts';

const ROUTES = { list: { id: 'demo.item.list' }, save: { id: 'demo.item.save' } } as const;

/** What the tests call of the client's shape. */
interface Method {
  (input?: unknown, options?: { background?: boolean }): Promise<unknown>;
  route: { id: string };
  routeKey: unknown[];
  key: (input?: unknown) => unknown[];
  query: (input?: unknown) => { queryKey: unknown[]; queryFn: () => Promise<unknown> };
  mutation: () => { mutationKey: unknown[]; mutationFn: Method };
}
const clientOf = (fake: { client: unknown }) => fake.client as Record<keyof typeof ROUTES, Method>;

describe('the fake API client', () => {
  it('answers a call with its reply and keeps the input', async () => {
    const fake = fakeApiClient(ROUTES, {
      list: () => ({ items: [1] }),
      save: ({ body }: { body: string }) => Promise.resolve(`saved ${body}`),
    });
    const { list, save } = clientOf(fake);
    expect(await list()).toEqual({ items: [1] });
    expect(await save({ body: 'a' })).toBe('saved a');
    expect(await save.mutation().mutationFn({ body: 'b' })).toBe('saved b');
    expect(fake.inputs('list')).toEqual([undefined]);
    expect(fake.inputs('save')).toEqual([{ body: 'a' }, { body: 'b' }]);
  });

  it('gives its queries keys under the route, so a refresh of the route reads them all again', async () => {
    const fake = fakeApiClient(ROUTES, { list: () => 'first' });
    const { list } = clientOf(fake);
    const query = list.query({ params: { id: '7' } });
    expect(query.queryKey).toEqual([...list.routeKey, { params: { id: '7' } }]);
    expect(list.key()).toEqual([...list.routeKey, null]);
    expect(list.mutation().mutationKey).toEqual(list.routeKey);
    expect(list.route).toBe(ROUTES.list);
    expect(await query.queryFn()).toBe('first');
    fake.reply('list', () => 'second');
    expect(await query.queryFn()).toBe('second');
  });

  it("tells a read behind the page from the person's own act (SR-094)", async () => {
    const fake = fakeApiClient(ROUTES, { list: () => 'a page' });
    const { list } = clientOf(fake);
    await list(undefined, { background: true });
    await list();
    // What a mutation's function is given besides its input is not an option of the call.
    await list.mutation().mutationFn(undefined, { background: true });
    expect(fake.inBackground('list')).toEqual([true, false, false]);
  });

  it('says which route has no answer', async () => {
    const fake = fakeApiClient(ROUTES);
    await expect(clientOf(fake).save()).rejects.toThrow('No answer was given for save.');
  });
});
