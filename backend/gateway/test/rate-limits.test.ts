import { createMemoryCounter, type RateLimitCounter } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  buildRouteManifest,
  RATE_LIMIT_CLASSES,
  type ManifestEntry,
  type RateLimitClass,
} from '@beautinique/shared-contracts';
import { describe, expect, test } from 'vitest';

import {
  createRequestLimits,
  DEFAULT_RATE_LIMITS,
  RATE_LIMIT_PREFIX,
  rateLimitSettings,
  type RateLimitValues,
} from '../src/rate-limits.ts';
import { NO_LIMITS, testRoute } from './utils/gate.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// The manifest's entry of one route (the manifest is in its own order).
const entryOf = (route: ReturnType<typeof testRoute>): ManifestEntry =>
  buildRouteManifest([route])[0] as ManifestEntry;
const PUBLIC_READ = entryOf(testRoute('GET', '/api/v1/logs/open'));
const PUBLIC_WRITE = entryOf(testRoute('POST', '/api/v1/logs/open'));
const SIGNED_IN_WRITE = entryOf(testRoute('POST', '/api/v1/logs/mine', { session: true }));

const ACCOUNT = '64b000000000000000000001';

// A counter that can be taken out of reach, and that keeps the keys it was given.
function switchable(clock: { now(): Date }) {
  const memory = createMemoryCounter(clock);
  const state = { down: false, keys: [] as string[] };
  const counter: RateLimitCounter = {
    hit: (key, windowMs) => {
      if (state.down) return Promise.reject(new Error('Valkey is down'));
      state.keys.push(key);
      return memory.hit(key, windowMs);
    },
  };
  return { counter, state };
}

function setup(limits: RateLimitValues = DEFAULT_RATE_LIMITS) {
  const clock = createFakeClock(new Date('2026-12-09T10:00:00.000Z'));
  const shared = switchable(clock);
  const limiter = createRequestLimits({
    counter: shared.counter,
    local: createMemoryCounter(clock),
    limits,
  });
  return { clock, shared, limiter };
}

const small = (overrides: Partial<RateLimitValues>): RateLimitValues => ({
  ...DEFAULT_RATE_LIMITS,
  ...overrides,
});

const each = (limit: number, windowMs: number) =>
  Object.fromEntries(
    Object.keys(RATE_LIMIT_CLASSES).map((rateClass) => [rateClass, { limit, windowMs }]),
  ) as Record<RateLimitClass, { limit: number; windowMs: number }>;

