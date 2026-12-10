import type { Measures } from '@beautinique/service-logs';
import type { Clock } from '@beautinique/shared-clock';

const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;

/**
 * The gateway's part of the ops snapshot (docs/tasks/04-logs/TASK.md §3.3, SR-105, D-493): the
 * requests that are running, and the bytes of the answers of the last 60 minutes, a minute at a time.
 */
export interface Traffic {
  /** A request began. */
  started(): void;
  /** A request is done (answered, or its client went), having written this many bytes. */
  ended(bytes: number): void;
  /** The snapshot's measures: `inFlight` and `bytesSentHour`. */
  probe(): Measures;
}

export function createTraffic(clock: Clock): Traffic {
  let inFlight = 0;
  const minutes = new Map<number, number>();

  return {
    started() {
      inFlight += 1;
    },
    ended(bytes) {
      inFlight = Math.max(0, inFlight - 1);
      const minute = Math.floor(clock.now().getTime() / MINUTE_MS);
      minutes.set(minute, (minutes.get(minute) ?? 0) + bytes);
    },
    probe() {
      const current = Math.floor(clock.now().getTime() / MINUTE_MS);
      let bytesSentHour = 0;
      for (const [minute, bytes] of minutes) {
        if (minute <= current - HOUR_MINUTES) minutes.delete(minute);
        else bytesSentHour += bytes;
      }
      return { inFlight, bytesSentHour };
    },
  };
}

/** What the Valkey probe asks: the `INFO` of a section, as text. */
export interface InfoClient {
  info(section: string): Promise<string>;
}

// One number of an `INFO` text (`name:value` lines), or undefined.
function infoNumber(text: string, name: string): number | undefined {
  const found = new RegExp(`^${name}:(\\d+)\\r?$`, 'm').exec(text);
  return found === null ? undefined : Number(found[1]);
}

/**
 * Valkey's part of the ops snapshot (docs/ARCHITECTURE.md §8 rules 6 and 8, D-493): its memory as a
 * share of its limit, and its connections. With no limit set, no share.
 */
export function valkeyProbe(client: InfoClient): () => Promise<Measures> {
  return async () => {
    const memory = await client.info('memory');
    const clients = await client.info('clients');
    const used = infoNumber(memory, 'used_memory');
    const limit = infoNumber(memory, 'maxmemory');
    const connections = infoNumber(clients, 'connected_clients');
    return {
      ...(used === undefined || limit === undefined || limit === 0
        ? {}
        : { redisMemoryPercent: Math.round((used / limit) * 1000) / 10 }),
      ...(connections === undefined ? {} : { redisConnections: connections }),
    };
  };
}
