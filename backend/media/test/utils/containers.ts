import { Socket } from 'node:net';

import { MongoClient, type CommandStartedEvent } from 'mongodb';

// The tests' real engines (docs/OPERATIONS.md §1 rule 6): `npm run infra:up -- backend`, with `mail`
// and `media` where a service needs them. The integration tests always run, in the CI and on a
// laptop: an engine that does not answer fails the file and says how to start it, so a run without
// the containers is never a pass that Turborepo keeps. `BQ_SKIP_INTEGRATION=1` skips them on
// purpose, on a laptop only (D-501).
export const MONGO_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
export const IN_CI = process.env['CI'] !== undefined;
const SKIP_INTEGRATION = process.env['BQ_SKIP_INTEGRATION'] === '1' && !IN_CI;
export const MONGO_URI = `mongodb://127.0.0.1:${String(MONGO_PORT)}/?directConnection=true`;

/** Whether something answers on a port of this machine. */
export function reachable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new Socket();
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(1_000);
    socket.once('connect', () => {
      done(true);
    });
    socket.once('timeout', () => {
      done(false);
    });
    socket.once('error', () => {
      done(false);
    });
    socket.connect(port, '127.0.0.1');
  });
}

/**
 * Whether a file's integration tests run: always, unless BQ_SKIP_INTEGRATION=1 on a laptop. An
 * engine that does not answer is a failure, not a skip.
 */
export async function integrationRuns(file: string, ports: readonly number[]): Promise<boolean> {
  if (SKIP_INTEGRATION) {
    console.warn(`BQ_SKIP_INTEGRATION=1: ${file} is skipped on purpose.`);
    return false;
  }
  const up = await Promise.all(ports.map((port) => reachable(port)));
  const down = ports.filter((_, index) => up[index] !== true);
  if (down.length > 0) {
    throw new Error(
      `Nothing answers on port ${down.join(', ')}, so ${file} cannot run: start the containers (npm run infra:up -- backend mail media), or set BQ_SKIP_INTEGRATION=1 to skip the integration tests on purpose.`,
    );
  }
  return true;
}

// The local S3 container (`npm run infra:up -- media`) and its own key, the same as in
// infra/compose.yaml and backend/media/.env.example: the container's, never a secret.
export const VALKEY_PORT = Number(process.env['BQ_VALKEY_PORT'] ?? 6379);
export const VALKEY_URL = `redis://127.0.0.1:${String(VALKEY_PORT)}`;

export const S3_PORT = Number(process.env['BQ_MEDIA_PORT'] ?? 3900);
export const LOCAL_S3 = Object.freeze({
  endpoint: `http://127.0.0.1:${String(S3_PORT)}`,
  region: 'garage',
  bucket: 'bq-media-local',
  credentials: Object.freeze({
    keyId: 'GK000000000000000000000001',
    secret: '0000000000000000000000000000000000000000000000000000000000000001',
  }),
});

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
