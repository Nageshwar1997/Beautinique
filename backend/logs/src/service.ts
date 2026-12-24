import { randomUUID } from 'node:crypto';

import { createMongoClient, releasedFingerprint, watchPoolWait } from '@beautinique/backend-mongo';
import {
  bindFacade,
  createServerKit,
  payloadTooLarge,
  type FacadeResolver,
  type ServerKitOptions,
  type ServiceModule,
} from '@beautinique/backend-server-kit';
import { notifyFacade } from '@beautinique/service-notify/facade';
import type { Clock } from '@beautinique/shared-clock';
import { CLIENT_ERROR_MAX_BYTES, logsRoutes } from '@beautinique/shared-contracts';
import { Binary, type MongoClient } from 'mongodb';
import { ZodError } from 'zod';

import { createAuditAnchors } from './anchors.ts';
import { CHUNK_EVERY_MS, createChunkWriter, type LogChunk } from './chunks.ts';
import { LOG_CHUNKS, logsCollections } from './collections.ts';
import { logsFacade } from './facade.ts';
import type { RequestLine } from './line.ts';
import {
  createAppErrorGate,
  createErrorStore,
  createErrorTally,
  fingerprintOf,
  type LogsLogger,
} from './errors.ts';
import {
  createOpsMonitor,
  createStatusWindow,
  processProbe,
  type PartsProbe,
  type Probe,
} from './ops.ts';
import { createOpsRecords } from './ops-records.ts';
import { createRequestLogsReader } from './reader.ts';
import { createRejectedCounter } from './rejected.ts';

/** A small pool: the one process holds a client for each of the services' clusters (D-479). */
export const LOGS_POOL_SIZE = 3;

/** The keys the service is opened with (its config, \loadLogsConfig\). */
export interface LogsKeys {
  readonly LOGS_MONGO_URI: string;
  readonly LOGS_MONGO_DB: string;
}

/** Runs `work` every `ms`; gives the function that stops it. `work` ends when its writes do. */
export type Every = (ms: number, work: () => Promise<void>) => () => void;

const everyInterval: Every = (ms, work) => {
  const timer = setInterval(() => {
    void work();
  }, ms);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
};

/** The most alerts held for a notify that does not take them: past it the oldest goes. */
export const OWED_ALERTS_MAX = 100;

