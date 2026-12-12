import type { Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, test } from 'vitest';

import {
  createSessionCache,
  noSessionCache,
  SESSION_CACHE_PREFIX,
  SESSION_CACHE_TTL_MS,
  SESSION_MARK_TTL_MS,
  type CacheClient,
} from '../src/session-cache.ts';
import { TOKEN_MAX_LENGTH, unverifiedSubjectOf } from '../src/tokens.ts';

const START = new Date('2026-12-09T10:00:00.000Z');
const SESSION = '64b000000000000000000002';
const ACCOUNT = '64b000000000000000000001';

const ACTOR: Actor = {
  accountId: ACCOUNT,
  personId: 'per-1',
  app: 'master',
  sessionId: SESSION,
  deviceId: 'dev-1',
  authenticator: true,
  grants: [],
};

// A token's shape: only its claims are read here, never checked (identity has checked it).
function tokenOf(sessionId = SESSION, accountId = ACCOUNT, salt = 'a'): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims = {
    iss: 'beautinique-identity',
    aud: 'master',
    sub: accountId,
    sid: sessionId,
    iat: 1,
    nbf: 1,
    exp: 2,
  };
  return `${part({ alg: 'ES256', typ: 'at+jwt', kid: 'k' })}.${part(claims)}.${salt}`;
}

// Valkey as the cache uses it: MGET and SET with PX, on the fake clock.
function memoryValkey(clock: { now(): Date }) {
  const store = new Map<string, { value: string; until: number }>();
  const state = { failSet: false, failGet: false, gets: 0, sets: [] as string[] };
  const live = (key: string) => {
    const found = store.get(key);
    if (found === undefined || clock.now().getTime() >= found.until) return null;
    return found.value;
  };
  const client: CacheClient = {
    mget: (...keys) => {
      state.gets += 1;
      if (state.failGet) return Promise.reject(new Error('Valkey is down'));
      return Promise.resolve(keys.map(live));
    },
    set: (key: string, value: string, mode: string, ms: number) => {
      if (state.failSet) return Promise.reject(new Error('Valkey is down'));
      // Every key of the cache ends on its own: one with no end would outlive what it says.
      if (mode !== 'PX') return Promise.reject(new Error(`A key was set with ${mode}.`));
      state.sets.push(key);
      store.set(key, { value, until: clock.now().getTime() + ms });
      return Promise.resolve('OK');
    },
  };
  return { client, store, state };
}

function setup() {
  const clock = createFakeClock(START);
  const valkey = memoryValkey(clock);
  const failures: unknown[] = [];
  const cache = createSessionCache({
    client: valkey.client,
    clock,
    onFailure: (error) => failures.push(error),
  });
  return { clock, valkey, cache, failures };
}

const LONG = START.getTime() + 15 * 60_000;

