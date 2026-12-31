import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';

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
  RELEASE_LEASE_MS,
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
import { logisticsFacade } from './facade.ts';
import { createImports, type Imports } from './imports.ts';
import { createLegal, type Legal } from './legal.ts';
import type { LogisticsLogger } from './logger.ts';
import { createOpenWork, type OpenWorkSource } from './open-work.ts';
import { createPincodes, pincodeStatesMigration, type Pincodes } from './pincodes.ts';
import { namedPlaces, placesInside, statesOfStore } from './place-names.ts';
import { logisticsRegistrations } from './routes.ts';
import { createWaitlist, type Waitlist } from './waitlist.ts';

/** The pool of the logistics cluster's client (docs/ARCHITECTURE.md §9 rule 3). */
export const LOGISTICS_POOL_SIZE = 3;

/**
 * Logistics' events and their subscribers: its audited actions go to audit (D-528 rule 3); an
 * area's change has none yet, and commerce's copy takes it once commerce is built (§2.4 rule 3);
 * a waited pincode that is served now goes to notify, which tells its person (D-541 rule 3), and
 * so does a hub or a warehouse short of staff, for who answers for it (D-549).
 */
export const LOGISTICS_SUBSCRIPTIONS = Object.freeze({
  'logistics.audit.recorded': ['audit'],
  'logistics.area.changed': [],
  'logistics.waitlist.opened': ['notify'],
  'logistics.staffShort.changed': ['notify'],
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
  /**
   * What counts an area's open orders and returns (D-541 rule 6). None yet: each comes with the PR
   * that makes its first record. The tests give their own.
   */
  openWork?: readonly OpenWorkSource[];
  /** The ticker's waits, shorter in tests. */
  tickMs?: number;
  bootDelayMs?: number;
  /** The wait before the data migrations are asked for again, shorter in tests. */
  migrationRetryMs?: number;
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
  /** The waitlist's calls, for the tests. */
  readonly waitlist: Waitlist;
  /** The legal checklists' calls, for the tests. */
  readonly legal: Legal;
  /** The data migrations of this start, once they are done or the service stops (D-531): for the tests. */
  readonly migrated: Promise<void>;
}

/**
 * The logistics service (TASK 10): the location master and its import, the areas with their
 * switches, hubs and warehouses, the pincodes, the delivery settings, the waitlist and the legal
 * checklists. At start the release step makes its schema with the release user; its jobs run an
 * import's dry run and apply; its ticker takes a closing area off, tells the waitlist and who answers
 * for a place short of staff, and puts back on the queue the work a queue lost. Its events go out
 * through its outbox.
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
  const openWork = createOpenWork(options.openWork ?? []);
  const areas = createAreas({ client, db, clock, outbox, openWork });
  const legal = createLegal({ client, db, clock, outbox });
  const imports = createImports({
    client,
    db,
    clock,
    outbox,
    areas,
    legal,
    logger,
    jobs: () => serviceJobs,
    ...(options.rowsPerSecond === undefined ? {} : { rowsPerSecond: options.rowsPerSecond }),
    ...(options.wait === undefined ? {} : { wait: options.wait }),
  });
  const pincodes = createPincodes({ client, db, clock, outbox });
  const delivery = createDelivery({ client, db, clock, outbox });
  const waitlist = createWaitlist({ db, clock, outbox, areas, pincodes });
  const timers = [areas.closeTimer, areas.staffShort.timer, waitlist.timer];
  // The data part of the release step (docs/ARCHITECTURE.md §10.4 rule 1): after the start, in the
  // background; a stop ends it after its batch, and the next start goes on from there.
  const migrations = new AbortController();
  let migrated: Promise<void> = Promise.resolve();
  // Another process may hold the migrations' lease: one that runs them, one that a deploy replaces,
  // or one that was killed, whose lease stands until its time is up. So they are asked for again,
  // a lease's time later, until they are done or the service stops.
  const migrate = async (): Promise<void> => {
    const { signal } = migrations;
    let before: string | undefined;
    while (!signal.aborted) {
      const result = await runDataMigrations(db, [pincodeStatesMigration()], {
        clock,
        owner: instance,
        signal,
      });
      if (result.kind === 'done') {
        if (result.ran.length > 0) {
          logger.info({ ran: result.ran }, 'The logistics data migrations ran.');
        }
        return;
      }
      // Once for each: a long migration of another process is not a line a minute.
      if (result.kind !== before) {
        logger.warn(
          { ...result },
          result.kind === 'elsewhere'
            ? 'Another process holds the logistics data migrations; they are asked for again until they are done.'
            : 'The logistics data migrations stopped before their end; the next run goes on from there.',
        );
      }
      before = result.kind;
      // A stop ends the wait at once.
      await pause(options.migrationRetryMs ?? RELEASE_LEASE_MS, undefined, { signal }).catch(
        () => undefined,
      );
    }
  };
  const kit = createServerKit({
    clock,
    logger,
    actorOf: options.actorOf,
    ...(options.onDenied === undefined ? {} : { onDenied: options.onDenied }),
  });
  const router = kit.router(
    'logistics',
    logisticsRegistrations({ kit, imports, areas, pincodes, delivery, waitlist, legal }),
  );

  return {
    service: 'logistics',
    router,
    facades: [
      // Its answers: to identity, the places of the staff's roles (D-545); to catalog, the states that
      // a seller registers in (D-552).
      bindFacade(logisticsFacade, {
        placesOf: ({ places }) => namedPlaces(db, places),
        placesInside: (asked) => placesInside(db, asked),
        states: () => statesOfStore(db),
      }),
      // Its part of the owner's ops page, which only the gateway asks for (D-508).
      bindFacade(
        opsFacadeOf('logistics'),
        opsImplementation({
          service: 'logistics',
          db,
          clock,
          timers,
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
    waitlist,
    legal,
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
      ticker = createTicker({
        client,
        db,
        clock,
        owner: instance,
        service: 'logistics',
        handlers: timers,
        queues: serviceJobs,
        logger,
        alert,
        ...(options.tickMs === undefined ? {} : { tickMs: options.tickMs }),
        ...(options.bootDelayMs === undefined ? {} : { bootDelayMs: options.bootDelayMs }),
      });
      await areas.staffShort.begin();
      ticker.start();
      migrated = migrate().catch((error: unknown) => {
        logger.error(
          { err: error },
          'A logistics data migration failed; the next start goes on from where it stopped.',
        );
      });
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
      socketTimeoutMS: 0,
    }),
    dbName: config.LOGISTICS_MONGO_DB,
    ...deps,
  });
}
