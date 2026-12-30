import { randomUUID } from 'node:crypto';

import {
  createDispatcher,
  createOutbox,
  createSettings,
  createTicker,
  opsFacadeOf,
  opsImplementation,
  outboxAgeSeconds,
  settingsFacadeOf,
  settingsImplementation,
  type Alert,
  type DeliveryTransport,
  type Dispatcher,
  type Settings,
  type Ticker,
} from '@beautinique/backend-events';
import { createMongoClient, releaseSchema, watchPoolWait } from '@beautinique/backend-mongo';
import {
  bindFacade,
  createServerKit,
  type DeniedCall,
  type FacadeResolver,
  type ServerKitOptions,
  type ServiceModule,
} from '@beautinique/backend-server-kit';
import { identityFacade } from '@beautinique/service-identity/facade';
import { logisticsFacade } from '@beautinique/service-logistics/facade';
import { mediaFacade } from '@beautinique/service-media/facade';
import type { Clock } from '@beautinique/shared-clock';
import { catalogAuditActions, type GstinCheck } from '@beautinique/shared-contracts';
import type { MongoClient } from 'mongodb';

import { createApplications, type Applications } from './applications.ts';
import { catalogCollections } from './collections.ts';
import type { CatalogKeys } from './config.ts';
import { createDocuments } from './documents.ts';
import type { CatalogLogger } from './logger.ts';
import { createRetention, type Retention } from './retention.ts';
import { catalogRegistrations } from './routes.ts';
import { createSellers, type Sellers } from './sellers.ts';
import { CATALOG_SETTINGS, DRAFT_DAYS, GSTIN_CHECK, REJECTED_DOCUMENT_DAYS } from './settings.ts';

/** The pool of the catalog cluster's client (docs/ARCHITECTURE.md §9 rule 3). */
export const CATALOG_POOL_SIZE = 3;

/**
 * Catalog's events and their subscribers: its audited actions go to audit. A seller's status has
 * none yet: identity's role of an approved seller and the news to the person come with the screens
 * of Seller Ops (D-552 rule 2).
 */
export const CATALOG_SUBSCRIPTIONS = Object.freeze({
  'catalog.audit.recorded': ['audit'],
  'catalog.seller.statusChanged': [],
});

export interface CatalogServiceOptions {
  /** The app user's client of the catalog cluster. */
  client: MongoClient;
  /** The release user's client, for the schema at start only (docs/ARCHITECTURE.md §10.4 rule 5). */
  releaseClient: MongoClient;
  dbName: string;
  clock: Clock;
  logger: CatalogLogger;
  actorOf: ServerKitOptions['actorOf'];
  onDenied?: (call: DeniedCall) => Promise<void>;
  /** The other services' calls: identity's consents, logistics' states and media's files. */
  facades: FacadeResolver;
  /** How the dispatcher reaches audit's inbox. */
  delivery: DeliveryTransport;
  /** The ops alerts of its ticker. */
  alert: Alert;
  /** Which GSTINs the forms take: the release's own, unless a test gives another. */
  gstinCheck?: GstinCheck;
  /** Who this process is, for the release step's lock and the ticker's lease. */
  instance?: string;
  /** The ticker's waits, shorter in tests. */
  tickMs?: number;
  bootDelayMs?: number;
}

export interface CatalogService extends ServiceModule {
  /** The applications' calls, for the tests. */
  readonly applications: Applications;
  readonly sellers: Sellers;
  /** The daily job's work, for the tests. */
  readonly retention: Retention;
  /** Its settings, which Master changes (D-522). */
  readonly settings: Settings;
}

/**
 * The catalog service (TASK 11, D-552): a seller's application, with its documents in media, and
 * Seller Ops' answer to it, which makes the seller and their brand. At start the release step makes
 * its schema with the release user; its daily job deletes what nobody came back for. Its events go
 * out through its outbox.
 */
