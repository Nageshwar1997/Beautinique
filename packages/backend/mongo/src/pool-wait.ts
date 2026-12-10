import type { ConnectionCheckedOutEvent, MongoClient } from 'mongodb';

/** The longest wait of a client's pool for a connection (docs/ARCHITECTURE.md §8 rule 6, D-494). */
export interface PoolWait {
  /**
   * The longest time a checkout took since the last take, in whole milliseconds (a new connection's
   * making counts in it), and from then on 0 again. Only a checkout that got its connection counts:
   * one that failed is the database out of reach, which `/ready` and the request's error tell.
   */
  take(): number;
  /** Stops watching the client. */
  stop(): void;
}

/** Watches a client's checkouts (the driver's pool events) for the ops snapshot's `dbPoolWaitMs`. */
export function watchPoolWait(client: MongoClient): PoolWait {
  let longest = 0;
  const checkedOut = (event: ConnectionCheckedOutEvent): void => {
    longest = Math.max(longest, event.durationMS);
  };
  client.on('connectionCheckedOut', checkedOut);
  return {
    take() {
      const taken = Math.round(longest);
      longest = 0;
      return taken;
    },
    stop() {
      client.off('connectionCheckedOut', checkedOut);
    },
  };
}
