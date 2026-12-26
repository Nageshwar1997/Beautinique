import { Redis, type RedisOptions } from 'ioredis';

/** How long a request waits for an answer of Valkey before it goes on without it (RT-47). */
export const KEY_VALUE_ANSWER_MS = 1_000;

/**
 * The Valkey connection that the requests wait on: the rate limits' counts and identity's session
 * cache (D-492). It fails fast, so each caller's own way without Valkey runs: at once with no
 * connection, and after `KEY_VALUE_ANSWER_MS` on one that is open and silent, which is then left for
 * a new one. The job queues have their own connection: a worker waits longer than this for a job.
 */
export function createKeyValue(
  url: string,
  options: Pick<RedisOptions, 'lazyConnect'> = {},
): Redis {
  return new Redis(url, {
    ...options,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    commandTimeout: KEY_VALUE_ANSWER_MS,
    socketTimeout: KEY_VALUE_ANSWER_MS,
  });
}

/** Closes it at the stop, in `KEY_VALUE_ANSWER_MS` at most: a silent Valkey never answers `quit`. */
export async function closeKeyValue(client: Redis): Promise<void> {
  await client.quit().catch(() => {
    client.disconnect();
  });
}