export function createCatalogService(options: CatalogServiceOptions): CatalogService {
  const { client, releaseClient, dbName, clock, logger, alert } = options;
  const instance = options.instance ?? randomUUID();
  const db = client.db(dbName);
  const poolWait = watchPoolWait(client);
  const outbox = createOutbox({ service: 'catalog', subscriptions: CATALOG_SUBSCRIPTIONS, clock });
  const dispatcher: Dispatcher = createDispatcher({
    db,
    clock,
    owner: instance,
    subscriptions: CATALOG_SUBSCRIPTIONS,
    transport: options.delivery,
    logger,
  });
  const settings = createSettings({
    service: 'catalog',
    client,
    db,
    clock,
    outbox,
    audit: catalogAuditActions,
    settings: CATALOG_SETTINGS,
    logger,
  });
  const days = () => ({
    draft: settings.get(DRAFT_DAYS),
    rejectedDocuments: settings.get(REJECTED_DOCUMENT_DAYS),
  });
  const media = options.facades(mediaFacade);
  const documents = createDocuments({ db, clock, media });
  const sellers = createSellers({ client, db, clock, outbox });
  const applications = createApplications({
    client,
    db,
    clock,
    outbox,
    documents,
    sellers,
    identity: options.facades(identityFacade),
    logistics: options.facades(logisticsFacade),
    media,
    days,
    gstinCheck: options.gstinCheck ?? GSTIN_CHECK.defaultValue,
    logger,
  });
  const retention = createRetention({ client, db, clock, documents, days, logger });
  const kit = createServerKit({
    clock,
    logger,
    actorOf: options.actorOf,
    ...(options.onDenied === undefined ? {} : { onDenied: options.onDenied }),
  });
  let ticker: Ticker | undefined;
  let started = false;

  return {
    service: 'catalog',
    router: kit.router('catalog', catalogRegistrations({ kit, applications, sellers })),
    facades: [
      // Its part of the owner's ops page, which only the gateway asks for (D-508).
      bindFacade(
        opsFacadeOf('catalog'),
        opsImplementation({
          service: 'catalog',
          db,
          clock,
          timers: retention.jobs,
          ticker: () => ticker,
          outbox: true,
        }),
      ),
      // Its settings on Master's page, which only the gateway asks for (D-522).
      bindFacade(settingsFacadeOf('catalog'), settingsImplementation(settings)),
    ],
    calls: ['identity', 'logistics', 'media'],
    readiness: [
      {
        name: 'mongo:catalog',
        check: async () => (await db.command({ ping: 1 }))['ok'] === 1,
      },
      { name: 'dispatcher:catalog', check: () => Promise.resolve(started) },
      { name: 'ticker:catalog', check: () => Promise.resolve(ticker !== undefined) },
    ],
    fakes: [],
    // Its part of the ops snapshot: its outbox's age and its pool's longest wait (D-494).
    probe: async () => ({
      outboxAgeSeconds: await outboxAgeSeconds(db, clock.now()),
      dbPoolWaitMs: poolWait.take(),
    }),
    applications,
    sellers,
    retention,
    settings,
    async start() {
      try {
        const released = await releaseSchema(releaseClient.db(dbName), catalogCollections, {
          clock,
          owner: instance,
        });
        if (released.kind === 'ran') {
          logger.info({ changes: released.changes }, 'The catalog schema was released.');
        }
      } finally {
        await releaseClient.close();
      }
      await settings.start();
      dispatcher.start();
      started = true;
      ticker = createTicker({
        client,
        db,
        clock,
        owner: instance,
        service: 'catalog',
        handlers: retention.jobs,
        logger,
        alert,
        ...(options.tickMs === undefined ? {} : { tickMs: options.tickMs }),
        ...(options.bootDelayMs === undefined ? {} : { bootDelayMs: options.bootDelayMs }),
      });
      ticker.start();
    },
    async stop() {
      const running = ticker;
      ticker = undefined;
      await running?.stop();
      settings.stop();
      if (started) await dispatcher.stop();
      started = false;
      poolWait.stop();
      await releaseClient.close();
      await client.close();
    },
  };
}

export interface OpenCatalogDeps {
  clock: Clock;
  logger: CatalogLogger;
  actorOf: ServerKitOptions['actorOf'];
  onDenied: (call: DeniedCall) => Promise<void>;
  facades: FacadeResolver;
  delivery: DeliveryTransport;
  alert: Alert;
}

/** Catalog from its config (the composition root's call): its two MongoDB users. */
export function openCatalogService(config: CatalogKeys, deps: OpenCatalogDeps): CatalogService {
  return createCatalogService({
    client: createMongoClient({
      uri: config.CATALOG_MONGO_URI,
      appName: 'bq-catalog',
      maxPoolSize: CATALOG_POOL_SIZE,
    }),
    releaseClient: createMongoClient({
      uri: config.CATALOG_RELEASE_MONGO_URI,
      appName: 'bq-catalog-release',
      maxPoolSize: 1,
      // A release waits for its index builds, however long they take.
      socketTimeoutMS: 0,
    }),
    dbName: config.CATALOG_MONGO_DB,
    ...deps,
  });
}
