import type { CacheClient } from '../../src/session-cache.ts';

/** Valkey as the session cache uses it: MGET and SET with PX, on the test's fake clock. */
export function memoryValkey(clock: { now(): Date }) {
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
