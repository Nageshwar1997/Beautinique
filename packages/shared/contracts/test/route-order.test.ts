import { describe, expect, it } from 'vitest';
import { string, unknown } from 'zod';

import { buildOpenApi, buildRouteManifest, defineRoute, type HttpMethod } from '../src/index.ts';

// A route of catalog at a path, with a `:id` part when the path has one.
function routeAt(path: `/api/v1/catalog/${string}`, method: HttpMethod, id: string) {
  return defineRoute({
    id: `catalog.place.${id}`,
    method,
    path,
    summary: 'A place of the catalog',
    apps: ['customer'],
    permission: 'public',
    rateLimit: 'read',
    ...(path.includes(':id') ? { params: { id: string('id is required.') } } : {}),
    response: unknown(),
  });
}

// In a laptop's en-IN, `:` comes before `1`; in a Linux runner's `LANG=C`, and by code units, after.
// Made in each test, not while the file is collected: a change that makes it throw then fails the
// test (docs/LESSONS.md §6).
const routesOf = () => [
  routeAt('/api/v1/catalog/items', 'GET', 'items'),
  routeAt('/api/v1/catalog/:id', 'POST', 'change'),
  routeAt('/api/v1/catalog/:id', 'GET', 'get'),
  routeAt('/api/v1/catalog/1', 'GET', 'one'),
  routeAt('/api/v1/catalog/:id', 'DELETE', 'remove'),
];
const ORDER = [
  'GET /api/v1/catalog/1',
  'DELETE /api/v1/catalog/:id',
  'GET /api/v1/catalog/:id',
  'POST /api/v1/catalog/:id',
  'GET /api/v1/catalog/items',
];

describe('the order of the routes (AC-PLATFORM-15)', () => {
  it('CR-12: the manifest goes by the code units of the path, then of the method, whatever the language of the machine', () => {
    const routes = routesOf();
    const order = buildRouteManifest(routes).map((entry) => `${entry.method} ${entry.path}`);
    expect(order).toEqual(ORDER);
    // The order of the language would differ: the test does not pass by chance of the laptop.
    expect(new Intl.Collator('en-IN').compare('/api/v1/catalog/1', '/api/v1/catalog/:id')).toBe(1);
    expect(buildRouteManifest([...routes].reverse()).map((entry) => entry.id)).toEqual(
      buildRouteManifest(routes).map((entry) => entry.id),
    );
  });

  it('CR-12: the OpenAPI paths and methods are in the same order', () => {
    const { paths } = buildOpenApi(routesOf(), { title: 'Catalog', version: '1.0.0' });
    expect(Object.keys(paths)).toEqual([
      '/api/v1/catalog/1',
      '/api/v1/catalog/{id}',
      '/api/v1/catalog/items',
    ]);
    expect(Object.keys(paths['/api/v1/catalog/{id}'] ?? {})).toEqual(['delete', 'get', 'post']);
  });
});