describe("the gateway's rate limits (SR-008, D-492, ST-4)", () => {
  test("the settings' defaults are SR-008's examples, under their keys", () => {
    expect(rateLimitSettings.network.key).toBe('gateway.rateLimit.network');
    expect(rateLimitSettings.account.key).toBe('gateway.rateLimit.account');
    expect(rateLimitSettings.total.key).toBe('gateway.rateLimit.total');
    expect(rateLimitSettings.fallback.key).toBe('gateway.rateLimit.fallback');
    const both = {
      read: { limit: 300, windowMs: MINUTE },
      'sign-in': { limit: 20, windowMs: 10 * MINUTE },
      code: { limit: 5, windowMs: 10 * MINUTE },
      'payment-start': { limit: 10, windowMs: HOUR },
      'place-order': { limit: 5, windowMs: HOUR },
      review: { limit: 5, windowMs: DAY },
      report: { limit: 10, windowMs: DAY },
      claim: { limit: 3, windowMs: DAY },
      upload: { limit: 30, windowMs: DAY },
      'search-public': { limit: 60, windowMs: MINUTE },
      'delivery-code': { limit: 60, windowMs: MINUTE },
      export: { limit: 5, windowMs: HOUR },
      'client-error': { limit: 30, windowMs: MINUTE },
      // "Send test push" (D-508).
      'push-test': { limit: 6, windowMs: HOUR },
    };
    expect(DEFAULT_RATE_LIMITS).toEqual({
      network: { ...both, write: { limit: 120, windowMs: MINUTE } },
      account: { ...both, write: { limit: 60, windowMs: MINUTE } },
      total: { limit: 600, windowMs: MINUTE },
      fallback: { limit: 60, windowMs: MINUTE },
    });
    for (const setting of Object.values(rateLimitSettings)) {
      expect(setting.schema.safeParse(setting.defaultValue).success).toBe(true);
      expect(setting.description).toMatch(/\S/);
    }
    expect(RATE_LIMIT_PREFIX).toBe('bq:gateway:rl:');
  });

  test('the settings say what is wrong in their own words', () => {
    const messages = (
      schema: { safeParse(value: unknown): { error?: { issues: { message: string }[] } } },
      value: unknown,
    ) => schema.safeParse(value).error?.issues.map((issue) => issue.message);
    const { network, total } = rateLimitSettings;
    expect(messages(total.schema, { limit: 0, windowMs: MINUTE })).toEqual([
      'limit must be at least 1.',
    ]);
    expect(messages(total.schema, { limit: 1.5, windowMs: MINUTE })).toEqual([
      'limit must be a whole number.',
    ]);
    expect(messages(total.schema, { limit: 1, windowMs: 0 })).toEqual([
      'windowMs must be at least 1.',
    ]);
    expect(messages(total.schema, { limit: 1, windowMs: 'a' })).toEqual([
      'windowMs must be a whole number.',
    ]);
    expect(messages(total.schema, { limit: 1, windowMs: 1, more: 1 })).toEqual([
      'A limit is { limit, windowMs }.',
    ]);
    expect(
      messages(network.schema, { ...network.defaultValue, other: { limit: 1, windowMs: 1 } }),
    ).toEqual(['The limits are one for each class of route, and no other key.']);
  });

  test('all of /api from one network: the 601st in a minute is a 429 with the seconds left', async () => {
    const { clock, limiter } = setup();
    for (let at = 0; at < 600; at += 1) {
      expect(await limiter.byNetwork(undefined, '203.0.113.7')).toBeUndefined();
    }
    clock.advance(15_000);
    const refused = await limiter.byNetwork(PUBLIC_READ, '203.0.113.7');
    expect(refused).toMatchObject({ status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 45 });
    // Another network has its own count; the same /64 shares one.
    expect(await limiter.byNetwork(undefined, '203.0.113.8')).toBeUndefined();
    clock.advance(45_000);
    expect(await limiter.byNetwork(undefined, '203.0.113.7')).toBeUndefined();
  });

  test('IPv6: every address of one /64 is one network', async () => {
    const { limiter } = setup(small({ total: { limit: 2, windowMs: MINUTE } }));
    expect(await limiter.byNetwork(undefined, '2001:db8:1:2::1')).toBeUndefined();
    expect(await limiter.byNetwork(undefined, '2001:db8:1:2:ffff::9')).toBeUndefined();
    expect(await limiter.byNetwork(undefined, '2001:db8:1:2::3')).toMatchObject({ status: 429 });
    expect(await limiter.byNetwork(undefined, '2001:db8:1:3::1')).toBeUndefined();
  });

  test('a route with no session is counted by the network in its class; a signed-in one is not, before the session', async () => {
    const { shared, limiter } = setup(small({ network: each(1, MINUTE) }));
    expect(await limiter.byNetwork(PUBLIC_WRITE, '203.0.113.7')).toBeUndefined();
    expect(await limiter.byNetwork(PUBLIC_WRITE, '203.0.113.7')).toMatchObject({ status: 429 });
    // Its class has its own count.
    expect(await limiter.byNetwork(PUBLIC_READ, '203.0.113.7')).toBeUndefined();
    expect(await limiter.byNetwork(SIGNED_IN_WRITE, '203.0.113.7')).toBeUndefined();
    expect(await limiter.byNetwork(SIGNED_IN_WRITE, '203.0.113.7')).toBeUndefined();
    expect(shared.state.keys).toEqual([
      'read:api:203.0.113.7',
      'write:ip:203.0.113.7',
      'read:api:203.0.113.7',
      'write:ip:203.0.113.7',
      'read:api:203.0.113.7',
      'read:ip:203.0.113.7',
      'read:api:203.0.113.7',
      'read:api:203.0.113.7',
    ]);
  });

  test('a network over its total is not counted in the class as well', async () => {
    const { shared, limiter } = setup(small({ total: { limit: 1, windowMs: MINUTE } }));
    await limiter.byNetwork(PUBLIC_WRITE, '203.0.113.7');
    shared.state.keys.length = 0;
    expect(await limiter.byNetwork(PUBLIC_WRITE, '203.0.113.7')).toMatchObject({ status: 429 });
    expect(shared.state.keys).toEqual(['read:api:203.0.113.7']);
  });

  test("a signed-in route is counted by the account in its class, with the account's limit", async () => {
    const { shared, limiter } = setup();
    for (let at = 0; at < 60; at += 1) {
      expect(await limiter.byAccount(SIGNED_IN_WRITE, ACCOUNT)).toBeUndefined();
    }
    expect(await limiter.byAccount(SIGNED_IN_WRITE, ACCOUNT)).toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      retryAfterSeconds: 60,
    });
    expect(await limiter.byAccount(SIGNED_IN_WRITE, '64b000000000000000000002')).toBeUndefined();
    expect(shared.state.keys.at(-1)).toBe('write:account:64b000000000000000000002');
  });

  test('Valkey out of reach: a class that stops is a 503, one that goes on has the small limit of the process', async () => {
    const signIn: ManifestEntry = {
      ...entryOf(testRoute('POST', '/api/v1/logs/sign-in')),
      rateLimit: 'sign-in',
    };
    const { shared, limiter } = setup(small({ total: { limit: 1_000, windowMs: MINUTE } }));
    shared.state.down = true;
    expect(await limiter.byNetwork(signIn, '203.0.113.7')).toMatchObject({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      retryAfterSeconds: 5,
    });
    for (let at = 0; at < 60; at += 1) {
      expect(await limiter.byAccount(SIGNED_IN_WRITE, ACCOUNT)).toBeUndefined();
    }
    expect(await limiter.byAccount(SIGNED_IN_WRITE, ACCOUNT)).toMatchObject({ status: 429 });
  });

  test('Valkey out of reach: the total of a network keeps its own limit, counted by the process (D-492)', async () => {
    const { shared, limiter } = setup();
    shared.state.down = true;
    for (let at = 0; at < 600; at += 1) {
      expect(await limiter.byNetwork(SIGNED_IN_WRITE, '203.0.113.7')).toBeUndefined();
    }
    expect(await limiter.byNetwork(SIGNED_IN_WRITE, '203.0.113.7')).toMatchObject({ status: 429 });
  });

  test('no limits: every request goes on', async () => {
    expect(await NO_LIMITS.byNetwork(PUBLIC_READ, '203.0.113.7')).toBeUndefined();
    expect(await NO_LIMITS.byAccount(SIGNED_IN_WRITE, ACCOUNT)).toBeUndefined();
  });
});
