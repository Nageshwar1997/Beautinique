import type { Alert, DeliveryTransport, JobQueues } from '@beautinique/backend-events';
import { createMongoClient } from '@beautinique/backend-mongo';
import type { FacadeResolver } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { MEDIA_TRANSFORMATIONS } from '@beautinique/shared-contracts';

import { createCloudinaryProvider } from './cloudinary/provider.ts';
import { CLOUDINARY_KEPT_TYPE } from './cloudinary/transformations.ts';
import type { MediaKeys } from './config.ts';
import { localBucketsOf, prepareLocalBuckets } from './local/buckets.ts';
import { createLocalProvider, LOCAL_PROVIDER_PORT } from './local/provider.ts';
import type { MediaLogger } from './logger.ts';
import { createS3Client } from './s3/client.ts';
import { createS3Storage } from './s3/storage.ts';
import { createMediaService, MEDIA_POOL_SIZE, type MediaService } from './service.ts';

/** How long the laptop's `hold` keeps a file; live, B2's Object Lock says (ST-7, D-439). */
export const LOCAL_HOLD_RETENTION_MS = 24 * 60 * 60 * 1000;

export interface OpenMediaDeps {
  clock: Clock;
  logger: MediaLogger;
  jobs: JobQueues;
  alert: Alert;
  /** The other services' facades: notify's, for the weekly match's alerts (D-497 rule 2). */
  facades: FacadeResolver;
  /** How its dispatcher reaches audit's inbox (D-521). */
  delivery: DeliveryTransport;
  /** Whether the process is short of memory now (docs/ARCHITECTURE.md §9 rule 4). */
  memoryTight?: () => boolean;
  /** The `local` provider's port on 127.0.0.1; `LOCAL_PROVIDER_PORT` when left out (0: any free). */
  localPort?: number;
}

/**
 * Media from its config (the composition root's call): its two MongoDB users, the S3 storage, and
 * the provider (D-495 rules 1 and 3). `live`: Cloudinary and the B2 bucket, which the owner set up
 * with its CORS (OT-26), so media makes nothing there. `local`: the local S3 container, whose other
 * buckets media makes at its start, and the `local` provider's listener.
 */
export function openMediaService(config: MediaKeys, deps: OpenMediaDeps): MediaService {
  const client = createMongoClient({
    uri: config.MEDIA_MONGO_URI,
    appName: 'bq-media',
    maxPoolSize: MEDIA_POOL_SIZE,
  });
  const releaseClient = createMongoClient({
    uri: config.MEDIA_RELEASE_MONGO_URI,
    appName: 'bq-media-release',
    maxPoolSize: 1,
    socketTimeoutMS: 0,
  });
  const s3 = createS3Client({
    endpoint: config.MEDIA_STORAGE_ENDPOINT,
    region: config.MEDIA_STORAGE_REGION,
    credentials: { keyId: config.MEDIA_STORAGE_KEY_ID, secret: config.MEDIA_STORAGE_SECRET },
    clock: deps.clock,
  });
  const common = {
    client,
    releaseClient,
    dbName: config.MEDIA_MONGO_DB,
    clock: deps.clock,
    logger: deps.logger,
    jobs: deps.jobs,
    alert: deps.alert,
    facades: deps.facades,
    delivery: deps.delivery,
    ...(deps.memoryTight === undefined ? {} : { memoryTight: deps.memoryTight }),
  };

  if (config.MEDIA_PROVIDER === 'live') {
    return createMediaService({
      ...common,
      provider: createCloudinaryProvider({
        cloudName: config.MEDIA_CLOUDINARY_CLOUD_NAME,
        apiKey: config.MEDIA_CLOUDINARY_API_KEY,
        apiSecret: config.MEDIA_CLOUDINARY_API_SECRET,
        clock: deps.clock,
      }),
      publicKeptType: CLOUDINARY_KEPT_TYPE,
      storage: createS3Storage({
        client: s3,
        // The legal hold's bucket, with Object Lock, joins in charan 13 (ST-7, D-439).
        buckets: { private: config.MEDIA_STORAGE_BUCKET, hold: null },
        clock: deps.clock,
        holdRetentionMs: LOCAL_HOLD_RETENTION_MS,
      }),
      fakes: [],
    });
  }

  const buckets = localBucketsOf(config.MEDIA_STORAGE_BUCKET);
  const provider = createLocalProvider({
    client: s3,
    bucket: buckets.public,
    clock: deps.clock,
    logger: deps.logger,
    transformations: MEDIA_TRANSFORMATIONS,
    port: deps.localPort ?? LOCAL_PROVIDER_PORT,
  });
  const service = createMediaService({
    ...common,
    provider,
    storage: createS3Storage({
      client: s3,
      buckets: { private: buckets.private, hold: buckets.hold },
      clock: deps.clock,
      holdRetentionMs: LOCAL_HOLD_RETENTION_MS,
    }),
    fakes: ['media-local'],
  });
  return {
    ...service,
    async start() {
      await prepareLocalBuckets(s3, buckets);
      await provider.listen();
      await service.start();
    },
    async stop() {
      await provider.close();
      await service.stop();
    },
  };
}
