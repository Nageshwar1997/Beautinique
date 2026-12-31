import { randomUUID } from 'node:crypto';

import {
  createDispatcher,
  createInbox,
  createKillSwitches,
  createOutbox,
  createSettings,
  createTicker,
  defineJob,
  killSwitchesFacadeOf,
  killSwitchesImplementation,
  onEvent,
  openDeadLetters,
  outboxAgeSeconds,
  settingsFacadeOf,
  settingsImplementation,
  type Alert,
  type DeliveryTransport,
  type Dispatcher,
  type JobQueues,
  type KillSwitches,
  type ServiceJobs,
  type Settings,
  type Ticker,
  opsFacadeOf,
  opsImplementation,
} from '@beautinique/backend-events';
import type { ImageType, MediaProvider, ObjectStorage } from '@beautinique/backend-media';
import { releaseSchema, watchPoolWait } from '@beautinique/backend-mongo';
import {
  bindFacade,
  type FacadeResolver,
  type ServiceModule,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  accountErasedEvent,
  KILL_SWITCHES,
  MEDIA_PURPOSES,
  MEDIA_TRANSFORMATIONS,
  mediaAuditActions,
  mediaKillSwitches,
  mediaSettings,
  type MediaPurpose,
} from '@beautinique/shared-contracts';
import { notifyFacade } from '@beautinique/service-notify/facade';
import { ObjectId, type MongoClient } from 'mongodb';
import { ZodError } from 'zod';

import { createAssets, throughProvider, type Assets } from './assets.ts';
import { mediaCollections } from './collections.ts';
import { createUploadDays, dayLimitsOf, type DayLimits } from './days.ts';
import { createImageEncoder, type ImageEncoder } from './encode.ts';
import { memoryTight } from './errors.ts';
import { mediaFacade } from './facade.ts';
import type { MediaLogger } from './logger.ts';
import { createRetention, type MediaAlertKind, type Retention } from './retention.ts';

/** The pool of the media cluster's client (docs/ARCHITECTURE.md §9 rule 3). */
export const MEDIA_POOL_SIZE = 3;

/** Media's events and their subscribers: its audited actions go to audit (D-521). */
export const MEDIA_SUBSCRIPTIONS = Object.freeze({ 'media.audit.recorded': ['audit'] });

export interface MediaServiceOptions {
  /** The app user's client of the media cluster. */
  client: MongoClient;
  /** The release user's client, for the schema at start only (docs/ARCHITECTURE.md §10.4 rule 5). */
  releaseClient: MongoClient;
  dbName: string;
  clock: Clock;
  logger: MediaLogger;
  /** Public and review images (Cloudinary live, D-420). */
  provider: MediaProvider;
  /** The type the provider keeps every public image in (`webp` live, D-496); none when left out. */
  publicKeptType?: ImageType;
  /** Private files (Backblaze B2 live, D-456). */
  storage: ObjectStorage;
  /** The names of the laptop's adapters it runs: none live (SR-102, D-495 rule 3). */
  fakes: readonly string[];
  /** The purposes of the files; `MEDIA_PURPOSES` when left out. */
  purposes?: readonly MediaPurpose[];
  /** The named transformations; `MEDIA_TRANSFORMATIONS` when left out. */
  transformations?: readonly string[];
  /** The day limits now: its settings' copy (D-522), unless a test gives its own. */
  dayLimits?: () => DayLimits;
  /** Who this process is, for the release step's lock and the ticker's lease. */
  instance?: string;
  /** The process's job queues: the private images' encode is a heavy job (D-495 rule 2). */
  jobs: JobQueues;
  /** The ops alerts of its jobs and its ticker. */
  alert: Alert;
  /** The clients of the other services' facades: notify's `raiseAlert`, for the match's alerts. */
  facades: FacadeResolver;
  /** How the dispatcher reaches audit's inbox: its kill switches' and settings' audit events (D-521, D-522). */
  delivery: DeliveryTransport;
  /** The most unknown files one weekly match deletes: its setting's copy, unless a test gives its own. */
  unknownMax?: () => number;
  /**
   * Whether the process is short of memory now (docs/ARCHITECTURE.md §9 rule 4): no upload is
   * checked or joined then, as a private file is held whole while it is checked. Never, when left
   * out.
   */
  memoryTight?: () => boolean;
  /** The private images' encoder; `sharp`'s when left out. */
  encoder?: ImageEncoder;
  /** The ticker's waits, shorter in tests. */
  tickMs?: number;
  bootDelayMs?: number;
}