describe("identity's session cache (D-492, Q-420, TASK 08 §3.12)", () => {
  test('a minute, a mark that lives twice that, and keys of their own prefix', () => {
    expect(SESSION_CACHE_TTL_MS).toBe(60_000);
    expect(SESSION_MARK_TTL_MS).toBe(120_000);
    expect(SESSION_CACHE_PREFIX).toBe('bq:identity:');
  });

  test('the actor kept for a token comes back for that same token, for 60 s and no longer', async () => {
    const { clock, valkey, cache } = setup();
    const token = tokenOf();
    const first = await cache.lookup(token);
    expect(first.hit).toBeUndefined();
    await first.keep({ actor: ACTOR, lastActiveAt: START.getTime() }, LONG);
    expect(valkey.state.sets).toEqual([`bq:identity:session:${SESSION}`]);
    // No personal data: ids, grants and the token's hash only.
    expect(valkey.store.get(`bq:identity:session:${SESSION}`)?.value).not.toContain(token);

    expect((await cache.lookup(token)).hit).toEqual({
      actor: ACTOR,
      lastActiveAt: START.getTime(),
    });
    clock.advance(SESSION_CACHE_TTL_MS - 1);
    expect((await cache.lookup(token)).hit?.actor).toEqual(ACTOR);
    clock.advance(1);
    expect((await cache.lookup(token)).hit).toBeUndefined();
  });

  test('an entry lasts no longer than the token or the session that it was given', async () => {
    const { clock, cache } = setup();
    const token = tokenOf();
    await (
      await cache.lookup(token)
    ).keep({ actor: ACTOR, lastActiveAt: 0 }, START.getTime() + 5_000);
    clock.advance(4_999);
    expect((await cache.lookup(token)).hit).toBeDefined();
    clock.advance(1);
    expect((await cache.lookup(token)).hit).toBeUndefined();

    const { valkey: gone, cache: other } = setup();
    await (await other.lookup(token)).keep({ actor: ACTOR, lastActiveAt: 0 }, START.getTime());
    expect(gone.state.sets).toEqual([]);
  });

  test('SR-031: another token of the same session, or one that is not a token, finds nothing', async () => {
    const { valkey, cache } = setup();
    await (await cache.lookup(tokenOf())).keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
    expect((await cache.lookup(tokenOf(SESSION, ACCOUNT, 'b'))).hit).toBeUndefined();
    // A token that names the session with another account reads that account's mark: still no hit.
    expect((await cache.lookup(tokenOf(SESSION, '64b000000000000000000009'))).hit).toBeUndefined();
    const gets = valkey.state.gets;
    for (const wrong of ['', 'a.b', 'x'.repeat(5_000), 'a.b.c']) {
      expect((await cache.lookup(wrong)).hit, wrong).toBeUndefined();
    }
    expect(valkey.state.gets).toBe(gets);
  });

  test('SR-029: the session ended or stepped up, or every session of its account changed: the entry is no longer good', async () => {
    for (const forget of [
      (cache: ReturnType<typeof setup>['cache']) => cache.forgetSessions([SESSION]),
      (cache: ReturnType<typeof setup>['cache']) => cache.forgetAccounts([ACCOUNT]),
    ]) {
      const { cache } = setup();
      const token = tokenOf();
      await (await cache.lookup(token)).keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
      await forget(cache);
      expect((await cache.lookup(token)).hit).toBeUndefined();
      // Kept again after the change, under the new mark, it is good again.
      await (await cache.lookup(token)).keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
      expect((await cache.lookup(token)).hit).toBeDefined();
    }
  });

  test('each session and each account has a mark of its own, under the prefix', async () => {
    const OTHER_SESSION = '64b000000000000000000003';
    const OTHER_ACCOUNT = '64b000000000000000000004';
    const { valkey, cache } = setup();
    const tokens = [tokenOf(), tokenOf(OTHER_SESSION), tokenOf(SESSION, OTHER_ACCOUNT, 'c')];
    for (const token of tokens) {
      await (await cache.lookup(token)).keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
    }
    // The last token names this session with another account: it took this session's entry.
    await (await cache.lookup(tokens[0] as string)).keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
    valkey.state.sets.length = 0;

    await cache.forgetSessions([OTHER_SESSION]);
    expect(valkey.state.sets).toEqual([`bq:identity:session-mark:${OTHER_SESSION}`]);
    expect((await cache.lookup(tokens[1] as string)).hit).toBeUndefined();
    expect((await cache.lookup(tokens[0] as string)).hit).toBeDefined();

    await cache.forgetAccounts([OTHER_ACCOUNT]);
    expect(valkey.state.sets.at(-1)).toBe(`bq:identity:account-mark:${OTHER_ACCOUNT}`);
    expect((await cache.lookup(tokens[0] as string)).hit).toBeDefined();
  });

  test('a token as long as a token can be is read; a longer one is not', async () => {
    const { valkey, cache } = setup();
    const short = tokenOf(SESSION, ACCOUNT, '');
    const longest = tokenOf(SESSION, ACCOUNT, 'a'.repeat(TOKEN_MAX_LENGTH - short.length));
    expect(longest).toHaveLength(TOKEN_MAX_LENGTH);
    expect(unverifiedSubjectOf(longest)).toEqual({ sessionId: SESSION, accountId: ACCOUNT });
    expect(unverifiedSubjectOf(`${longest}a`)).toBeUndefined();
    await (await cache.lookup(longest)).keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
    expect((await cache.lookup(longest)).hit).toBeDefined();
    const gets = valkey.state.gets;
    expect((await cache.lookup(`${longest}a`)).hit).toBeUndefined();
    expect(valkey.state.gets).toBe(gets);
  });

  test('a change while the database is read: what the read keeps after it is not good', async () => {
    const { cache } = setup();
    const token = tokenOf();
    const lookup = await cache.lookup(token);
    // The session ends between the read of the cache and the keeping of the database's answer.
    await cache.forgetSessions([SESSION]);
    await lookup.keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
    expect((await cache.lookup(token)).hit).toBeUndefined();
  });

  test('a check that took a minute is not kept', async () => {
    const { clock, valkey, cache } = setup();
    const lookup = await cache.lookup(tokenOf());
    clock.advance(SESSION_MARK_TTL_MS - SESSION_CACHE_TTL_MS);
    await lookup.keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
    expect(valkey.state.sets).toEqual([]);
  });

  test('D-477: a process after a restart takes nothing that the one before kept', async () => {
    const clock = createFakeClock(START);
    const valkey = memoryValkey(clock);
    const before = createSessionCache({ client: valkey.client, clock, onFailure: () => undefined });
    const token = tokenOf();
    await (await before.lookup(token)).keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
    const after = createSessionCache({ client: valkey.client, clock, onFailure: () => undefined });
    expect((await after.lookup(token)).hit).toBeUndefined();
  });

  test('Valkey that cannot be read, or holds no entry of ours, sends the check to the database', async () => {
    const { valkey, cache } = setup();
    const token = tokenOf();
    valkey.state.failGet = true;
    expect((await cache.lookup(token)).hit).toBeUndefined();
    valkey.state.failGet = false;
    valkey.store.set(`bq:identity:session:${SESSION}`, { value: 'not json', until: Infinity });
    expect((await cache.lookup(token)).hit).toBeUndefined();
    valkey.store.set(`bq:identity:session:${SESSION}`, { value: '{"actor":1}', until: Infinity });
    expect((await cache.lookup(token)).hit).toBeUndefined();
  });

  test('SR-029: a mark that Valkey did not take leaves the cache alone in this process for a minute', async () => {
    const { clock, valkey, cache, failures } = setup();
    const token = tokenOf();
    await (await cache.lookup(token)).keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
    valkey.state.failSet = true;
    await cache.forgetSessions([SESSION]);
    expect(failures).toEqual([new Error('Valkey is down')]);
    valkey.state.failSet = false;

    // The entry is still in Valkey, but this process does not read it, nor keep a new one.
    const gets = valkey.state.gets;
    const lookup = await cache.lookup(token);
    expect(lookup.hit).toBeUndefined();
    expect(valkey.state.gets).toBe(gets);
    await lookup.keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
    clock.advance(SESSION_CACHE_TTL_MS - 1);
    expect((await cache.lookup(token)).hit).toBeUndefined();
    // By then every entry from before the change has ended; the cache is used again.
    clock.advance(1);
    const again = await cache.lookup(token);
    expect(again.hit).toBeUndefined();
    await again.keep({ actor: ACTOR, lastActiveAt: 0 }, LONG);
    expect((await cache.lookup(token)).hit).toBeDefined();
  });

  test('a lookup whose keep Valkey refuses still answers; nothing to forget writes nothing', async () => {
    const { valkey, cache } = setup();
    const lookup = await cache.lookup(tokenOf());
    valkey.state.failSet = true;
    await expect(lookup.keep({ actor: ACTOR, lastActiveAt: 0 }, LONG)).resolves.toBeUndefined();
    valkey.state.failSet = false;
    await cache.forgetSessions([]);
    await cache.forgetAccounts([]);
    expect(valkey.state.sets).toEqual([]);
  });

  test('no cache: nothing is found and nothing is kept', async () => {
    const lookup = await noSessionCache.lookup(tokenOf());
    expect(lookup.hit).toBeUndefined();
    await expect(lookup.keep({ actor: ACTOR, lastActiveAt: 0 }, LONG)).resolves.toBeUndefined();
    await expect(noSessionCache.forgetSessions([SESSION])).resolves.toBeUndefined();
    await expect(noSessionCache.forgetAccounts([ACCOUNT])).resolves.toBeUndefined();
  });
});
