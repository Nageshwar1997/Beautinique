import { randomUUID } from 'node:crypto';

import type { SealingKey } from '@beautinique/backend-crypto';
import {
  createDispatcher,
  createOutbox,
  createSettings,
  createTicker,
  openDeadLetters,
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

import { createWorksInStore } from './answerers.ts';
import { createApplications } from './applications.ts';
import { createCatalogInbox } from './closed.ts';
import { catalogCollections } from './collections.ts';
import type { CatalogKeys } from './config.ts';
import { createDocuments } from './documents.ts';
import type { CatalogLogger } from './logger.ts';
import { createNewStates, type NewStates } from './new-states.ts';
import { createRetention, type Retention } from './retention.ts';
import { createOpenDocument, createReview } from './review.ts';
import { catalogRegistrations, type CatalogParts } from './routes.ts';
import { createSellers } from './sellers.ts';
import {
  CATALOG_SETTINGS,
  DRAFT_DAYS,
  GSTIN_CHECK,
  LATE_DAYS,
  REJECTED_DOCUMENT_DAYS,
} from './settings.ts';
import { createStateAnswers } from './state-answers.ts';
import { createStore } from './store.ts';

/** The pool of the catalog cluster's client (docs/ARCHITECTURE.md §9 rule 3). */
export const CATALOG_POOL_SIZE = 3;

/**
 * Catalog's events and their subscribers: its audited actions go to audit; a seller's status to
 * identity, for the role in the approved store, and to notify, for the news to the person; and the
 * other news of a seller to notify (D-553 rules 7 and 8).
 */
export const CATALOG_SUBSCRIPTIONS = Object.freeze({
  'catalog.audit.recorded': ['audit'],
  'catalog.seller.statusChanged': ['identity', 'notify'],
  'catalog.appeal.kept': ['notify'],
  'catalog.storeState.answered': ['notify'],
  'catalog.storeState.opened': ['notify'],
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
  /** How the dispatcher reaches the inboxes of audit, identity and notify. */
  delivery: DeliveryTransport;
  /** The ops alerts of its ticker. */
  alert: Alert;
  /** The public key of the legal hold (D-554 rule 15). */
  holdKey: SealingKey;
  /** Which GSTINs the forms take: the release's own, unless a test gives another. */
  gstinCheck?: GstinCheck;
  /** Who this process is, for the release step's lock and the ticker's lease. */
  instance?: string;
  /** The ticker's waits, shorter in tests. */
  tickMs?: number;
  bootDelayMs?: number;
}

export interface CatalogService extends ServiceModule {
  /** What its routes answer from, for the tests. */
  readonly parts: CatalogParts;
  /** The daily jobs' work, for the tests. */
  readonly retention: Retention;
  readonly newStates: NewStates;
  /** Its settings, which Master changes (D-522). */
  readonly settings: Settings;
}

/**
 * The catalog service (TASK 11, D-552, D-553): a seller's application, with its documents in media,
 * Seller Ops' lists and answers, which make the seller and their brand, the appeal of one, and the
 * GSTIN of one more state of an approved seller. At start the release step makes its schema with the
 * release user; its daily jobs delete what nobody came back for, and tell of a new state. Its events
 * go out through its outbox, and identity's news of a closed account comes to its inbox (D-554).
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
  const lateDays = () => settings.get(LATE_DAYS);
  const gstinCheck = options.gstinCheck ?? GSTIN_CHECK.defaultValue;
  const media = options.facades(mediaFacade);
  const logistics = options.facades(logisticsFacade);
  const identity = options.facades(identityFacade);
  const worksInStore = createWorksInStore(identity);
  const documents = createDocuments({ db, clock, media });
  const sellers = createSellers({
    client,
    db,
    clock,
    outbox,
    openStates: async (requestId) =>
      (await logistics.states({}, { actor: undefined, requestId })).flatMap((state) =>
        state.warehouse ? [state.code] : [],
      ),
    worksInStore,
  });
  const applications = createApplications({
    client,
    db,
    clock,
    outbox,
    documents,
    sellers,
    identity,
    logistics,
    media,
    days,
    gstinCheck,
    logger,
  });
  const store = createStore({
    client,
    db,
    clock,
    outbox,
    documents,
    logistics,
    media,
    gstinCheck,
    logger,
  });
  const openDocument = createOpenDocument({ client, db, clock, outbox, media });
  const review = createReview({
    db,
    clock,
    documents,
    logistics,
    lateDays,
    openDocument,
    worksInStore,
  });
  const stateAnswers = createStateAnswers({
    client,
    db,
    clock,
    outbox,
    logistics,
    lateDays,
    openDocument,
    worksInStore,
  });
  const parts: CatalogParts = { applications, sellers, store, review, stateAnswers };
  const retention = createRetention({ client, db, clock, documents, days, logger });
  const newStates = createNewStates({
    client,
    db,
    clock,
    outbox,
    documents,
    logistics,
    staysDays: () => days().draft,
    logger,
  });
  const inbox = createCatalogInbox({
    client,
    db,
    clock,
    outbox,
    documents,
    holdKey: options.holdKey,
    logger,
    alert,
  });
  const jobs = [...retention.jobs, ...newStates.jobs];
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
    router: kit.router('catalog', catalogRegistrations(kit, parts)),
    facades: [
      // Its part of the owner's ops page, which only the gateway asks for (D-508).
      bindFacade(
        opsFacadeOf('catalog'),
        opsImplementation({
          service: 'catalog',
          db,
          clock,
          timers: jobs,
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
    inboxes: [inbox],
    // Its part of the ops snapshot: its outbox's age, its dead letters and its pool's longest wait
    // (D-494).
    probe: async () => ({
      outboxAgeSeconds: await outboxAgeSeconds(db, clock.now()),
      deadLetters: await openDeadLetters(db),
      dbPoolWaitMs: poolWait.take(),
    }),
    parts,
    retention,
    newStates,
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
        handlers: jobs,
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
    holdKey: config.CATALOG_HOLD_PUBLIC_KEY,
    ...deps,
  });
}
