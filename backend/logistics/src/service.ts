import { randomUUID } from 'node:crypto';

import {
  createDispatcher,
  createOutbox,
  createTicker,
  opsFacadeOf,
  opsImplementation,
  outboxAgeSeconds,
  type Alert,
  type DeliveryTransport,
  type Dispatcher,
  type JobQueues,
  type ServiceJobs,
  type Ticker,
} from '@beautinique/backend-events';
import {
  createMongoClient,
  releaseSchema,
  runDataMigrations,
  watchPoolWait,
} from '@beautinique/backend-mongo';
import {
  bindFacade,
  createServerKit,
  type DeniedCall,
  type ServerKitOptions,
  type ServiceModule,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import type { MongoClient } from 'mongodb';

import { createAreas, type Areas } from './areas.ts';
import { logisticsCollections } from './collections.ts';
import type { LogisticsKeys } from './config.ts';
import { createDelivery, type Delivery } from './delivery.ts';
import { createImports, type Imports } from './imports.ts';
import type { LogisticsLogger } from './logger.ts';
import { createPincodes, pincodeStatesMigration, type Pincodes } from './pincodes.ts';
import { logisticsRegistrations } from './routes.ts';

/** The pool of the logistics cluster's client (docs/ARCHITECTURE.md §9 rule 3). */
export const LOGISTICS_POOL_SIZE = 3;

/**
 * Logistics' events and their subscribers: its audited actions go to audit (D-528 rule 3); an
 * area's change has none yet, and commerce's copy takes it once commerce is built (§2.4 rule 3).
 */
export const LOGISTICS_SUBSCRIPTIONS = Object.freeze({
  'logistics.audit.recorded': ['audit'],
  'logistics.area.changed': [],
});

export interface LogisticsServiceOptions {
  /** The app user's client of the logistics cluster. */
  client: MongoClient;
  /** The release user's client, for the schema at start only (docs/ARCHITECTURE.md §10.4 rule 5). */
  releaseClient: MongoClient;
  dbName: string;
  clock: Clock;
  logger: LogisticsLogger;
  actorOf: ServerKitOptions['actorOf'];
  onDenied?: (call: DeniedCall) => Promise<void>;
  /** The process's job queues: the dry run is a light job, the apply a heavy one (D-528 rule 3). */
  jobs: JobQueues;
  /** The ops alerts of its jobs and its ticker. */
  alert: Alert;
  /** How the dispatcher reaches audit's inbox: the import's audit event. */
  delivery: DeliveryTransport;
  /** Who this process is, for the release step's lock and the ticker's lease. */
  instance?: string;
  /** The apply's most rows a second and its wait; the service's own when left out (tests). */
  rowsPerSecond?: number;
  wait?: (ms: number) => Promise<void>;
  /** The ticker's waits, shorter in tests. */
  tickMs?: number;
  bootDelayMs?: number;
}

export interface LogisticsService extends ServiceModule {
  /** The import's calls, for the tests. */
  readonly imports: Imports;
  /** The areas' calls, for the tests. */
  readonly areas: Areas;
  /** The pincodes' calls, for the tests. */
  readonly pincodes: Pincodes;
  /** The delivery settings' calls, for the tests. */
  readonly delivery: Delivery;
  /** The data migrations' run of this start, once it ends (D-531): for the tests. */
  readonly migrated: Promise<void>;
}

/**
 * The logistics service (TASK 10): for now the location master and its import (ST-1, D-528). At
 * start the release step makes its schema with the release user; its jobs run the dry run and the
 * apply, and its ticker puts back on the queue the work a queue lost. The apply's audit event goes
 * to audit through its outbox.
 */
export function createLogisticsService(options: LogisticsServiceOptions): LogisticsService {
  const { client, releaseClient, dbName, clock, logger, jobs, alert } = options;
  const instance = options.instance ?? randomUUID();
  const db = client.db(dbName);
  const poolWait = watchPoolWait(client);
  const outbox = createOutbox({
    service: 'logistics',
    subscriptions: LOGISTICS_SUBSCRIPTIONS,
    clock,
  });
  const dispatcher: Dispatcher = createDispatcher({
    db,
    clock,
    owner: instance,
    subscriptions: LOGISTICS_SUBSCRIPTIONS,
    transport: options.delivery,
    logger,
  });
  let serviceJobs: ServiceJobs | undefined;
  let ticker: Ticker | undefined;
  let started = false;
  const imports = createImports({
    client,
    db,
    clock,
    outbox,
    logger,
    jobs: () => serviceJobs,
    ...(options.rowsPerSecond === undefined ? {} : { rowsPerSecond: options.rowsPerSecond }),
    ...(options.wait === undefined ? {} : { wait: options.wait }),
  });
  const areas = createAreas({ client, db, clock, outbox });
  const pincodes = createPincodes({ client, db, clock, outbox });
  const delivery = createDelivery({ client, db, clock, outbox });
  // The data part of the release step (docs/ARCHITECTURE.md §10.4 rule 1): after the start, in the
  // background; a stop ends it after its batch, and the next start goes on from there.
  const migrations = new AbortController();
  let migrated: Promise<void> = Promise.resolve();
  const kit = createServerKit({
    clock,
    logger,
    actorOf: options.actorOf,
    ...(options.onDenied === undefined ? {} : { onDenied: options.onDenied }),
  });
  const router = kit.router(
    'logistics',
    logisticsRegistrations({ kit, imports, areas, pincodes, delivery }),
  );

  return {
    service: 'logistics',
    router,
    facades: [
      // Its part of the owner's ops page, which only the gateway asks for (D-508).
      bindFacade(
        opsFacadeOf('logistics'),
        opsImplementation({
          service: 'logistics',
          db,
          clock,
          timers: [],
          ticker: () => ticker,
          outbox: true,
        }),
      ),
    ],
    calls: [],
    readiness: [
      {
        name: 'mongo:logistics',
        check: async () => (await db.command({ ping: 1 }))['ok'] === 1,
      },
      { name: 'dispatcher:logistics', check: () => Promise.resolve(started) },
      { name: 'ticker:logistics', check: () => Promise.resolve(ticker !== undefined) },
    ],
    fakes: [],
    // Its part of the ops snapshot: its outbox's age and its pool's longest wait (D-494).
    probe: async () => ({
      outboxAgeSeconds: await outboxAgeSeconds(db, clock.now()),
      dbPoolWaitMs: poolWait.take(),
    }),
    imports,
    areas,
    pincodes,
    delivery,
    get migrated() {
      return migrated;
    },
    async start() {
      try {
        const released = await releaseSchema(releaseClient.db(dbName), logisticsCollections, {
          clock,
          owner: instance,
        });
        if (released.kind === 'ran') {
          logger.info({ changes: released.changes }, 'The logistics schema was released.');
        }
      } finally {
        await releaseClient.close();
      }
      dispatcher.start();
      started = true;
      serviceJobs = jobs.service('logistics', { db, kinds: imports.kinds });
      // No daily job yet: it puts back on the queue the dry runs and applies a queue lost.
      ticker = createTicker({
        client,
        db,
        clock,
        owner: instance,
        service: 'logistics',
        handlers: [],
        queues: serviceJobs,
        logger,
        alert,
        ...(options.tickMs === undefined ? {} : { tickMs: options.tickMs }),
        ...(options.bootDelayMs === undefined ? {} : { bootDelayMs: options.bootDelayMs }),
      });
      ticker.start();
      migrated = runDataMigrations(db, [pincodeStatesMigration()], {
        clock,
        owner: instance,
        signal: migrations.signal,
      }).then(
        (result) => {
          if (result.kind === 'done' && result.ran.length > 0) {
            logger.info({ ran: result.ran }, 'The logistics data migrations ran.');
          }
        },
        (error: unknown) => {
          logger.error(
            { err: error },
            'A logistics data migration failed; the next start goes on from where it stopped.',
          );
        },
      );
    },
    async stop() {
      migrations.abort();
      await migrated;
      const running = ticker;
      ticker = undefined;
      await running?.stop();
      if (started) await dispatcher.stop();
      started = false;
      poolWait.stop();
      await releaseClient.close();
      await client.close();
    },
  };
}

export interface OpenLogisticsDeps {
  clock: Clock;
  logger: LogisticsLogger;
  actorOf: ServerKitOptions['actorOf'];
  onDenied: (call: DeniedCall) => Promise<void>;
  jobs: JobQueues;
  alert: Alert;
  delivery: DeliveryTransport;
}

/** Logistics from its config (the composition root's call): its two MongoDB users. */
export function openLogisticsService(
  config: LogisticsKeys,
  deps: OpenLogisticsDeps,
): LogisticsService {
  return createLogisticsService({
    client: createMongoClient({
      uri: config.LOGISTICS_MONGO_URI,
      appName: 'bq-logistics',
      maxPoolSize: LOGISTICS_POOL_SIZE,
    }),
    releaseClient: createMongoClient({
      uri: config.LOGISTICS_RELEASE_MONGO_URI,
      appName: 'bq-logistics-release',
      maxPoolSize: 1,
    }),
    dbName: config.LOGISTICS_MONGO_DB,
    ...deps,
  });
}
