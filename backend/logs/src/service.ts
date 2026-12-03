import { createMongoClient, releasedFingerprint } from '@beautinique/backend-mongo';
import { bindFacade, type Logger, type ServiceModule } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { Binary, type MongoClient } from 'mongodb';

import { createAuditAnchors } from './anchors.ts';
import { CHUNK_EVERY_MS, createChunkWriter, type LogChunk } from './chunks.ts';
import { LOG_CHUNKS, logsCollections } from './collections.ts';
import { logsFacade } from './facade.ts';
import type { RequestLine } from './line.ts';
import { createRejectedCounter } from './rejected.ts';

/** A small pool: the one process holds a client for each of the services' clusters (D-479). */
export const LOGS_POOL_SIZE = 3;

/** The keys the service is opened with (its config, \loadLogsConfig\). */
export interface LogsKeys {
  readonly LOGS_MONGO_URI: string;
  readonly LOGS_MONGO_DB: string;
}

/** Runs `work` every `ms`; gives the function that stops it. */
export type Every = (ms: number, work: () => void) => () => void;

const everyInterval: Every = (ms, work) => {
  const timer = setInterval(work, ms);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
};

export interface LogsServiceOptions {
  client: MongoClient;
  dbName: string;
  clock: Clock;
  logger: Logger & { info(fields: Readonly<Record<string, unknown>>, message: string): void };
  every?: Every;
  maxLines?: number;
  maxBuffered?: number;
}

export interface LogsService extends ServiceModule {
  /** One request's line, in this process (the facade's `append` does the same). */
  append(line: RequestLine): void;
  /** Writes every line held now. */
  flush(): Promise<void>;
}

/**
 * The logs service (docs/tasks/04-logs/TASK.md §3.1, D-479): request lines are held and written as
 * gzip chunks; rejected and `/wake` lines over SR-105's limit are only counted. Its app user may
 * only insert and find (D-400), so at start it checks the schema's fingerprint and does not make it.
 */
export function createLogsService({
  client,
  dbName,
  clock,
  logger,
  every = everyInterval,
  ...limits
}: LogsServiceOptions): LogsService {
  const db = client.db(dbName);
  const chunks = db.collection<Omit<LogChunk, 'data'> & { data: Binary }>(LOG_CHUNKS);
  const counter = createRejectedCounter();
  const anchors = createAuditAnchors(db);
  const writer = createChunkWriter({
    insert: async (chunk) => {
      await chunks.insertOne({ ...chunk, data: new Binary(chunk.data) });
    },
    logger,
    ...limits,
  });
  let stopTimer: (() => void) | undefined;

  const write = (record: object, at: string): void => {
    writer.append(JSON.stringify(record), new Date(at));
  };

  const append = (line: RequestLine): void => {
    const { write: whole, summaries } = counter.admit(line);
    for (const summary of summaries) write(summary, summary.lastAt);
    if (whole) write(line, line.at);
  };

  const checkSchema = async (): Promise<void> => {
    try {
      const released = await releasedFingerprint(db);
      if (released === logsCollections.fingerprint) return;
      logger.error(
        { released: released ?? 'none', planned: logsCollections.fingerprint },
        'The logs database is not at the schema of this release: run `npm run db:release -- logs` from the laptop (D-400).',
      );
    } catch (error) {
      logger.error({ err: error }, 'The schema of the logs database could not be checked.');
    }
  };

  return {
    service: 'logs',
    facades: [
      bindFacade(logsFacade, {
        append: (line) => {
          append(line);
          return Promise.resolve(null);
        },
        anchorAuditDay: async (anchor) => {
          await anchors.anchor(anchor, clock.now());
          return null;
        },
        auditAnchors: (range) => anchors.range(range),
      }),
    ],
    calls: [],
    readiness: [
      {
        name: 'mongo:logs',
        check: async () => (await db.command({ ping: 1 }))['ok'] === 1,
      },
    ],
    fakes: [],
    append,
    flush: () => writer.flush(),
    async start() {
      await checkSchema();
      stopTimer = every(CHUNK_EVERY_MS, () => {
        void writer.flush();
      });
    },
    async stop() {
      stopTimer?.();
      for (const summary of counter.drain()) write(summary, summary.lastAt);
      await writer.flush();
      if (writer.size > 0) {
        logger.error({ lines: writer.size }, 'Request lines were not written before the stop.');
      }
      await client.close();
    },
  };
}

/** The service with its own client of its cluster, from its config. */
export function openLogsService(
  config: LogsKeys,
  deps: Omit<LogsServiceOptions, 'client' | 'dbName'>,
): LogsService {
  const client = createMongoClient({
    uri: config.LOGS_MONGO_URI,
    appName: 'bq-logs',
    maxPoolSize: LOGS_POOL_SIZE,
  });
  return createLogsService({ ...deps, client, dbName: config.LOGS_MONGO_DB });
}