export interface LogsServiceOptions {
  client: MongoClient;
  dbName: string;
  clock: Clock;
  logger: LogsLogger;
  /** The clients of the other services' facades: notify's `raiseAlert` and `resolveAlert`. */
  facades: FacadeResolver;
  /** Who asks a route: the apps' errors route is public, so no one (D-492). */
  actorOf: ServerKitOptions['actorOf'];
  onDenied?: ServerKitOptions['onDenied'];
  /** The parts of the ops snapshot that the composition root measures (the gateway, Redis). */
  probes?: readonly Probe[];
  /** The process's parts, read at each snapshot: its services and its job queues (D-494). */
  parts?: () => readonly PartsProbe[];
  /** This process, for its hours of the snapshot. */
  instance?: string;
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
 * gzip chunks; rejected, `/wake` and `/ping` lines over SR-105's limit are only counted. Its app user may
 * only insert and find (D-400), so at start it checks the schema's fingerprint and does not make it.
 */
export function createLogsService({
  client,
  dbName,
  clock,
  logger,
  facades,
  actorOf,
  onDenied,
  probes = [],
  parts,
  instance = randomUUID(),
  every = everyInterval,
  ...limits
}: LogsServiceOptions): LogsService {
  const db = client.db(dbName);
  const chunks = db.collection<Omit<LogChunk, 'data'> & { data: Binary }>(LOG_CHUNKS);
  const counter = createRejectedCounter();
  const anchors = createAuditAnchors(db);
  const opsRecords = createOpsRecords(db);
  const writer = createChunkWriter({
    insert: async (chunk) => {
      await chunks.insertOne({ ...chunk, data: new Binary(chunk.data) });
    },
    logger,
    ...limits,
  });
  let stopTimer: (() => void) | undefined;
  const notify = facades(notifyFacade);
  const statuses = createStatusWindow();
  const appErrors = createErrorTally();
  const gate = createAppErrorGate();
  const reader = createRequestLogsReader(db);
  const own = processProbe();
  const poolWait = watchPoolWait(client);

  // What notify did not take, by kind and key, for the next tick to tell again. The last word on a key
  // stands: a trouble that is over is not raised late. In memory only: a process that ends loses it.
  type Work = () => Promise<unknown>;
  const owed = new Map<string, Work>();
  const tell = async (
    { kind, key }: { kind: string; key: string },
    work: Work,
    failure: string,
  ): Promise<void> => {
    const about = `${kind}|${key}`;
    owed.delete(about);
    try {
      await work();
    } catch (failed) {
      logger.error({ err: failed, kind, key }, failure);
      // Our own input is wrong: it would be refused each time.
      if (failed instanceof ZodError) return;
      owed.set(about, work);
      if (owed.size > OWED_ALERTS_MAX) owed.delete([...owed.keys()][0] ?? '');
    }
  };
  const tellOwed = async (): Promise<void> => {
    for (const [about, work] of [...owed]) {
      // The probes and the facade tell alerts too, while this one waits for notify.
      if (owed.get(about) !== work) continue;
      try {
        await work();
      } catch {
        return; // Still away: the next tick asks again, and one question is enough for all.
      }
      if (owed.get(about) === work) owed.delete(about);
    }
  };

  const raise = (
    kind:
      | 'logs.error.new'
      | 'logs.ops.threshold'
      | 'logs.bandwidth.fast'
      | 'logs.day.summary'
      | 'logs.schema.mismatch',
    key: string,
    details: Readonly<Record<string, string | number>>,
  ): Promise<void> =>
    tell(
      { kind, key },
      () =>
        notify.raiseAlert(
          { kind, service: 'logs', key, details: { ...details } },
          { actor: undefined, requestId: `alert-${randomUUID()}` },
        ),
      'An alert of logs could not be raised.',
    );
  const resolve = (
    kind: 'logs.ops.threshold' | 'logs.bandwidth.fast' | 'logs.schema.mismatch',
    key: string,
  ): Promise<void> =>
    tell(
      { kind, key },
      () =>
        notify.resolveAlert(
          { kind, service: 'logs', key },
          { actor: undefined, requestId: `alert-${randomUUID()}` },
        ),
      'An alert of logs could not be resolved.',
    );

  const errors = createErrorStore({ db, raise, logger });
  const monitor = createOpsMonitor({
    db,
    clock,
    logger,
    probes: [own, ...probes],
    ...(parts === undefined ? {} : { parts }),
    raise,
    resolve,
    instance,
    serverErrorPercent: (now) => statuses.percent(now),
  });

  // The apps' errors of the window, and the snapshot: every 60 s with the chunk (§3.2, §3.3).
  const recordAppErrors = async (): Promise<void> => {
    const drained = appErrors.drain();
    try {
      await errors.record(drained, clock.now());
    } catch (error) {
      logger.error(
        { err: error, records: drained.length },
        'The errors of the apps were not written.',
      );
    }
  };

  // At this release's schema once, at it for good: a new schema comes with a new release, and
  // an instance of the old one stays ready while the laptop releases the new one (D-400). The
  // first read that finds it resolves the mismatch alert, this process's or an older one's.
  let atSchema = false;
  let stopped = false;
  const releasedNow = async (): Promise<string | undefined> => {
    // A client whose first connection failed stays closed until it connects again; for one that is
    // connected this does nothing. Not after the stop: it would open the client again.
    if (!stopped) await client.connect();
    const released = await releasedFingerprint(db);
    if (released === logsCollections.fingerprint && !atSchema) {
      atSchema = true;
      await resolve('logs.schema.mismatch', 'fingerprint');
    }
    return released;
  };
  const isAtSchema = async (): Promise<boolean> => {
    if (!atSchema) await releasedNow();
    return atSchema;
  };

  const tick = async (): Promise<void> => {
    await tellOwed();
    // Until the laptop's release, each tick connects and reads again, before it writes; the start has
    // said what is missing, and a database out of reach is the writer's and /ready's to say.
    if (!atSchema) await isAtSchema().catch(() => false);
    await writer.flush();
    await recordAppErrors();
    await monitor.sample();
  };

  const kit = createServerKit({
    clock,
    logger,
    actorOf,
    ...(onDenied === undefined ? {} : { onDenied }),
  });
  const router = kit.router('logs', [
    kit.route(logsRoutes.clientErrors, ({ body, app }) => {
      // The kit's parser has the 4 KB limit already; this is the same limit on what was parsed.
      if (Buffer.byteLength(JSON.stringify(body)) > CLIENT_ERROR_MAX_BYTES) throw payloadTooLarge();
      const now = clock.now();
      const input = {
        source: 'app' as const,
        where: app ?? 'unknown-app',
        type: body.type,
        message: body.message,
        stack: body.stack,
        route: body.route,
        appVersion: body.appVersion,
      };
      const verdict = gate.admit(body.pageLoadId, fingerprintOf(input), now);
      if (verdict === 'take') appErrors.add(input, now);
      // Past the hour's groups, one count of the apps' errors, with nothing of their text.
      if (verdict === 'overflow') {
        appErrors.add({ ...input, type: 'overflow', message: '', stack: undefined }, now);
      }
      return Promise.resolve(undefined);
    }),
  ]);

  const write = (record: object, at: string): void => {
    writer.append(JSON.stringify(record), new Date(at));
  };

  const append = (line: RequestLine): void => {
    if (line.kind === 'request') statuses.observe(line.status, new Date(line.at));
    const { write: whole, summaries } = counter.admit(line);
    for (const summary of summaries) write(summary, summary.lastAt);
    if (whole) write(line, line.at);
  };

  const checkSchema = async (): Promise<void> => {
    try {
      const released = await releasedNow();
      if (atSchema) return;
      logger.error(
        { released: released ?? 'none', planned: logsCollections.fingerprint },
        'The logs database is not at the schema of this release: run `npm run db:release -- logs` from the laptop (D-400).',
      );
      await raise('logs.schema.mismatch', 'fingerprint', { what: 'fingerprint' });
    } catch (error) {
      logger.error({ err: error }, 'The schema of the logs database could not be checked.');
    }
  };

  return {
    service: 'logs',
    router,
    facades: [
      bindFacade(logsFacade, {
        append: (line) => {
          append(line);
          return Promise.resolve(null);
        },
        recordErrors: async ({ errors: records }) => {
          await errors.record(records, clock.now());
          return null;
        },
        requestLines: (query) => reader.read(query),
        anchorAuditDay: async (anchor) => {
          await anchors.anchor(anchor, clock.now());
          return null;
        },
        auditAnchors: (range) => anchors.range(range),
        recordWake: async (wake) => {
          await opsRecords.recordWake(wake);
          return null;
        },
        recordBackup: async (backup) => {
          await opsRecords.recordBackup(backup, clock.now());
          return null;
        },
        opsRecords: () => opsRecords.read(clock.now()),
      }),
    ],
    calls: ['notify'],
    readiness: [
      {
        name: 'mongo:logs',
        check: async () => (await db.command({ ping: 1 }))['ok'] === 1,
      },
      // Not at the release's schema, its writes would go where no validator and no TTL are (D-485).
      { name: 'schema:logs', check: isAtSchema },
    ],
    fakes: [],
    // Its part of the ops snapshot: its pool's longest wait (D-494).
    probe: () => Promise.resolve({ dbPoolWaitMs: poolWait.take() }),
    append,
    flush: () => writer.flush(),
    async start() {
      await checkSchema();
      stopTimer = every(CHUNK_EVERY_MS, tick);
    },
    async stop() {
      stopTimer?.();
      stopped = true;
      for (const summary of counter.drain()) write(summary, summary.lastAt);
      await writer.flush();
      await recordAppErrors();
      await monitor.flush().catch((error: unknown) => {
        logger.error({ err: error }, 'The last hour of the ops snapshot was not written.');
      });
      own.stop();
      poolWait.stop();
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
