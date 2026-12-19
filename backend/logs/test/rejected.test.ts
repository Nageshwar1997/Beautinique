import { describe, expect, test } from 'vitest';

import { createRejectedCounter, MANY_NETWORKS } from '../src/rejected.ts';
import { lineOf } from './utils/lines.ts';

const at = (second: number, minute = 0) =>
  `2026-12-01T10:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}.000Z`;

describe('the count of SR-105 (D-406)', () => {
  test('a request line is always written and never counted', () => {
    const counter = createRejectedCounter({ limit: 1 });
    for (let i = 0; i < 5; i += 1) {
      expect(counter.admit(lineOf())).toEqual({ write: true, summaries: [] });
    }
    expect(counter.drain()).toEqual([]);
  });

  test('a network writes its lines up to the limit in a minute, then only a count of them', () => {
    const counter = createRejectedCounter({ limit: 2 });
    const rejected = (second: number) =>
      lineOf({ kind: 'rejected', route: '/unknown', status: 403, at: at(second) });

    expect(counter.admit(rejected(1)).write).toBe(true);
    expect(counter.admit(rejected(2)).write).toBe(true);
    expect(counter.admit(rejected(3)).write).toBe(false);
    expect(counter.admit(rejected(9)).write).toBe(false);

    expect(counter.drain()).toEqual([
      {
        kind: 'summary',
        of: 'rejected',
        network: '203.0.113.7',
        route: '/unknown',
        count: 2,
        firstAt: at(3),
        lastAt: at(9),
      },
    ]);
    expect(counter.drain()).toEqual([]);
  });

  test('the limit is for each network; an IPv6 /64 is one network', () => {
    const counter = createRejectedCounter({ limit: 1 });
    const wake = (ip: string) => lineOf({ kind: 'wake', route: '/wake', status: 204, ip });

    expect(counter.admit(wake('2001:db8:1:2::a')).write).toBe(true);
    expect(counter.admit(wake('2001:db8:1:2::b')).write).toBe(false);
    expect(counter.admit(wake('2001:db8:1:3::a')).write).toBe(true);
    expect(counter.drain()).toEqual([
      expect.objectContaining({ of: 'wake', network: '2001:db8:1:2::/64', count: 1 }),
    ]);
  });

  test('each route over the limit has its own count', () => {
    const counter = createRejectedCounter({ limit: 1 });
    counter.admit(lineOf({ kind: 'rejected', route: '/a' }));
    counter.admit(lineOf({ kind: 'rejected', route: '/a' }));
    counter.admit(lineOf({ kind: 'rejected', route: '/b' }));
    counter.admit(lineOf({ kind: 'wake', route: '/wake' }));
    counter.admit(lineOf({ kind: 'ping', route: '/ping' }));

    expect(counter.drain().map(({ of, route, count }) => ({ of, route, count }))).toEqual([
      { of: 'rejected', route: '/a', count: 1 },
      { of: 'rejected', route: '/b', count: 1 },
      { of: 'wake', route: '/wake', count: 1 },
      { of: 'ping', route: '/ping', count: 1 },
    ]);
  });

  test("a new minute gives the last minute's counts, and starts again", () => {
    const counter = createRejectedCounter({ limit: 1 });
    const rejected = (second: number, minute: number) =>
      lineOf({ kind: 'rejected', route: '/x', at: at(second, minute) });

    counter.admit(rejected(1, 0));
    counter.admit(rejected(2, 0));
    const next = counter.admit(rejected(1, 1));

    expect(next.write).toBe(true);
    expect(next.summaries).toEqual([expect.objectContaining({ count: 1, lastAt: at(2, 0) })]);
    expect(counter.drain()).toEqual([]);
  });

  test('past the most networks, a new one is only counted, with the others that came then', () => {
    const counter = createRejectedCounter({ limit: 5, networksMax: 2 });
    const from = (ip: string) => lineOf({ kind: 'rejected', route: '/x', ip });

    expect(counter.admit(from('198.51.100.1')).write).toBe(true);
    expect(counter.admit(from('198.51.100.2')).write).toBe(true);
    expect(counter.admit(from('198.51.100.3')).write).toBe(false);
    expect(counter.admit(from('198.51.100.4')).write).toBe(false);
    // A network already counted still writes.
    expect(counter.admit(from('198.51.100.1')).write).toBe(true);

    expect(counter.drain()).toEqual([
      expect.objectContaining({ network: MANY_NETWORKS, count: 2 }),
    ]);
  });

  test('the limit is 100 a minute when not told', () => {
    const counter = createRejectedCounter();
    const results = Array.from(
      { length: 101 },
      () => counter.admit(lineOf({ kind: 'wake', route: '/wake' })).write,
    );
    expect(results.filter(Boolean)).toHaveLength(100);
    expect(results.at(-1)).toBe(false);
  });
});
