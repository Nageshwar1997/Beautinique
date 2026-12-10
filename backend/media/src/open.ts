import { createMongoClient } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { MEDIA_TRANSFORMATIONS } from '@beautinique/shared-contracts';

import type { MediaKeys } from './config.ts';
import { localBucketsOf, prepareLocalBuckets } from './local/buckets.ts';
import { createLocalProvider, LOCAL_PROVIDER_PORT } from './local/provider.ts';
import type { MediaLogger } from './logger.ts';
import { createS3Client } from './s3/client.ts';
import { createS3Storage } from './s3/storage.ts';
import { createMediaService, MEDIA_POOL_SIZE, type MediaService } from './service.ts';

/** How long the laptop's `hold` keeps a file; live, B2's Object Lock says (ST-4, D-456). */
export const LOCAL_HOLD_RETENTION_MS = 24 * 60 * 60 * 1000;

export interface OpenMediaDeps {
  clock: Clock;
  logger: MediaLogger;
  /** The `local` provider's port on 127.0.0.1; `LOCAL_PROVIDER_PORT` when left out (0: any free). */
  localPort?: number;
}

/**
 * Media from its config (the composition root's call): its two MongoDB users, the S3 storage, and
 * the provider. Only the laptop's adapters exist until ST-3 and ST-4 (D-495 rule 1): the local S3
 * container, whose other buckets media makes at its start, and the `local` provider's listener.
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
  });
  const s3 = createS3Client({
    endpoint: config.MEDIA_STORAGE_ENDPOINT,
    region: config.MEDIA_STORAGE_REGION,
    credentials: { keyId: config.MEDIA_STORAGE_KEY_ID, secret: config.MEDIA_STORAGE_SECRET },
    clock: deps.clock,
  });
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
    client,
    releaseClient,
    dbName: config.MEDIA_MONGO_DB,
    clock: deps.clock,
    logger: deps.logger,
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
