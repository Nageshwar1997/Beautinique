import type { Redis } from 'ioredis';

/** Valkey does not answer the producers: what they asked is in the database, for the ticker to queue. */
export class ValkeyAway extends Error {}

export interface ValkeyGate {
  /** Whether Valkey is known to be away: its connection is closed, or it left a call without an answer. */
  isAway(): boolean;
  /**
   * What the call gives; `ValkeyAway` at once while Valkey is away, or after `limitMs` without an
   * answer. A call that is given up may still be done later: ask only for what may come late.
   */
  run<T>(call: () => Promise<T>): Promise<T>;
  /** Stops listening to the connection. */
  close(): void;
}

/**
 * The limit on what a producer asks of Valkey. The queues' connection waits for Valkey for as long
 * as it takes, as the workers need (`maxRetriesPerRequest: null`), and BullMQ waits for the connection
 * before its first command, which no option of the connection ends: so the limit is here.
 */
export function createValkeyGate(connection: Redis, limitMs: number): ValkeyGate {
  let away = false;
  const onClose = (): void => {
    away = true;
  };
  const onReady = (): void => {
    away = false;
  };
  connection.on('close', onClose);
  connection.on('ready', onReady);
  return {
    isAway: () => away,
    async run(call) {
      if (away) throw new ValkeyAway('Valkey is away.');
      const asked = call();
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          // The next calls are refused at once, until the connection is made again or this answer comes.
          away = true;
          const answered = (): void => {
            away = connection.status !== 'ready';
          };
          asked.then(answered, answered);
          reject(new ValkeyAway(`Valkey did not answer in ${String(limitMs)} ms.`));
        }, limitMs);
        timer.unref();
      });
      try {
        // The race hears of `asked` to its end, so one that fails after it was given up is no
        // unhandled rejection.
        return await Promise.race([asked, late]);
      } finally {
        clearTimeout(timer);
      }
    },
    close() {
      connection.off('close', onClose);
      connection.off('ready', onReady);
    },
  };
}
