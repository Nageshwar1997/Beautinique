import { MongoClient, type CommandStartedEvent } from 'mongodb';

import { MONGO_URI } from './containers.ts';

/** A client that keeps each command it sends, to see what a query asks of the server. */
export function watchedClient(label: string): {
  client: MongoClient;
  started: CommandStartedEvent[];
} {
  const client = new MongoClient(MONGO_URI, {
    appName: `bq-test-${label}`,
    maxPoolSize: 5,
    ignoreUndefined: true,
    monitorCommands: true,
  });
  const started: CommandStartedEvent[] = [];
  client.on('commandStarted', (event) => {
    started.push(event);
  });
  return { client, started };
}

const READS = new Set(['find', 'aggregate', 'count', 'distinct']);

/** The reads of these commands outside a transaction, as `<command> <collection> <maxTimeMS>`. */
export const readTimesOf = (started: readonly CommandStartedEvent[]): string[] =>
  started
    .filter(({ commandName, command }) => READS.has(commandName) && command['autocommit'] !== false)
    .map(
      ({ commandName, command }) =>
        `${commandName} ${String(command[commandName])} ${String(command['maxTimeMS'])}`,
    );