export interface MediaService extends ServiceModule {
  /** The same calls as the facade, for the tests and the composition root's checks. */
  readonly assets: Assets;
  /** Its kill switches: uploads (SR-009, D-521). */
  readonly killSwitches: KillSwitches;
  /** Its settings, which Master changes (D-522): the process's copy and the store. */
  readonly settings: Settings;
  /** The daily and weekly jobs' work, for the tests. */
  readonly retention: Retention;
  /** One tick of its ticker: the due retention jobs, and the encodes a queue lost. */
  tick(): Promise<void>;
}

/**
 * The media service (TASK 06, D-495): every file's record and owner, a signed upload straight to
 * the provider (public images) or the storage (private files), the file checked before it is
 * `ready`, joined only to its uploader's record, and a private file only through a short URL. At
 * start the release step makes its schema with the release user. It has no route of its own: the
 * owner services call its facade. Its kill switch of uploads stops every new upload, and its change
 * goes to audit through its outbox (SR-009, D-521). Identity's news of a closed account comes to its
 * inbox (D-554 rule 12).
 */
export function createMediaService(options: MediaServiceOptions): MediaService {
  const { client, releaseClient, dbName, clock, logger, jobs, alert } = options;
  const instance = options.instance ?? randomUUID();
  const db = client.db(dbName);
  const poolWait = watchPoolWait(client);
  const purposes = new Map((options.purposes ?? MEDIA_PURPOSES).map((p) => [p.name, p]));
  if (purposes.size !== (options.purposes ?? MEDIA_PURPOSES).length) {
    throw new RangeError('Each media purpose has its own name.');
  }
  const folders = new Set([...purposes.values()].map((p) => p.folder));
  if (folders.size !== purposes.size) {
    throw new RangeError('Each media purpose has its own folder.');
  }
  const outbox = createOutbox({ service: 'media', subscriptions: MEDIA_SUBSCRIPTIONS, clock });
  const dispatcher: Dispatcher = createDispatcher({
    db,
    clock,
    owner: instance,
    subscriptions: MEDIA_SUBSCRIPTIONS,
    transport: options.delivery,
    logger,
  });
  let started = false;
  const killSwitches = createKillSwitches({
    service: 'media',
    client,
    db,
    clock,
    outbox,
    audit: mediaAuditActions,
    switches: KILL_SWITCHES.filter((killSwitch) => killSwitch.service === 'media'),
  });
  const settings = createSettings({
    service: 'media',
    client,
    db,
    clock,
    outbox,
    audit: mediaAuditActions,
    settings: Object.values(mediaSettings),
    logger,
  });
  const days = createUploadDays({
    db,
    clock,
    limits: options.dayLimits ?? (() => dayLimitsOf(settings)),
  });
  const assets = createAssets({
    db,
    clock,
    provider: options.provider,
    storage: options.storage,
    purposes,
    transformations: new Set(options.transformations ?? MEDIA_TRANSFORMATIONS),
    days,
    logger,
    encoder: options.encoder ?? createImageEncoder(),
    publicKeptType: options.publicKeptType ?? null,
    queueEncode: async (assetId) => {
      if (serviceJobs === undefined) throw new Error('The media service has not started.');
      await serviceJobs.enqueue(encodeKind, assetId);
    },
  });
  // A private image encoded again, one at a time in the process (D-495 rule 2, R-007).
  const encodeKind = defineJob({
    name: 'media.asset.encode',
    queue: 'heavy',
    pending: (_db, limit) => assets.pendingEncodes(limit),
    // A storage that is away is a 503 here too: the job waits for it and spends none of its tries.
    run: (assetId) => throughProvider(() => assets.encode(assetId)),
  });
  // A closed account (D-554 rule 12): its files' records name nobody any more. Which of the files go,
  // and when, the service whose record they are on says.
  const inbox = createInbox({
    subscriber: 'media',
    client,
    db,
    clock,
    logger,
    alert,
    handlers: [
      onEvent(accountErasedEvent, async ({ data }, { session }) => {
        const accountId = new ObjectId(data.accountId);
        for (const { accountDelete } of mediaCollections.specs.values()) {
          if ('run' in accountDelete) await accountDelete.run({ db, session, accountId });
        }
      }),
    ],
  });
  let serviceJobs: ServiceJobs | undefined;
  let ticker: Ticker | undefined;
  const notify = options.facades(notifyFacade);
  const raise = async (
    kind: MediaAlertKind,
    key: string,
    details: Readonly<Record<string, number>>,
  ): Promise<void> => {
    try {
      await notify.raiseAlert(
        { kind, service: 'media', key, details: { ...details } },
        { actor: undefined, requestId: `alert-${randomUUID()}` },
      );
    } catch (failed) {
      logger.error({ err: failed, kind, key }, 'An alert of media could not be raised.');
      // Our own input is wrong: it would be refused each time.
      if (!(failed instanceof ZodError)) throw failed;
    }
  };
  const refuseIfTight = (): void => {
    if (options.memoryTight?.() === true) throw memoryTight();
  };
  const retention = createRetention({
    db,
    clock,
    provider: options.provider,
    storage: options.storage,
    purposes,
    logger,
    raise,
    unknownMax: options.unknownMax ?? (() => settings.get(mediaSettings.unknownMax)),
  });

  return {
    service: 'media',
    facades: [
      bindFacade(mediaFacade, {
        signUpload: async (input) => {
          // Every new upload stops while the owner's switch is on (SR-009, D-521).
          await killSwitches.refuseIfOn(mediaKillSwitches.uploads);
          const signed = await assets.sign(input);
          return { ...signed, expiresAt: signed.expiresAt.toISOString() };
        },
        confirmUpload: async (input) => {
          refuseIfTight();
          return await assets.confirm(input);
        },
        status: (input) => assets.status(input),
        attach: async (input) => {
          refuseIfTight();
          return await assets.attach(input);
        },
        privateUrl: async (input) => {
          const { url, expiresAt } = await assets.privateUrl(input);
          return { url, expiresAt: expiresAt.toISOString() };
        },
        publicUrls: async (input) => ({ urls: await assets.publicUrls(input) }),
        setDeleteAt: async ({ assetIds, deleteAt, ...input }) => ({
          files: await assets.setDeleteAt({
            ...input,
            ...(assetIds === undefined ? {} : { assetIds }),
            deleteAt: deleteAt === null ? null : new Date(deleteAt),
          }),
        }),
      }),
      // Its part of the owner's ops page, which only the gateway asks for (D-508).
      bindFacade(
        opsFacadeOf('media'),
        opsImplementation({
          service: 'media',
          db,
          clock,
          timers: retention.jobs,
          ticker: () => ticker,
          outbox: true,
        }),
      ),
      // Its kill switches on Master's page, which only the gateway asks for (D-521).
      bindFacade(killSwitchesFacadeOf('media'), killSwitchesImplementation(killSwitches)),
      // Its settings on Master's page (D-522).
      bindFacade(settingsFacadeOf('media'), settingsImplementation(settings)),
    ],
    // Its weekly match's alerts go to notify (D-497 rule 2).
    calls: ['notify'],
    readiness: [
      {
        name: 'mongo:media',
        check: async () => (await db.command({ ping: 1 }))['ok'] === 1,
      },
      { name: 'dispatcher:media', check: () => Promise.resolve(started) },
      { name: 'ticker:media', check: () => Promise.resolve(ticker !== undefined) },
    ],
    fakes: options.fakes,
    inboxes: [inbox],
    // Its part of the ops snapshot: its outbox's age, its dead letters and its pool's longest wait
    // (D-494).
    probe: async () => ({
      outboxAgeSeconds: await outboxAgeSeconds(db, clock.now()),
      deadLetters: await openDeadLetters(db),
      dbPoolWaitMs: poolWait.take(),
    }),
    assets,
    killSwitches,
    settings,
    retention,
    async tick() {
      if (ticker === undefined) throw new Error('The media service has not started.');
      await ticker.tick();
    },
    async start() {
      try {
        const released = await releaseSchema(releaseClient.db(dbName), mediaCollections, {
          clock,
          owner: instance,
        });
        if (released.kind === 'ran') {
          logger.info({ changes: released.changes }, 'The media schema was released.');
        }
      } finally {
        await releaseClient.close();
      }
      await settings.start();
      dispatcher.start();
      started = true;
      serviceJobs = jobs.service('media', { db, kinds: [encodeKind] });
      // The daily retention and the weekly match (D-497), and the encodes a queue lost.
      ticker = createTicker({
        client,
        db,
        clock,
        owner: instance,
        service: 'media',
        handlers: retention.jobs,
        queues: serviceJobs,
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
