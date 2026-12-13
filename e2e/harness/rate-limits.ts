// The gateway's rate-limit counts (SR-008) live in Valkey, and the containers keep them from one run
// to the next: on a laptop, a second run within ten minutes starts where the first left the
// sign-in class and comes back 429 part way. A run starts from no counts, as in CI's new
// containers. Only the gateway's own keys, and only on the TEST env's Valkey of this machine.
import { Redis } from 'ioredis';

import { RATE_LIMIT_PREFIX } from '../../backend/gateway/src/rate-limits.ts';
import { testValueOf } from './setup.ts';

const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Remove every count of the gateway's rate limits; gives how many there were. */
export async function clearRateLimits(): Promise<number> {
  const url = testValueOf('backend/gateway', 'GATEWAY_REDIS_URL');
  const { hostname } = new URL(url);
  if (!LOCAL.has(hostname)) throw new Error(`The TEST Valkey ${hostname} is not on this machine`);
  const redis = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    let removed = 0;
    for await (const keys of redis.scanStream({ match: `${RATE_LIMIT_PREFIX}*`, count: 500 })) {
      const batch = keys as string[];
      if (batch.length > 0) removed += await redis.unlink(...batch);
    }
    return removed;
  } finally {
    await redis.quit();
  }
}
