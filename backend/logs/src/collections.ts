import {
  defineCollection,
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

export const LOG_CHUNKS = 'log_chunks';

/**
 * How long request logs are kept (D-250 rule 5, D-285, CL-106): 180 days now, and 365 from about
 * 13 May 2027. The logs app user cannot change an index (D-400), so the change is a release from
 * the laptop (`npm run db:release -- logs`).
 */
export const LOG_TTL_DAYS = 180;

const DAY_SECONDS = 24 * 60 * 60;

/** One document is one gzip chunk of request lines (docs/ARCHITECTURE.md §8 rule 2, §10.8 rule 5). */
export const logChunksCollection = defineCollection({
  name: LOG_CHUNKS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['startAt', 'endAt', 'count', 'data'],
    properties: {
      startAt: { bsonType: 'date' },
      endAt: { bsonType: 'date' },
      count: { bsonType: 'int', minimum: 1 },
      data: { bsonType: 'binData' },
    },
  },
  indexes: [
    { name: 'startAt_ttl', key: { startAt: 1 }, expireAfterSeconds: LOG_TTL_DAYS * DAY_SECONDS },
  ],
  expiry: { ttlIndex: 'startAt_ttl' },
  accountDelete: {
    none: 'A line has an account id and never an email (SR-077); it is kept for the legal time and goes by TTL (CL-106).',
  },
});

/** The logs database: its chunks, and the platform collections of the release step. */
export const logsCollections = defineCollections('logs', [
  logChunksCollection,
  leasesCollection,
  migrationsCollection,
]);
