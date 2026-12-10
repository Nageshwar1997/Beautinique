import { randomUUID } from 'node:crypto';

import type { MediaProvider, ObjectStorage } from '@beautinique/backend-media';
import { releaseSchema, watchPoolWait } from '@beautinique/backend-mongo';
import { bindFacade, type ServiceModule } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  MEDIA_PURPOSES,
  MEDIA_TRANSFORMATIONS,
  type MediaPurpose,
} from '@beautinique/shared-contracts';
import type { MongoClient } from 'mongodb';

import { createAssets, type Assets } from './assets.ts';
import { mediaCollections } from './collections.ts';
import { createUploadDays, DEFAULT_DAY_LIMITS, type DayLimits } from './days.ts';
import { mediaFacade } from './facade.ts';
import type { MediaLogger } from './logger.ts';

/** The pool of the media cluster's client (docs/ARCHITECTURE.md §9 rule 3). */
export const MEDIA_POOL_SIZE = 3;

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
  /** Private files (Backblaze B2 live, D-456). */
  storage: ObjectStorage;
  /** The names of the laptop's adapters it runs: none live (SR-102, D-495 rule 3). */
  fakes: readonly string[];
  /** The purposes of the files; `MEDIA_PURPOSES` when left out. */
  purposes?: readonly MediaPurpose[];
  /** The named transformations; `MEDIA_TRANSFORMATIONS` when left out. */
  transformations?: readonly string[];
  /** The day limits now (the settings'); their defaults when left out. */
  dayLimits?: () => DayLimits;
  /** Who this process is, for the release step's lock. */
  instance?: string;
}

export interface MediaService extends ServiceModule {
  /** The same calls as the facade, for the tests and the composition root's checks. */
  readonly assets: Assets;
}

/**
 * The media service (TASK 06, D-495): every file's record and owner, a signed upload straight to
 * the provider (public images) or the storage (private files), the file checked before it is
 * `ready`, joined only to its uploader's record, and a private file only through a short URL. At
 * start the release step makes its schema with the release user. It has no route of its own: the
 * owner services call its facade.
 */
export function createMediaService(options: MediaServiceOptions): MediaService {
  const { client, releaseClient, dbName, clock, logger } = options;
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
  const days = createUploadDays({
    db,
    clock,
    limits: options.dayLimits ?? (() => DEFAULT_DAY_LIMITS),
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
  });

  return {
    service: 'media',
    facades: [
      bindFacade(mediaFacade, {
        signUpload: async (input) => {
          const signed = await assets.sign(input);
          return { ...signed, expiresAt: signed.expiresAt.toISOString() };
        },
        confirmUpload: (input) => assets.confirm(input),
        status: (input) => assets.status(input),
        attach: (input) => assets.attach(input),
        privateUrl: async (input) => {
          const { url, expiresAt } = await assets.privateUrl(input);
          return { url, expiresAt: expiresAt.toISOString() };
        },
        publicUrls: async (input) => ({ urls: await assets.publicUrls(input) }),
      }),
    ],
    calls: [],
    readiness: [
      {
        name: 'mongo:media',
        check: async () => (await db.command({ ping: 1 }))['ok'] === 1,
      },
    ],
    fakes: options.fakes,
    // Its part of the ops snapshot: its pool's longest wait (D-494).
    probe: () => Promise.resolve({ dbPoolWaitMs: poolWait.take() }),
    assets,
    async start() {
      try {
        const released = await releaseSchema(releaseClient.db(dbName), mediaCollections, {
          clock,
          owner: options.instance ?? randomUUID(),
        });
        if (released.kind === 'ran') {
          logger.info({ changes: released.changes }, 'The media schema was released.');
        }
      } finally {
        await releaseClient.close();
      }
    },
    async stop() {
      poolWait.stop();
      await releaseClient.close();
      await client.close();
    },
  };
}
